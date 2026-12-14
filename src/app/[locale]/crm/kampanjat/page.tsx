import { and, desc, eq, isNull } from "drizzle-orm";
import { setRequestLocale } from "next-intl/server";
import { requireCrmPageContext } from "@/lib/auth";
import { withTenantDb } from "@/db/client";
import { emailCampaigns, patrons } from "@/db/schema";
import { CampaignsClient } from "@/components/crm/CampaignsClient";

export const dynamic = "force-dynamic";

export default async function CrmCampaignsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const ctx = await requireCrmPageContext(locale, ["coop_admin", "theatre_admin"]);
  const theatreId = ctx.activeTheatre.theatreId;

  const { campaigns, totalOptedIn, tagCounts } = await withTenantDb(
    theatreId,
    async (tx) => {
      const campaigns = await tx
        .select()
        .from(emailCampaigns)
        .orderBy(desc(emailCampaigns.createdAt));

      const optedIn = await tx
        .select()
        .from(patrons)
        .where(
          and(
            eq(patrons.marketingTheatreOptIn, true),
            isNull(patrons.anonymizedAt)
          )
        );

      const tagCounts: Record<string, number> = {};
      for (const p of optedIn) {
        for (const tag of p.tags) {
          tagCounts[tag] = (tagCounts[tag] ?? 0) + 1;
        }
      }

      return { campaigns, totalOptedIn: optedIn.length, tagCounts };
    }
  );

  return (
    <main className="space-y-6">
      <div className="border-b border-rule pb-4">
        <p className="text-xs uppercase tracking-[0.14em] text-graphite">
          {ctx.activeTheatre.theatreName} · GDPR-luvallinen viestintä
        </p>
        <h1 className="font-serif text-3xl text-ink mt-1">Uutiskirjeet &amp; kampanjat</h1>
      </div>

      <CampaignsClient
        locale={locale}
        optedInCountByTag={tagCounts}
        totalOptedIn={totalOptedIn}
        campaigns={campaigns.map((c) => ({
          id: c.id,
          subject: c.subject,
          segmentTag: c.segmentTag,
          recipientCount: c.recipientCount,
          sentAtIso: c.sentAt ? c.sentAt.toISOString() : null,
        }))}
      />
    </main>
  );
}
