import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { and, desc, eq, inArray } from "drizzle-orm";
import { requireTheatreRole, AuthorizationError } from "@/lib/auth";
import { withTenantDb } from "@/db/client";
import {
  groupReservations,
  performances,
  performanceSeats,
} from "@/db/schema";
import { recordAuditLog } from "@/lib/audit";

const createGroupSchema = z.object({
  performanceId: z.uuid(),
  seatIds: z.array(z.uuid()).min(1).max(60),
  organizationName: z.string().min(2).max(140),
  contactName: z.string().min(2).max(120),
  contactEmail: z.email(),
  invoiceReference: z.string().min(2).max(60),
  dueDays: z.number().int().min(1).max(60).default(14),
});

export async function GET() {
  try {
    const ctx = await requireTheatreRole([
      "coop_admin",
      "theatre_admin",
      "box_office",
    ]);
    const rows = await withTenantDb(ctx.activeTheatre.theatreId, async (tx) => {
      return tx
        .select()
        .from(groupReservations)
        .orderBy(desc(groupReservations.createdAt));
    });
    return NextResponse.json({ groups: rows });
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: "Error" }, { status: 400 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireTheatreRole([
      "coop_admin",
      "theatre_admin",
      "box_office",
    ]);
    const body = await req.json().catch(() => null);
    const parsed = createGroupSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Tarkista ryhmävarauksen tiedot.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const theatreId = ctx.activeTheatre.theatreId;
    const data = parsed.data;

    const created = await withTenantDb(theatreId, async (tx) => {
      const [perf] = await tx
        .select()
        .from(performances)
        .where(eq(performances.id, data.performanceId));
      if (!perf) throw new Error("PERFORMANCE_NOT_FOUND");

      const seats = await tx
        .select()
        .from(performanceSeats)
        .where(
          and(
            eq(performanceSeats.performanceId, perf.id),
            inArray(performanceSeats.id, data.seatIds)
          )
        );
      if (
        seats.length !== data.seatIds.length ||
        seats.some((s) => s.status !== "available")
      ) {
        throw new Error("Kaikki valitut paikat eivät ole vapaita.");
      }

      const totalCents = seats.reduce(
        (acc, s) => acc + perf.pricingTiersJson.tiers[s.priceTier],
        0
      );

      const dueAt = new Date(Date.now() + data.dueDays * 86400000);
      const [grp] = await tx
        .insert(groupReservations)
        .values({
          theatreId,
          performanceId: perf.id,
          organizationName: data.organizationName.trim(),
          contactName: data.contactName.trim(),
          contactEmail: data.contactEmail.trim().toLowerCase(),
          invoiceReference: data.invoiceReference.trim(),
          seatCount: seats.length,
          totalCents,
          dueAt,
          status: "active_hold",
        })
        .returning();

      await tx
        .update(performanceSeats)
        .set({
          status: "house_hold",
          holdReason: "group_hold",
          groupReservationId: grp.id,
        })
        .where(inArray(performanceSeats.id, data.seatIds));

      return grp;
    });

    await recordAuditLog({
      theatreId,
      actorUserId: ctx.user.id,
      actorRole: ctx.activeTheatre.role,
      action: "GROUP_RESERVATION_CREATED",
      targetType: "group_reservation",
      targetId: created.id,
      metadata: { seatCount: created.seatCount },
    });

    return NextResponse.json({ group: created }, { status: 201 });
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
