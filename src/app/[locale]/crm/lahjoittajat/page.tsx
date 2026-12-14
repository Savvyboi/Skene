import { setRequestLocale } from "next-intl/server";
import { requireCrmPageContext } from "@/lib/auth";
import { withTenantDb } from "@/db/client";
import { donorOpportunities } from "@/db/schema";
import { DonorsClient } from "@/components/crm/DonorsClient";
import type { SupportedLocale } from "@/config/brand";

export const dynamic = "force-dynamic";

export default async function CrmDonorsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const ctx = await requireCrmPageContext(locale, ["coop_admin", "theatre_admin"]);
  const theatreId = ctx.activeTheatre.theatreId;

  const rows = await withTenantDb(theatreId, async (tx) => {
    return tx.select().from(donorOpportunities);
  });

  return (
    <main className="space-y-6">
      <div className="border-b border-rule pb-4">
        <p className="text-xs uppercase tracking-[0.14em] text-graphite">
          {ctx.activeTheatre.theatreName} · Varainhankinta &amp; kummitoiminta
        </p>
        <h1 className="font-serif text-3xl text-ink mt-1">
          Tukijat &amp; lahjoitusputki
        </h1>
      </div>

      <DonorsClient
        locale={locale as SupportedLocale}
        opportunities={rows.map((r) => ({
          id: r.id,
          title: r.title,
          supporterName: r.supporterName,
          stage: r.stage,
          askAmountCents: r.askAmountCents,
          pledgedAmountCents: r.pledgedAmountCents,
          notes: r.notes,
        }))}
      />
    </main>
  );
}
