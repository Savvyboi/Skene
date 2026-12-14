import Link from "next/link";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { getTheatreMicrositeBySlug, pickLocalized } from "@/lib/queries/storefront";
import { TheatrePoster } from "@/components/editorial/TheatrePoster";
import { formatEur } from "@/lib/vat";
import type { SupportedLocale } from "@/config/brand";

export const dynamic = "force-dynamic";

export default async function TheatreMicrositePage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const loc = locale as SupportedLocale;

  const data = await getTheatreMicrositeBySlug(slug);
  if (!data) notFound();

  const { theatre, productions, venues, catering, passes } = data;
  const embedIframe = `<iframe src="/${loc}/embed/${theatre.slug}" title="${theatre.name} — Skene" style="width:100%;min-height:680px;border:1px solid #DDD8CE"></iframe>`;
  const embedScript = `<script src="/embed-widget.js" data-skene-theatre="${theatre.slug}" data-skene-locale="${loc}"></script>`;

  return (
    <main className="mx-auto max-w-6xl px-4 sm:px-6 py-10 space-y-12">
      <div
        className="border border-rule bg-ivory p-6 sm:p-10 space-y-4"
        style={{ borderTop: `4px solid ${theatre.accentColor}` }}
      >
        <div className="flex flex-wrap items-baseline justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-[0.14em] text-graphite">
              {theatre.city} · Y-tunnus {theatre.businessId}
            </p>
            <h1 className="font-serif text-4xl sm:text-5xl font-normal text-ink mt-1">
              {theatre.name}
            </h1>
          </div>
          <Link
            href={`/${loc}`}
            className="text-xs uppercase tracking-wider border border-rule px-3 py-2 hover:bg-linen"
          >
            ← Skene
          </Link>
        </div>
        <p className="text-base text-graphite max-w-3xl leading-relaxed">
          {pickLocalized(theatre.descriptionI18n, loc)}
        </p>
        <p className="text-sm font-mono text-ink">{theatre.address}</p>
      </div>

      {/* Repertoire */}
      <section aria-labelledby="theatre-rep-h" className="space-y-5">
        <h2
          id="theatre-rep-h"
          className="font-serif text-3xl font-normal border-b border-rule pb-3"
        >
          {loc === "sv" ? "Repertoar" : loc === "en" ? "Repertoire" : "Ohjelmisto"}
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {productions.map((prod) => (
            <article key={prod.id} className="border border-rule bg-ivory flex flex-col">
              <Link
                href={`/${loc}/esitykset/${prod.slug}`}
                className="aspect-[3/4] border-b border-rule overflow-hidden block"
              >
                <TheatrePoster
                  title={pickLocalized(prod.titleI18n, loc)}
                  theatreName={theatre.name}
                  genreLabel={prod.genre}
                  theme={prod.posterThemeJson}
                />
              </Link>
              <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                <div>
                  <h3 className="font-serif text-2xl text-ink">
                    <Link
                      href={`/${loc}/esitykset/${prod.slug}`}
                      className="hover:text-burgundy"
                    >
                      {pickLocalized(prod.titleI18n, loc)}
                    </Link>
                  </h3>
                  <p className="text-sm text-graphite mt-1">
                    {pickLocalized(prod.subtitleI18n, loc)}
                  </p>
                </div>
                <Link
                  href={`/${loc}/esitykset/${prod.slug}`}
                  className="text-xs font-medium uppercase tracking-wider text-burgundy hover:underline"
                >
                  {loc === "sv"
                    ? "Välj platser →"
                    : loc === "en"
                      ? "Choose seats →"
                      : "Valitse paikat →"}
                </Link>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Venues & Accessibility */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="border border-rule bg-ivory p-6 space-y-4">
          <h2 className="font-serif text-2xl font-normal text-ink border-b border-rule pb-2">
            {loc === "sv"
              ? "Tillgänglighet & salonger"
              : loc === "en"
                ? "Accessibility & Stages"
                : "Esteettömyys & näyttämöt"}
          </h2>
          <ul className="space-y-2 text-sm">
            {venues.map((v) => (
              <li key={v.id} className="flex justify-between border-b border-rule/60 pb-2">
                <span className="font-medium text-ink">{v.name}</span>
                <span className="font-mono text-xs text-graphite tabular-nums">
                  {v.capacity} paikkaa ({v.seatingType === "general_admission" ? "numeroimaton" : "numeroitu"})
                </span>
              </li>
            ))}
          </ul>
          <dl className="space-y-2 text-sm text-graphite">
            <div>
              <dt className="font-semibold text-ink">Pyörätuolipaikat</dt>
              <dd>{pickLocalized(theatre.accessibilityInfoJson.wheelchairNote, loc)}</dd>
            </div>
            <div>
              <dt className="font-semibold text-ink">Induktiosilmukka</dt>
              <dd>{pickLocalized(theatre.accessibilityInfoJson.hearingLoopNote, loc)}</dd>
            </div>
            <div>
              <dt className="font-semibold text-ink">Saapuminen</dt>
              <dd>{pickLocalized(theatre.accessibilityInfoJson.entranceNote, loc)}</dd>
            </div>
          </dl>
        </div>

        {/* Intermission Café + Passes */}
        <div className="border border-rule bg-ivory p-6 space-y-4">
          <h2 className="font-serif text-2xl font-normal text-ink border-b border-rule pb-2">
            {loc === "sv"
              ? "Pausservering & seriebiljetter"
              : loc === "en"
                ? "Intermission Café & Passes"
                : "Väliaikakahvila & sarjaliput"}
          </h2>
          <ul className="divide-y divide-rule text-sm">
            {catering.map((c) => (
              <li key={c.id} className="py-2 flex items-center justify-between gap-3">
                <div>
                  <span className="font-medium text-ink">
                    {pickLocalized(c.nameI18n, loc)}
                  </span>
                  <span className="ml-2 text-xs font-mono text-graphite">
                    [{c.dietaryTags.join(", ")}]
                  </span>
                </div>
                <span className="font-mono tabular-nums text-ink">
                  {formatEur(c.priceCents, loc)}
                </span>
              </li>
            ))}
          </ul>
          {passes.length > 0 && (
            <div className="pt-3 border-t border-rule space-y-2">
              {passes.map((p) => (
                <div
                  key={p.id}
                  className="bg-linen p-3 flex items-center justify-between gap-3 text-sm"
                >
                  <span className="font-medium">{pickLocalized(p.nameI18n, loc)}</span>
                  <Link
                    href={`/${loc}/sarjaliput`}
                    className="font-mono text-burgundy underline"
                  >
                    {formatEur(p.priceCents, loc)} →
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Embeddable Widget Snippet for Theatre Website */}
      <section className="border border-rule bg-linen p-6 space-y-3">
        <h2 className="font-serif text-xl text-ink">
          {loc === "en"
            ? "Embeddable Checkout Widget"
            : loc === "sv"
              ? "Inbäddningsbar biljettwidget"
              : "Upotettava lippukauppa teatterin omille sivuille"}
        </h2>
        <p className="text-xs text-graphite">
          WordPress / Drupal / staattinen verkkosivu — liitä kumpi tahansa koodi suoraan sivulle:
        </p>
        <div className="space-y-2">
          <pre className="bg-ivory border border-rule p-3 text-xs font-mono overflow-x-auto">
            {embedIframe}
          </pre>
          <pre className="bg-ivory border border-rule p-3 text-xs font-mono overflow-x-auto">
            {embedScript}
          </pre>
        </div>
        <Link
          href={`/${loc}/embed/${theatre.slug}`}
          className="inline-block text-xs font-medium text-burgundy underline"
        >
          Avaa upotusesikatselu (/{loc}/embed/{theatre.slug}) →
        </Link>
      </section>
    </main>
  );
}
