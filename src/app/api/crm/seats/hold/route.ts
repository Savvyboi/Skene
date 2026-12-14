import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { requireTheatreRole, AuthorizationError } from "@/lib/auth";
import { withTenantDb } from "@/db/client";
import { performanceSeats } from "@/db/schema";
import { recordAuditLog } from "@/lib/audit";

const holdSchema = z.object({
  performanceId: z.uuid(),
  performanceSeatId: z.uuid(),
  holdReason: z.enum(["press", "vip", "technical"]).nullable(),
});

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireTheatreRole([
      "coop_admin",
      "theatre_admin",
      "box_office",
    ]);
    const body = await req.json().catch(() => null);
    const parsed = holdSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid hold request", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const { performanceId, performanceSeatId, holdReason } = parsed.data;
    const theatreId = ctx.activeTheatre.theatreId;

    const updated = await withTenantDb(theatreId, async (tx) => {
      const [seat] = await tx
        .select()
        .from(performanceSeats)
        .where(
          and(
            eq(performanceSeats.id, performanceSeatId),
            eq(performanceSeats.performanceId, performanceId)
          )
        );
      if (!seat) return null;
      if (seat.status === "sold") {
        throw new Error("Myytyä paikkaa ei voi siirtää kiintiöön.");
      }

      const nextStatus = holdReason ? "house_hold" : "available";
      const [row] = await tx
        .update(performanceSeats)
        .set({
          status: nextStatus,
          holdReason: holdReason ?? null,
          lockToken: null,
          lockExpiresAt: null,
        })
        .where(eq(performanceSeats.id, seat.id))
        .returning();
      return row;
    });

    if (!updated) {
      return NextResponse.json({ error: "Seat not found" }, { status: 404 });
    }

    await recordAuditLog({
      theatreId,
      actorUserId: ctx.user.id,
      actorRole: ctx.activeTheatre.role,
      action: holdReason ? "SEAT_HOUSE_HOLD_SET" : "SEAT_HOUSE_HOLD_RELEASED",
      targetType: "performance_seat",
      targetId: performanceSeatId,
      metadata: { performanceId, holdReason },
      ip: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
    });

    return NextResponse.json({ seat: updated });
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Hold error" },
      { status: 400 }
    );
  }
}
