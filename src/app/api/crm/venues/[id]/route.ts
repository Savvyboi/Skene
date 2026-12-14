import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { requireTheatreRole, AuthorizationError } from "@/lib/auth";
import { withTenantDb } from "@/db/client";
import { venues, venueSeats } from "@/db/schema";
import { recordAuditLog } from "@/lib/audit";

const seatSchema = z.object({
  id: z.uuid().optional(),
  section: z.string().min(1).max(60),
  rowLabel: z.string().min(1).max(16),
  seatNumber: z.number().int().min(1).max(200),
  x: z.number().int().min(10).max(1200),
  y: z.number().int().min(10).max(1200),
  defaultTier: z.enum(["A", "B", "C"]),
  isWheelchair: z.boolean(),
  isCompanion: z.boolean(),
  isRestrictedView: z.boolean(),
  hasHearingLoop: z.boolean(),
});

const putVenueSchema = z.object({
  name: z.string().min(2).max(100),
  seatMapJson: z.object({
    viewBoxWidth: z.number().int().min(300).max(1200),
    viewBoxHeight: z.number().int().min(300).max(1200),
    stageRect: z.object({
      x: z.number(),
      y: z.number(),
      width: z.number(),
      height: z.number(),
      label: z.string(),
    }),
    hearingLoopPolygon: z.string().optional(),
    sectionLabels: z.array(
      z.object({ name: z.string(), x: z.number(), y: z.number() })
    ),
  }),
  seats: z.array(seatSchema).max(600),
});

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireTheatreRole(["coop_admin", "theatre_admin"]);
    const { id } = await context.params;
    const body = await req.json().catch(() => null);
    const parsed = putVenueSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Tarkista salin paikkatiedot.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const theatreId = ctx.activeTheatre.theatreId;
    const data = parsed.data;

    const updated = await withTenantDb(theatreId, async (tx) => {
      const [existing] = await tx
        .select()
        .from(venues)
        .where(and(eq(venues.id, id), eq(venues.theatreId, theatreId)));
      if (!existing) return null;

      await tx
        .update(venues)
        .set({
          name: data.name.trim(),
          capacity:
            existing.seatingType === "reserved"
              ? data.seats.length
              : existing.capacity,
          seatMapJson: data.seatMapJson,
        })
        .where(eq(venues.id, id));

      // Upsert existing seats by ID or insert new seats without breaking active performance FK references
      const existingSeats = await tx
        .select()
        .from(venueSeats)
        .where(eq(venueSeats.venueId, id));
      const existingIds = new Set(existingSeats.map((s) => s.id));
      const incomingIds = new Set(
        data.seats.filter((s) => s.id && existingIds.has(s.id)).map((s) => s.id!)
      );

      for (const s of data.seats) {
        if (s.id && existingIds.has(s.id)) {
          await tx
            .update(venueSeats)
            .set({
              section: s.section,
              rowLabel: s.rowLabel,
              seatNumber: s.seatNumber,
              x: s.x,
              y: s.y,
              defaultTier: s.defaultTier,
              isWheelchair: s.isWheelchair,
              isCompanion: s.isCompanion,
              isRestrictedView: s.isRestrictedView,
              hasHearingLoop: s.hasHearingLoop,
            })
            .where(eq(venueSeats.id, s.id));
        } else {
          await tx.insert(venueSeats).values({
            venueId: id,
            theatreId,
            section: s.section,
            rowLabel: s.rowLabel,
            seatNumber: s.seatNumber,
            x: s.x,
            y: s.y,
            defaultTier: s.defaultTier,
            isWheelchair: s.isWheelchair,
            isCompanion: s.isCompanion,
            isRestrictedView: s.isRestrictedView,
            hasHearingLoop: s.hasHearingLoop,
          });
        }
      }

      // Remove deleted seats if not referenced by issued tickets (foreign key ON DELETE CASCADE handles unreferenced)
      for (const old of existingSeats) {
        if (!incomingIds.has(old.id)) {
          await tx.delete(venueSeats).where(eq(venueSeats.id, old.id));
        }
      }

      return true;
    });

    if (!updated) {
      return NextResponse.json({ error: "Venue not found" }, { status: 404 });
    }

    await recordAuditLog({
      theatreId,
      actorUserId: ctx.user.id,
      actorRole: ctx.activeTheatre.role,
      action: "VENUE_SEAT_MAP_UPDATED",
      targetType: "venue",
      targetId: id,
      metadata: { seatCount: data.seats.length },
    });

    return NextResponse.json({ ok: true });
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
