import { setRequestLocale } from "next-intl/server";
import Link from "next/link";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { seasonPassProducts, theatres } from "@/db/schema";
import { pickLocalized } from "@/lib/queries/storefront";
import { SeasonPassClient } from "@/components/checkout/SeasonPassClient";
import type { SupportedLocale } from "@/config/brand";

export const dynamic = "force-dynamic";

export default async function SeasonPassesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const loc = locale as SupportedLocale;

  const rows = await db
    .select({
      product: seasonPassProducts,
      theatreName: theatres.name,
      theatreSlug: theatres.slug,
      accentColor: theatres.accentColor,
    })
    .from(seasonPassProducts)
    .innerJoin(theatres, eq(theatres.id, seasonPassProducts.theatreId))
    .where(eq(seasonPassProducts.isActive, true));

  return (
    <main className="mx-auto max-w-5xl px-4 sm:px-6 py-10 space-y-8">
      <div className="border-b border-rule pb-4 flex flex-wrap items-baseline justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.14em] text-graphite">
            Kausikortit &amp; sarjaliput
          </p>
          <h1 className="font-serif text-4xl font-normal text-ink mt-1">
            {loc === "sv"
              ? "Seriebiljetter & abonnemang"
              : loc === "en"
                ? "Season Passes & Serial Tickets"
                : "Kausikortit ja sarjaliput"}
          </h1>
        </div>
        <Link href={`/${loc}`} className="text-xs underline text-graphite hover:text-ink">
          ← {loc === "en" ? "Back to calendar" : "Takaisin ohjelmistoon"}
        </Link>
      </div>

      <SeasonPassClient
        locale={loc}
        products={rows.map((r) => ({
          id: r.product.id,
          slug: r.product.slug,
          name: pickLocalized(r.product.nameI18n, loc),
          description: pickLocalized(r.product.descriptionI18n, loc),
          totalCredits: r.product.totalCredits,
          priceCents: r.product.priceCents,
          vatRateBps: r.product.vatRateBps,
          validDays: r.product.validDays,
          theatreName: r.theatreName,
          accentColor: r.accentColor,
        }))}
      />
    </main>
  );
}
