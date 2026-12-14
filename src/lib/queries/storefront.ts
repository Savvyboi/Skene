import { asc, eq, and, gt, sql } from "drizzle-orm";
import { db } from "@/db/client";
import {
  theatres,
  productions,
  performances,
  venues,
  performanceSeats,
  cateringItems,
  seasonPassProducts,
  type LocalizedText,
  type PosterTheme,
  type PerformancePricingTiers,
} from "@/db/schema";
import type { SupportedLocale } from "@/config/brand";

export function pickLocalized(
  text: LocalizedText | null | undefined,
  locale: SupportedLocale
): string {
  if (!text) return "";
  return text[locale] || text.fi || text.en || text.sv || "";
}

export interface DiscoveryPerformanceItem {
  performanceId: string;
  startsAt: string;
  doorsOpenAt: string;
  status: "on_sale" | "sold_out" | "cancelled";
  kaikukorttiRemaining: number;
  availableSeats: number;
  totalSeats: number;
  isGeneralAdmission: boolean;
  minPriceCents: number;
  production: {
    id: string;
    slug: string;
    title: LocalizedText;
    subtitle: LocalizedText;
    genre: string;
    durationMinutes: number;
    intermissionMinutes: number;
    ageRating: string;
    languages: string[];
    subtitleLanguages: string[];
    posterTheme: PosterTheme;
    isFeatured: boolean;
  };
  theatre: {
    id: string;
    slug: string;
    name: string;
    city: string;
    accentColor: string;
  };
  venue: {
    id: string;
    name: string;
    seatingType: "reserved" | "general_admission";
    hasWheelchair: boolean;
    hasHearingLoop: boolean;
  };
}

export async function getStorefrontDiscoveryData() {
  const allTheatres = await db
    .select()
    .from(theatres)
    .where(eq(theatres.isActive, true))
    .orderBy(asc(theatres.name));

  const allProductions = await db
    .select()
    .from(productions)
    .where(eq(productions.status, "published"));

  const allVenues = await db.select().from(venues);

  // Reclaim expired locks first so remaining counts are accurate
  await db
    .update(performanceSeats)
    .set({ status: "available", lockToken: null, lockExpiresAt: null })
    .where(
      and(
        eq(performanceSeats.status, "locked"),
        sql`${performanceSeats.lockExpiresAt} < NOW()`
      )
    );

  const upcomingPerfs = await db
    .select()
    .from(performances)
    .where(gt(performances.startsAt, new Date(Date.now() - 12 * 3600 * 1000)))
    .orderBy(asc(performances.startsAt));

  // Aggregate seat counts per performance
  const seatCounts = await db
    .select({
      performanceId: performanceSeats.performanceId,
      available: sql<number>`COUNT(*) FILTER (WHERE ${performanceSeats.status} = 'available')::int`,
      total: sql<number>`COUNT(*)::int`,
    })
    .from(performanceSeats)
    .groupBy(performanceSeats.performanceId);

  const seatCountMap = new Map(
    seatCounts.map((r) => [r.performanceId, { available: r.available, total: r.total }])
  );
  const theatreMap = new Map(allTheatres.map((t) => [t.id, t]));
  const prodMap = new Map(allProductions.map((p) => [p.id, p]));
  const venueMap = new Map(allVenues.map((v) => [v.id, v]));

  const items: DiscoveryPerformanceItem[] = [];

  for (const perf of upcomingPerfs) {
    const prod = prodMap.get(perf.productionId);
    const theatre = theatreMap.get(perf.theatreId);
    const venue = venueMap.get(perf.venueId);
    if (!prod || !theatre || !venue) continue;

    const isGA = venue.seatingType === "general_admission";
    const counts = seatCountMap.get(perf.id) ?? { available: 0, total: 0 };
    const availableSeats = isGA
      ? Math.max(0, perf.gaCapacity - perf.gaSoldCount - perf.gaLockedCount)
      : counts.available;
    const totalSeats = isGA ? perf.gaCapacity : counts.total;

    const tiers = perf.pricingTiersJson as PerformancePricingTiers;
    const minPriceCents = Math.min(tiers.tiers.A, tiers.tiers.B, tiers.tiers.C);

    items.push({
      performanceId: perf.id,
      startsAt: perf.startsAt.toISOString(),
      doorsOpenAt: perf.doorsOpenAt.toISOString(),
      status: availableSeats === 0 ? "sold_out" : perf.status,
      kaikukorttiRemaining: Math.max(0, perf.kaikukorttiQuota - perf.kaikukorttiUsed),
      availableSeats,
      totalSeats,
      isGeneralAdmission: isGA,
      minPriceCents,
      production: {
        id: prod.id,
        slug: prod.slug,
        title: prod.titleI18n,
        subtitle: prod.subtitleI18n,
        genre: prod.genre,
        durationMinutes: prod.durationMinutes,
        intermissionMinutes: prod.intermissionMinutes,
        ageRating: prod.ageRating,
        languages: prod.languages,
        subtitleLanguages: prod.subtitleLanguages,
        posterTheme: prod.posterThemeJson,
        isFeatured: prod.isFeatured,
      },
      theatre: {
        id: theatre.id,
        slug: theatre.slug,
        name: theatre.name,
        city: theatre.city,
        accentColor: theatre.accentColor,
      },
      venue: {
        id: venue.id,
        name: venue.name,
        seatingType: venue.seatingType,
        hasWheelchair: true,
        hasHearingLoop: true,
      },
    });
  }

  return {
    theatres: allTheatres,
    productions: allProductions,
    performances: items,
  };
}

export async function getProductionDetailBySlug(slug: string) {
  const [prod] = await db
    .select()
    .from(productions)
    .where(eq(productions.slug, slug));
  if (!prod) return null;

  const [theatre] = await db
    .select()
    .from(theatres)
    .where(eq(theatres.id, prod.theatreId));
  if (!theatre) return null;

  const prodPerfs = await db
    .select()
    .from(performances)
    .where(eq(performances.productionId, prod.id))
    .orderBy(asc(performances.startsAt));

  const venueIds = Array.from(new Set(prodPerfs.map((p) => p.venueId)));
  const allVenues =
    venueIds.length > 0
      ? await db.select().from(venues).where(eq(venues.theatreId, theatre.id))
      : [];
  const venueMap = new Map(allVenues.map((v) => [v.id, v]));

  const catering = await db
    .select()
    .from(cateringItems)
    .where(and(eq(cateringItems.theatreId, theatre.id), eq(cateringItems.isActive, true)));

  const seatCounts = await db
    .select({
      performanceId: performanceSeats.performanceId,
      available: sql<number>`COUNT(*) FILTER (WHERE ${performanceSeats.status} = 'available')::int`,
    })
    .from(performanceSeats)
    .where(eq(performanceSeats.theatreId, theatre.id))
    .groupBy(performanceSeats.performanceId);
  const countMap = new Map(seatCounts.map((s) => [s.performanceId, s.available]));

  return {
    production: prod,
    theatre,
    catering,
    showtimes: prodPerfs.map((p) => {
      const v = venueMap.get(p.venueId);
      const isGA = v?.seatingType === "general_admission";
      const available = isGA
        ? Math.max(0, p.gaCapacity - p.gaSoldCount - p.gaLockedCount)
        : countMap.get(p.id) ?? 0;
      return {
        ...p,
        venueName: v?.name ?? "Sali",
        seatingType: v?.seatingType ?? "reserved",
        availableSeats: available,
      };
    }),
  };
}

export async function getTheatreMicrositeBySlug(slug: string) {
  const [theatre] = await db
    .select()
    .from(theatres)
    .where(eq(theatres.slug, slug));
  if (!theatre) return null;

  const theatreProds = await db
    .select()
    .from(productions)
    .where(and(eq(productions.theatreId, theatre.id), eq(productions.status, "published")));

  const theatreVenues = await db
    .select()
    .from(venues)
    .where(eq(venues.theatreId, theatre.id));

  const theatreCatering = await db
    .select()
    .from(cateringItems)
    .where(and(eq(cateringItems.theatreId, theatre.id), eq(cateringItems.isActive, true)));

  const theatrePasses = await db
    .select()
    .from(seasonPassProducts)
    .where(and(eq(seasonPassProducts.theatreId, theatre.id), eq(seasonPassProducts.isActive, true)));

  return {
    theatre,
    productions: theatreProds,
    venues: theatreVenues,
    catering: theatreCatering,
    passes: theatrePasses,
  };
}
