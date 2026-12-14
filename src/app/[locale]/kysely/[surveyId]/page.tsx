import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { postShowSurveys, productions, theatres } from "@/db/schema";
import { pickLocalized } from "@/lib/queries/storefront";
import type { SupportedLocale } from "@/config/brand";
import { SurveyFormClient } from "@/components/editorial/SurveyFormClient";

export const dynamic = "force-dynamic";

export default async function PublicSurveyPage({
  params,
}: {
  params: Promise<{ locale: string; surveyId: string }>;
}) {
  const { locale, surveyId } = await params;
  setRequestLocale(locale);
  const loc = locale as SupportedLocale;

  const [row] = await db
    .select({
      survey: postShowSurveys,
      productionTitle: productions.titleI18n,
      theatreName: theatres.name,
    })
    .from(postShowSurveys)
    .innerJoin(productions, eq(productions.id, postShowSurveys.productionId))
    .innerJoin(theatres, eq(theatres.id, postShowSurveys.theatreId))
    .where(eq(postShowSurveys.id, surveyId));

  if (!row) notFound();

  return (
    <main className="mx-auto max-w-2xl px-4 sm:px-6 py-10 space-y-6">
      <div className="border-b border-rule pb-4">
        <p className="text-xs uppercase tracking-[0.14em] text-graphite">
          {row.theatreName} · {pickLocalized(row.productionTitle, loc)}
        </p>
        <h1 className="font-serif text-3xl font-normal text-ink mt-1">
          {row.survey.title}
        </h1>
      </div>

      <SurveyFormClient
        surveyId={row.survey.id}
        questionPrompt={row.survey.questionPrompt}
      />
    </main>
  );
}
