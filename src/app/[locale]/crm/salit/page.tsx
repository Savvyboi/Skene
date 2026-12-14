import { setRequestLocale } from "next-intl/server";
import { requireCrmPageContext } from "@/lib/auth";
import { withTenantDb } from "@/db/client";
import { venues, venueSeats } from "@/db/schema";
import { VenueMapDesigner } from "@/components/crm/VenueMapDesigner";

export const dynamic = "force-dynamic";

export default async function CrmVenuesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const ctx = await requireCrmPageContext(locale, ["coop_admin", "theatre_admin"]);
  const theatreId = ctx.activeTheatre.theatreId;

  const data = await withTenantDb(theatreId, async (tx) => {
    const vList = await tx.select().from(venues);
    const sList = await tx.select().from(venueSeats);
    return vList.map((v) => ({
      id: v.id,
      name: v.name,
      seatingType: v.seatingType,
      seatMapJson: v.seatMapJson,
      seats: sList
        .filter((s) => s.venueId === v.id)
        .map((s) => ({
          key: s.id,
          id: s.id,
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
        })),
    }));
  });

  return (
    <main className="space-y-6">
      <div className="border-b border-rule pb-4">
        <p className="text-xs uppercase tracking-[0.14em] text-graphite">
          {ctx.activeTheatre.theatreName}
        </p>
        <h1 className="font-serif text-3xl text-ink mt-1">
          Salisuunnittelija (Drag-and-Drop)
        </h1>
      </div>

      <VenueMapDesigner initialVenues={data} />
    </main>
  );
}
