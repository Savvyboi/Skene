import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { requireTheatreRole, AuthorizationError } from "@/lib/auth";
import { withTenantDb } from "@/db/client";
import {
  productions,
  performances,
  venueSeats,
  performanceSeats,
  venues,
} from "@/db/schema";
import { recordAuditLog } from "@/lib/audit";

const createShowSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("production"),
    titleFi: z.string().min(2).max(120),
    subtitleFi: z.string().min(2).max(200),
    synopsisFi: z.string().min(5).max(2000),
    genre: z.enum(["drama", "musical", "dance", "children", "experimental", "comedy"]),
    durationMinutes: z.number().int().min(15).max(360),
    intermissionMinutes: z.number().int().min(0).max(60),
    ageRating: z.string().max(12).default("S"),
  }),
  z.object({
    kind: z.literal("performance"),
    productionId: z.uuid(),
    venueId: z.uuid(),
    startsAtIso: z.string().min(10),
    tierACents: z.number().int().min(0).max(50000),
    tierBCents: z.number().int().min(0).max(50000),
    tierCCents: z.number().int().min(0).max(50000),
    kaikukorttiQuota: z.number().int().min(0).max(50).default(4),
  }),
]);

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireTheatreRole([
      "coop_admin",
      "theatre_admin",
      "box_office",
    ]);
    const body = await req.json().catch(() => null);
    const parsed = createShowSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Tarkista tiedot.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const theatreId = ctx.activeTheatre.theatreId;
    const data = parsed.data;

    if (data.kind === "production") {
      const slug = `${data.titleFi
        .toLowerCase()
        .replace(/ä/g, "a")
        .replace(/ö/g, "o")
        .replace(/å/g, "a")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)/g, "")}-${crypto.randomBytes(2).toString("hex")}`;

      const created = await withTenantDb(theatreId, async (tx) => {
        const [p] = await tx
          .insert(productions)
          .values({
            theatreId,
            slug,
            titleI18n: { fi: data.titleFi, sv: data.titleFi, en: data.titleFi },
            subtitleI18n: {
              fi: data.subtitleFi,
              sv: data.subtitleFi,
              en: data.subtitleFi,
            },
            synopsisI18n: {
              fi: data.synopsisFi,
              sv: data.synopsisFi,
              en: data.synopsisFi,
            },
            genre: data.genre,
            durationMinutes: data.durationMinutes,
            intermissionMinutes: data.intermissionMinutes,
            ageRating: data.ageRating,
            languages: ["fi"],
            subtitleLanguages: [],
            creditsJson: [],
            posterThemeJson: {
              bg: "#1B232B",
              fg: "#F7F5F0",
              accent: "#7D1D2B",
              motif: "archipelago",
              issueNo: "NEW / 2027",
            },
            isFeatured: false,
            status: "published",
          })
          .returning();
        return p;
      });

      await recordAuditLog({
        theatreId,
        actorUserId: ctx.user.id,
        actorRole: ctx.activeTheatre.role,
        action: "PRODUCTION_CREATED",
        targetType: "production",
        targetId: created.id,
      });

      return NextResponse.json({ production: created }, { status: 201 });
    }

    // Create performance + populate performance_seats from venue_seats
    const startsAt = new Date(data.startsAtIso);
    const doorsOpenAt = new Date(startsAt.getTime() - 45 * 60 * 1000);

    const createdPerf = await withTenantDb(theatreId, async (tx) => {
      const [venue] = await tx
        .select()
        .from(venues)
        .where(eq(venues.id, data.venueId));
      if (!venue) throw new Error("VENUE_NOT_FOUND");

      const [perf] = await tx
        .insert(performances)
        .values({
          theatreId,
          productionId: data.productionId,
          venueId: venue.id,
          startsAt,
          doorsOpenAt,
          status: "on_sale",
          kaikukorttiQuota: data.kaikukorttiQuota,
          kaikukorttiUsed: 0,
          gaCapacity: venue.seatingType === "general_admission" ? venue.capacity : 0,
          pricingTiersJson: {
            tiers: { A: data.tierACents, B: data.tierBCents, C: data.tierCCents },
            concessions: {
              seniorDiscountPercent: 15,
              studentDiscountPercent: 35,
              childPriceCents: Math.min(1800, data.tierCCents),
              professionalDiscountPercent: 40,
            },
          },
        })
        .returning();

      if (venue.seatingType === "reserved") {
        const masterSeats = await tx
          .select()
          .from(venueSeats)
          .where(eq(venueSeats.venueId, venue.id));
        if (masterSeats.length > 0) {
          await tx.insert(performanceSeats).values(
            masterSeats.map((vs) => ({
              performanceId: perf.id,
              venueSeatId: vs.id,
              theatreId,
              priceTier: vs.defaultTier,
              status: "available" as const,
            }))
          );
        }
      }

      return perf;
    });

    await recordAuditLog({
      theatreId,
      actorUserId: ctx.user.id,
      actorRole: ctx.activeTheatre.role,
      action: "PERFORMANCE_CREATED",
      targetType: "performance",
      targetId: createdPerf.id,
    });

    return NextResponse.json({ performance: createdPerf }, { status: 201 });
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
