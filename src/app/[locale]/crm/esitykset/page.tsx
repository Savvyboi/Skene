import { eq } from "drizzle-orm";
import { setRequestLocale } from "next-intl/server";
import { requireCrmPageContext } from "@/lib/auth";
import { withTenantDb } from "@/db/client";
import { productions, venues, performances } from "@/db/schema";
import { ShowsManagerClient } from "@/components/crm/ShowsManagerClient";
import type { SupportedLocale } from "@/config/brand";

export const dynamic = "force-dynamic";

export default async function CrmShowsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const loc = locale as SupportedLocale;
  const ctx = await requireCrmPageContext(locale, [
    "coop_admin",
    "theatre_admin",
    "box_office",
  ]);
  const theatreId = ctx.activeTheatre.theatreId;

  const { prodRows, venueRows, perfRows } = await withTenantDb(
    theatreId,
    async (tx) => {
      const prodRows = await tx.select().from(productions);
      const venueRows = await tx.select().from(venues);
      const perfRows = await tx
        .select({
          perf: performances,
          prodTitle: productions.titleI18n,
          venueName: venues.name,
          seatingType: venues.seatingType,
        })
        .from(performances)
        .innerJoin(productions, eq(productions.id, performances.productionId))
        .innerJoin(venues, eq(venues.id, performances.venueId))
        .orderBy(performances.startsAt);

      return { prodRows, venueRows, perfRows };
    }
  );

  return (
    <main className="space-y-6">
      <div className="border-b border-rule pb-4">
        <p className="text-xs uppercase tracking-[0.14em] text-graphite">
          {ctx.activeTheatre.theatreName}
        </p>
        <h1 className="font-serif text-3xl text-ink mt-1">
          Esitykset, näytökset &amp; kiintiöt
        </h1>
      </div>

      <ShowsManagerClient
        theatreSlug={ctx.activeTheatre.theatreSlug}
        productions={prodRows.map((p) => ({
          id: p.id,
          title: p.titleI18n[loc] || p.titleI18n.fi,
          genre: p.genre,
        }))}
        venues={venueRows.map((v) => ({
          id: v.id,
          name: v.name,
          seatingType: v.seatingType,
        }))}
        performances={perfRows.map((r) => ({
          id: r.perf.id,
          productionTitle: r.prodTitle[loc] || r.prodTitle.fi,
          venueName: r.venueName,
          startsAtIso: r.perf.startsAt.toISOString(),
          seatingType: r.seatingType,
        }))}
      />
    </main>
  );
}
