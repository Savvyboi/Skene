import { desc, sql } from "drizzle-orm";
import { setRequestLocale } from "next-intl/server";
import { requireCrmPageContext } from "@/lib/auth";
import { withTenantDb } from "@/db/client";
import { patrons, orders } from "@/db/schema";
import { PatronsClient } from "@/components/crm/PatronsClient";
import type { SupportedLocale } from "@/config/brand";

export const dynamic = "force-dynamic";

export default async function CrmPatronsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const ctx = await requireCrmPageContext(locale, [
    "coop_admin",
    "theatre_admin",
    "box_office",
  ]);
  const theatreId = ctx.activeTheatre.theatreId;
  const hideStaffNotes = ctx.activeTheatre.role === "coop_admin";

  const rows = await withTenantDb(theatreId, async (tx) => {
    const pList = await tx
      .select()
      .from(patrons)
      .orderBy(desc(patrons.createdAt));

    const stats = await tx
      .select({
        patronId: orders.patronId,
        orderCount: sql<number>`COUNT(*) FILTER (WHERE ${orders.status} = 'paid')::int`,
        lifetimeSpendCents: sql<number>`COALESCE(SUM(${orders.totalCents}) FILTER (WHERE ${orders.status} = 'paid'), 0)::int`,
      })
      .from(orders)
      .groupBy(orders.patronId);
    const statMap = new Map(stats.map((s) => [s.patronId, s]));

    return pList.map((p) => ({
      id: p.id,
      fullName: p.fullName,
      email: p.email,
      phone: p.phone,
      marketingTheatreOptIn: p.marketingTheatreOptIn,
      marketingCoopOptIn: p.marketingCoopOptIn,
      consentUpdatedAt: p.consentUpdatedAt ? p.consentUpdatedAt.toISOString() : null,
      consentPolicyVersion: p.consentPolicyVersion,
      accessibilityNotes: p.accessibilityNotes,
      staffNotes: hideStaffNotes ? null : p.staffNotes,
      tags: p.tags,
      anonymizedAt: p.anonymizedAt ? p.anonymizedAt.toISOString() : null,
      orderCount: statMap.get(p.id)?.orderCount ?? 0,
      lifetimeSpendCents: statMap.get(p.id)?.lifetimeSpendCents ?? 0,
    }));
  });

  return (
    <main className="space-y-6">
      <div className="border-b border-rule pb-4">
        <p className="text-xs uppercase tracking-[0.14em] text-graphite">
          {ctx.activeTheatre.theatreName} · Rekisterinpitäjäkohtainen asiakasrekisteri
        </p>
        <h1 className="font-serif text-3xl text-ink mt-1">
          Asiakkaat (360°) &amp; GDPR-hallinta
        </h1>
      </div>

      <PatronsClient
        locale={locale as SupportedLocale}
        role={ctx.activeTheatre.role}
        patrons={rows}
      />
    </main>
  );
}
