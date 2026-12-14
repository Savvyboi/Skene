import type { Metadata } from "next";
import { Newsreader, Plus_Jakarta_Sans, JetBrains_Mono } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { routing } from "@/i18n/routing";
import { SiteHeader } from "@/components/editorial/SiteHeader";
import { SiteFooter } from "@/components/editorial/SiteFooter";
import { DemoSandboxLoader } from "@/components/demo/DemoSandboxLoader";
import "@/app/globals.css";

const newsreader = Newsreader({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600"],
  style: ["normal", "italic"],
  variable: "--font-newsreader",
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-jakarta",
});

const jetbrains = JetBrains_Mono({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500"],
  variable: "--font-jetbrains",
});

export const metadata: Metadata = {
  title: {
    default: "Skene — Suomen teatterien osuuskunta",
    template: "%s | Skene",
  },
  description:
    "Teatterien ja tanssiryhmien yhteinen osuuskuntapohjainen lippukauppa ja teatteri-CRM.",
};

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!routing.locales.includes(locale as "fi" | "sv" | "en")) {
    notFound();
  }
  setRequestLocale(locale);
  const messages = await getMessages();
  const isDemoMode = process.env.NEXT_PUBLIC_DEMO_MODE === "true";

  return (
    <html
      lang={locale}
      className={`${newsreader.variable} ${jakarta.variable} ${jetbrains.variable}`}
    >
      <body className="min-h-screen flex flex-col bg-paper text-ink antialiased selection:bg-burgundy selection:text-ivory">
        <NextIntlClientProvider locale={locale} messages={messages}>
          <SiteHeader locale={locale} />
          <div id="main-content" tabIndex={-1} className="flex-1 outline-none">
            {children}
          </div>
          <SiteFooter locale={locale} />
          {isDemoMode ? <DemoSandboxLoader locale={locale} /> : null}
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
