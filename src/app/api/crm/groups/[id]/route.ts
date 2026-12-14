import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { and, eq, isNull } from "drizzle-orm";
import { requireTheatreRole, AuthorizationError } from "@/lib/auth";
import { withTenantDb } from "@/db/client";
import {
  groupReservations,
  performanceSeats,
  venueSeats,
  performances,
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

const actionSchema = z.object({
  action: z.enum(["mark_paid", "release"]),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireTheatreRole([
      "coop_admin",
      "theatre_admin",
      "box_office",
    ]);
    const { id } = await context.params;
    const body = await req.json().catch(() => null);
    const parsed = actionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid action" }, { status: 400 });
    }

    const theatreId = ctx.activeTheatre.theatreId;
    const action = parsed.data.action;

    const outcome = await withTenantDb(theatreId, async (tx) => {
      const [grp] = await tx
        .select()
        .from(groupReservations)
        .where(eq(groupReservations.id, id));
      if (!grp || grp.status !== "active_hold") return null;

      if (action === "release") {
        await tx
          .update(performanceSeats)
          .set({
            status: "available",
            holdReason: null,
            groupReservationId: null,
          })
          .where(eq(performanceSeats.groupReservationId, grp.id));

        await tx
          .update(groupReservations)
          .set({ status: "released" })
          .where(eq(groupReservations.id, grp.id));

        return { status: "released" };
      }

      // mark_paid: convert held seats into paid order + tickets
      const [theatre] = await tx
        .select()
        .from(theatres)
        .where(eq(theatres.id, theatreId));
      const [perf] = await tx
        .select()
        .from(performances)
        .where(eq(performances.id, grp.performanceId));

      const heldSeats = await tx
        .select({ ps: performanceSeats, vs: venueSeats })
        .from(performanceSeats)
        .innerJoin(venueSeats, eq(venueSeats.id, performanceSeats.venueSeatId))
        .where(eq(performanceSeats.groupReservationId, grp.id));

      if (!theatre || !perf || heldSeats.length === 0) {
        throw new Error("Ryhmävarauksen paikkoja ei löytynyt.");
      }

      const normEmail = grp.contactEmail.trim().toLowerCase();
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
            fullName: `${grp.organizationName} (${grp.contactName})`,
            email: normEmail,
            tags: ["Ryhmävaraaja"],
          })
          .returning();
      }

      const unitAvg = Math.round(grp.totalCents / heldSeats.length);
      const vatBreakdown = aggregateVatBreakdown([
        {
          quantity: heldSeats.length,
          unitPriceCents: unitAvg,
          vatRateBps: BRAND_CONFIG.vatRatesBps.cultureAndFood,
        },
      ]);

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
          channel: "group_invoice",
          status: "paid",
          subtotalCents: grp.totalCents,
          coopFeeCents: 0,
          discountCents: 0,
          totalCents: grp.totalCents,
          vatBreakdownJson: vatBreakdown,
          paidAt: new Date(),
        })
        .returning();

      for (const { ps, vs } of heldSeats) {
        const [oi] = await tx
          .insert(orderItems)
          .values({
            orderId: order.id,
            theatreId,
            itemType: "ticket",
            description: `${grp.organizationName} · ${vs.section} ${vs.rowLabel}-${vs.seatNumber}`,
            quantity: 1,
            unitPriceCents: unitAvg,
            vatRateBps: BRAND_CONFIG.vatRatesBps.cultureAndFood,
            paytrailTargetMerchantId: theatre.paytrailMerchantId,
            metadataJson: { performanceId: perf.id, performanceSeatId: ps.id },
          })
          .returning();

        await tx
          .update(performanceSeats)
          .set({
            status: "sold",
            holdReason: null,
            groupReservationId: null,
          })
          .where(eq(performanceSeats.id, ps.id));

        await tx.insert(tickets).values({
          orderId: order.id,
          orderItemId: oi.id,
          theatreId,
          performanceId: perf.id,
          performanceSeatId: ps.id,
          ticketType: "standard",
          attendeeName: grp.organizationName,
          qrVersion: 1,
          qrNonce: crypto.randomBytes(6).toString("hex"),
          status: "valid",
        });
      }

      const txId = crypto.randomUUID();
      await tx.insert(paymentTransactions).values({
        id: txId,
        orderId: order.id,
        theatreId,
        provider: "invoice",
        externalTxId: grp.invoiceReference,
        amountCents: grp.totalCents,
        status: "paid",
        idempotencyKey: `grp-${grp.id}`,
        settledAt: new Date(),
      });

      await tx
        .update(groupReservations)
        .set({ status: "paid" })
        .where(eq(groupReservations.id, grp.id));

      return { status: "paid", orderNumber };
    });

    if (!outcome) {
      return NextResponse.json({ error: "Group not found" }, { status: 404 });
    }

    await recordAuditLog({
      theatreId,
      actorUserId: ctx.user.id,
      actorRole: ctx.activeTheatre.role,
      action:
        action === "mark_paid"
          ? "GROUP_RESERVATION_MARKED_PAID"
          : "GROUP_RESERVATION_RELEASED",
      targetType: "group_reservation",
      targetId: id,
    });

    return NextResponse.json(outcome);
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error" },
      { status: 400 }
    );
  }
}
