import Link from "next/link";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { getTheatreMicrositeBySlug, pickLocalized } from "@/lib/queries/storefront";
import type { SupportedLocale } from "@/config/brand";

export const dynamic = "force-dynamic";

export default async function EmbedTheatrePage({
  params,
}: {
  params: Promise<{ locale: string; theatreSlug: string }>;
}) {
  const { locale, theatreSlug } = await params;
  setRequestLocale(locale);
  const loc = locale as SupportedLocale;

  const data = await getTheatreMicrositeBySlug(theatreSlug);
  if (!data) notFound();

  const { theatre, productions } = data;

  return (
    <main className="p-4 sm:p-6 bg-ivory min-h-screen space-y-4">
      <div
        className="border-b border-rule pb-3 flex items-baseline justify-between gap-2"
        style={{ borderTop: `3px solid ${theatre.accentColor}`, paddingTop: "0.75rem" }}
      >
        <div>
          <h1 className="font-serif text-2xl text-ink">{theatre.name}</h1>
          <p className="text-xs text-graphite">
            {theatre.city} · Skene-osuuskuntalippukauppa
          </p>
        </div>
        <span className="text-[11px] font-mono uppercase tracking-wider text-graphite">
          Embed Widget
        </span>
      </div>

      <div className="divide-y divide-rule border border-rule">
        {productions.map((p) => (
          <div
            key={p.id}
            className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div>
              <h2 className="font-serif text-xl text-ink">
                {pickLocalized(p.titleI18n, loc)}
              </h2>
              <p className="text-xs text-graphite">
                {pickLocalized(p.subtitleI18n, loc)}
              </p>
            </div>
            <Link
              href={`/${loc}/esitykset/${p.slug}`}
              target="_top"
              className="bg-burgundy hover:bg-burgundy-hover text-ivory px-4 py-2 text-xs font-medium whitespace-nowrap text-center"
            >
              Valitse paikat →
            </Link>
          </div>
        ))}
      </div>
    </main>
  );
}
