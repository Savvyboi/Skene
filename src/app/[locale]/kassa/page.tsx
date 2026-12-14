import { setRequestLocale } from "next-intl/server";
import { CheckoutClient } from "@/components/checkout/CheckoutClient";
import type { SupportedLocale } from "@/config/brand";

export const dynamic = "force-dynamic";

export default async function CheckoutPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ lock?: string; cancelled?: string; pending?: string }>;
}) {
  const { locale } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);

  return (
    <CheckoutClient
      locale={locale as SupportedLocale}
      lockTokenParam={sp.lock ?? null}
      cancelled={sp.cancelled === "1"}
      pending={sp.pending === "1"}
    />
  );
}
