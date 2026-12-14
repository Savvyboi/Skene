import { setRequestLocale } from "next-intl/server";
import { getStorefrontDiscoveryData } from "@/lib/queries/storefront";
import { DiscoveryClient } from "@/components/editorial/DiscoveryClient";
import type { SupportedLocale } from "@/config/brand";

export const dynamic = "force-dynamic";

export default async function HomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const data = await getStorefrontDiscoveryData();

  return (
    <DiscoveryClient
      locale={locale as SupportedLocale}
      performances={data.performances}
      theatres={data.theatres.map((t) => ({
        id: t.id,
        slug: t.slug,
        name: t.name,
        city: t.city,
        accentColor: t.accentColor,
      }))}
    />
  );
}
