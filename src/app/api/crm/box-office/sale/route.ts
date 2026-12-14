import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { requireTheatreRole, AuthorizationError } from "@/lib/auth";
import { withTenantDb } from "@/db/client";
import {
  performances,
  performanceSeats,
  venueSeats,
  patrons,
  orders,
  orderItems,
  tickets,
  paymentTransactions,
  theatres,
} from "@/db/schema";
import { BRAND_CONFIG } from "@/config/brand";
import { aggregateVatBreakdown } from "@/lib/vat";
import { recordAuditLog } from "@/lib/audit";

const schema = z.object({
  performanceId: z.uuid(),
  seatIds: z.array(z.uuid()).min(1).max(30),
  paymentType: z.enum(["box_office_cash", "box_office_card", "comp"]),
  patronName: z.string().min(2).max(120),
  patronEmail: z.email(),
});

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireTheatreRole([
      "coop_admin",
      "theatre_admin",
      "box_office",
    ]);
    const body = await req.json().catch(() => null);
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Tarkista myyntilomakkeen tiedot.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const theatreId = ctx.activeTheatre.theatreId;
    const data = parsed.data;

    const result = await withTenantDb(theatreId, async (tx) => {
      const [theatre] = await tx
        .select()
        .from(theatres)
        .where(eq(theatres.id, theatreId));
      const [perf] = await tx
        .select()
        .from(performances)
        .where(eq(performances.id, data.performanceId));
      if (!theatre || !perf) throw new Error("PERFORMANCE_NOT_FOUND");

      const seatRows = await tx
        .select({ ps: performanceSeats, vs: venueSeats })
        .from(performanceSeats)
        .innerJoin(venueSeats, eq(venueSeats.id, performanceSeats.venueSeatId))
        .where(
          and(
            eq(performanceSeats.performanceId, perf.id),
            inArray(performanceSeats.id, data.seatIds)
          )
        );

      if (
        seatRows.length !== data.seatIds.length ||
        seatRows.some((r) => r.ps.status === "sold")
      ) {
        throw new Error("SEAT_CONFLICT");
      }

      const normEmail = data.patronEmail.trim().toLowerCase();
      let [patron] = await tx
        .select()
        .from(patrons)
        .where(
          and(
            eq(patrons.theatreId, theatreId),
            eq(patrons.email, normEmail),
            isNull(patrons.anonymizedAt)
          )
        );
      if (!patron) {
        [patron] = await tx
          .insert(patrons)
          .values({
            theatreId,
            fullName: data.patronName.trim(),
            email: normEmail,
          })
          .returning();
      }

      const isComp = data.paymentType === "comp";
      const linePrices = seatRows.map((r) =>
        isComp ? 0 : perf.pricingTiersJson.tiers[r.ps.priceTier]
      );
      const totalCents = linePrices.reduce((a, b) => a + b, 0);
      const vatBreakdown = aggregateVatBreakdown(
        linePrices.map((p) => ({
          quantity: 1,
          unitPriceCents: p,
          vatRateBps: p === 0 ? 0 : BRAND_CONFIG.vatRatesBps.cultureAndFood,
        }))
      );

      const orderNumber = `${BRAND_CONFIG.orderPrefix}-2027-${String(
        Math.floor(10000 + Math.random() * 89999)
      )}`;
      const rawToken = crypto.randomBytes(20).toString("hex");
      const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");

      const [order] = await tx
        .insert(orders)
        .values({
          orderNumber,
          theatreId,
          patronId: patron.id,
          accessTokenHash: tokenHash,
          channel: "box_office",
          status: "paid",
          subtotalCents: totalCents,
          coopFeeCents: 0,
          discountCents: 0,
          totalCents,
          vatBreakdownJson: vatBreakdown,
          paidAt: new Date(),
        })
        .returning();

      for (let i = 0; i < seatRows.length; i++) {
        const { ps, vs } = seatRows[i];
        const unitPrice = linePrices[i];

        const [oi] = await tx
          .insert(orderItems)
          .values({
            orderId: order.id,
            theatreId,
            itemType: "ticket",
            description: `${vs.section} Rivi ${vs.rowLabel} Paikka ${vs.seatNumber}`,
            quantity: 1,
            unitPriceCents: unitPrice,
            vatRateBps: unitPrice === 0 ? 0 : BRAND_CONFIG.vatRatesBps.cultureAndFood,
            paytrailTargetMerchantId: theatre.paytrailMerchantId,
            metadataJson: { performanceId: perf.id, performanceSeatId: ps.id },
          })
          .returning();

        await tx
          .update(performanceSeats)
          .set({ status: "sold", holdReason: null, lockToken: null, lockExpiresAt: null })
          .where(eq(performanceSeats.id, ps.id));

        await tx.insert(tickets).values({
          orderId: order.id,
          orderItemId: oi.id,
          theatreId,
          performanceId: perf.id,
          performanceSeatId: ps.id,
          ticketType: isComp ? "comp" : "standard",
          attendeeName: data.patronName.trim(),
          qrVersion: 1,
          qrNonce: crypto.randomBytes(6).toString("hex"),
          status: "valid",
        });
      }

      if (totalCents > 0) {
        const txId = crypto.randomUUID();
        await tx.insert(paymentTransactions).values({
          id: txId,
          orderId: order.id,
          theatreId,
          provider:
            data.paymentType === "box_office_cash"
              ? "box_office_cash"
              : "box_office_card",
          externalTxId: `bo-${txId}`,
          amountCents: totalCents,
          status: "paid",
          idempotencyKey: `bo-${txId}`,
          settledAt: new Date(),
        });
      }

      return { orderNumber, rawToken, totalCents };
    });

    await recordAuditLog({
      theatreId,
      actorUserId: ctx.user.id,
      actorRole: ctx.activeTheatre.role,
      action: "BOX_OFFICE_SALE_COMPLETED",
      targetType: "order",
      targetId: result.orderNumber,
      metadata: { seatCount: data.seatIds.length, paymentType: data.paymentType },
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Box office sale error" },
      { status: 400 }
    );
  }
}
