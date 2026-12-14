import { eq } from "drizzle-orm";
import { setRequestLocale } from "next-intl/server";
import { requireCrmPageContext } from "@/lib/auth";
import { withTenantDb } from "@/db/client";
import { postShowSurveys, surveyResponses, productions } from "@/db/schema";
import { SurveysClient } from "@/components/crm/SurveysClient";
import type { SupportedLocale } from "@/config/brand";

export const dynamic = "force-dynamic";

export default async function CrmSurveysPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const loc = locale as SupportedLocale;
  const ctx = await requireCrmPageContext(locale, ["coop_admin", "theatre_admin"]);
  const theatreId = ctx.activeTheatre.theatreId;

  const { prodRows, surveyRows, respRows } = await withTenantDb(
    theatreId,
    async (tx) => {
      const prodRows = await tx.select().from(productions);
      const surveyRows = await tx
        .select({
          survey: postShowSurveys,
          prodTitle: productions.titleI18n,
        })
        .from(postShowSurveys)
        .innerJoin(productions, eq(productions.id, postShowSurveys.productionId));
      const respRows = await tx.select().from(surveyResponses);
      return { prodRows, surveyRows, respRows };
    }
  );

  return (
    <main className="space-y-6">
      <div className="border-b border-rule pb-4">
        <p className="text-xs uppercase tracking-[0.14em] text-graphite">
          {ctx.activeTheatre.theatreName}
        </p>
        <h1 className="font-serif text-3xl text-ink mt-1">
          Katsojakyselyt &amp; NPS-palaute
        </h1>
      </div>

      <SurveysClient
        locale={locale}
        productions={prodRows.map((p) => ({
          id: p.id,
          title: p.titleI18n[loc] || p.titleI18n.fi,
        }))}
        surveys={surveyRows.map(({ survey, prodTitle }) => {
          const rs = respRows.filter((r) => r.surveyId === survey.id);
          const avgNps =
            rs.length > 0
              ? rs.reduce((a, b) => a + b.npsScore, 0) / rs.length
              : null;
          return {
            id: survey.id,
            title: survey.title,
            productionTitle: prodTitle[loc] || prodTitle.fi,
            questionPrompt: survey.questionPrompt,
            sentCount: survey.sentCount,
            avgNps,
            responses: rs.map((r) => ({
              id: r.id,
              npsScore: r.npsScore,
              comment: r.comment,
            })),
          };
        })}
      />
    </main>
  );
}
