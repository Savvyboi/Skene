import Link from "next/link";
import { notFound } from "next/navigation";
import { setRequestLocale, getTranslations } from "next-intl/server";
import { getProductionDetailBySlug, pickLocalized } from "@/lib/queries/storefront";
import { TheatrePoster } from "@/components/editorial/TheatrePoster";
import { ProductionBookingFlow } from "@/components/seat-map/ProductionBookingFlow";
import type { SupportedLocale } from "@/config/brand";

export const dynamic = "force-dynamic";

export default async function ProductionDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; slug: string }>;
  searchParams: Promise<{ perf?: string }>;
}) {
  const { locale, slug } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  const loc = locale as SupportedLocale;
  const tProd = await getTranslations("production");
  const tGenres = await getTranslations("genres");

  const data = await getProductionDetailBySlug(slug);
  if (!data) notFound();

  const { production, theatre, catering, showtimes } = data;
  const title = pickLocalized(production.titleI18n, loc);
  const subtitle = pickLocalized(production.subtitleI18n, loc);
  const synopsis = pickLocalized(production.synopsisI18n, loc);
  const warnings = pickLocalized(production.contentWarningsI18n, loc);

  return (
    <main className="mx-auto max-w-6xl px-4 sm:px-6 py-10 space-y-12">
      {/* Editorial Top Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 border-b border-rule pb-10">
        <div className="lg:col-span-5 border border-rule aspect-[3/4] overflow-hidden bg-ivory">
          <TheatrePoster
            title={title}
            theatreName={theatre.name}
            genreLabel={tGenres(production.genre as "drama")}
            theme={production.posterThemeJson}
            aspect="portrait"
          />
        </div>

        <div className="lg:col-span-7 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs uppercase tracking-[0.12em] text-graphite">
              <Link
                href={`/${loc}/teatterit/${theatre.slug}`}
                className="text-burgundy font-semibold hover:underline"
              >
                {theatre.name}
              </Link>
              <span>·</span>
              <span>{theatre.city}</span>
              <span>·</span>
              <span>{tGenres(production.genre as "drama")}</span>
            </div>

            <h1 className="font-serif text-4xl sm:text-5xl font-normal tracking-tight text-ink leading-[1.08]">
              {title}
            </h1>
            <p className="text-lg text-graphite leading-relaxed">{subtitle}</p>
            <p className="text-sm sm:text-base text-ink leading-relaxed pt-2">
              {synopsis}
            </p>
          </div>

          {/* Metadata & Credits Table */}
          <div className="space-y-5 pt-4 border-t border-rule">
            <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
              <div>
                <dt className="uppercase tracking-wider text-graphite">
                  {tProd("duration")}
                </dt>
                <dd className="font-medium text-ink mt-0.5 tabular-nums">
                  {tProd("minutes", { min: production.durationMinutes })}{" "}
                  <span className="text-graphite font-normal block">
                    {production.intermissionMinutes > 0
                      ? tProd("includesIntermission", {
                          min: production.intermissionMinutes,
                        })
                      : tProd("noIntermission")}
                  </span>
                </dd>
              </div>
              <div>
                <dt className="uppercase tracking-wider text-graphite">
                  {tProd("ageRating")}
                </dt>
                <dd className="font-mono font-medium text-ink mt-0.5">
                  {production.ageRating}
                </dd>
              </div>
              <div>
                <dt className="uppercase tracking-wider text-graphite">
                  {tProd("language")}
                </dt>
                <dd className="font-mono font-medium text-ink mt-0.5 uppercase">
                  {production.languages.join(", ")}
                </dd>
              </div>
              <div>
                <dt className="uppercase tracking-wider text-graphite">
                  {tProd("surtitles")}
                </dt>
                <dd className="font-mono font-medium text-ink mt-0.5 uppercase">
                  {production.subtitleLanguages.length > 0
                    ? production.subtitleLanguages.join(", ")
                    : "—"}
                </dd>
              </div>
            </dl>

            {warnings && (
              <div className="bg-linen border border-rule px-4 py-2.5 text-xs text-graphite">
                <strong className="text-ink uppercase tracking-wider mr-2">
                  {tProd("contentWarnings")}:
                </strong>
                {warnings}
              </div>
            )}

            <div>
              <h2 className="text-xs uppercase tracking-wider text-graphite font-semibold mb-2">
                {tProd("credits")}
              </h2>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 text-sm">
                {production.creditsJson.map((c, idx) => (
                  <div key={idx} className="flex justify-between border-b border-rule/60 py-1 gap-2">
                    <dt className="text-graphite">{pickLocalized(c.role, loc)}</dt>
                    <dd className="text-ink font-medium text-right">{c.name}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </div>
      </div>

      {/* Showtimes + Interactive Seat Map + Catering */}
      <ProductionBookingFlow
        locale={loc}
        productionSlug={production.slug}
        productionTitle={title}
        theatreId={theatre.id}
        theatreName={theatre.name}
        showtimes={showtimes.map((s) => ({
          id: s.id,
          startsAt: s.startsAt.toISOString(),
          doorsOpenAt: s.doorsOpenAt.toISOString(),
          venueName: s.venueName,
          seatingType: s.seatingType,
          status: s.status,
          availableSeats: s.availableSeats,
          kaikukorttiQuota: s.kaikukorttiQuota,
          kaikukorttiUsed: s.kaikukorttiUsed,
        }))}
        initialPerformanceId={sp.perf ?? null}
        cateringItems={catering.map((c) => ({
          id: c.id,
          nameI18n: c.nameI18n,
          descriptionI18n: c.descriptionI18n,
          priceCents: c.priceCents,
          vatRateBps: c.vatRateBps,
          isAlcohol: c.isAlcohol,
          dietaryTags: c.dietaryTags,
        }))}
      />
    </main>
  );
}
