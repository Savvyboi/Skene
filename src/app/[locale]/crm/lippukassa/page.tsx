import { desc, eq } from "drizzle-orm";
import { setRequestLocale } from "next-intl/server";
import { requireCrmPageContext } from "@/lib/auth";
import { withTenantDb } from "@/db/client";
import {
  performances,
  productions,
  venues,
  groupReservations,
} from "@/db/schema";
import { BoxOfficeClient } from "@/components/crm/BoxOfficeClient";
import type { SupportedLocale } from "@/config/brand";

export const dynamic = "force-dynamic";

export default async function CrmBoxOfficePage({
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

  const { perfRows, groupRows } = await withTenantDb(theatreId, async (tx) => {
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

    const groupRows = await tx
      .select()
      .from(groupReservations)
      .orderBy(desc(groupReservations.createdAt));

    return { perfRows, groupRows };
  });

  return (
    <main className="space-y-6">
      <div className="border-b border-rule pb-4">
        <p className="text-xs uppercase tracking-[0.14em] text-graphite">
          {ctx.activeTheatre.theatreName}
        </p>
        <h1 className="font-serif text-3xl text-ink mt-1">
          Lippukassa &amp; ryhmävaraukset
        </h1>
      </div>

      <BoxOfficeClient
        locale={loc}
        performances={perfRows.map((r) => ({
          id: r.perf.id,
          productionTitle: r.prodTitle[loc] || r.prodTitle.fi,
          venueName: r.venueName,
          startsAtIso: r.perf.startsAt.toISOString(),
          seatingType: r.seatingType,
        }))}
        groups={groupRows.map((g) => ({
          id: g.id,
          organizationName: g.organizationName,
          contactName: g.contactName,
          contactEmail: g.contactEmail,
          invoiceReference: g.invoiceReference,
          seatCount: g.seatCount,
          totalCents: g.totalCents,
          dueAtIso: g.dueAt.toISOString(),
          status: g.status,
        }))}
      />
    </main>
  );
}
