"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";

const LOCALES = ["fi", "sv", "en"] as const;

export function SiteHeader({ locale }: { locale: string }) {
  const t = useTranslations("nav");
  const pathname = usePathname() ?? `/${locale}`;

  const isEmbed = pathname.includes("/embed/");
  if (isEmbed) return null;

  const stripLocale = (path: string) => {
    const parts = path.split("/");
    if (parts.length > 1 && LOCALES.includes(parts[1] as "fi" | "sv" | "en")) {
      const rest = parts.slice(2).join("/");
      return rest ? `/${rest}` : "";
    }
    return path === "/" ? "" : path;
  };

  const basePath = stripLocale(pathname);

  return (
    <header className="border-b border-rule bg-paper no-print">
      <a href="#main-content" className="skip-link visually-hidden">
        {t("skipToContent")}
      </a>
      <div className="mx-auto max-w-6xl px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <div className="flex items-baseline gap-6">
          <Link
            href={`/${locale}`}
            className="font-serif text-2xl tracking-tight font-medium text-ink hover:text-burgundy transition-colors"
          >
            SKENE
          </Link>
          <span className="hidden md:inline text-xs uppercase tracking-[0.14em] text-graphite">
            Osuuskunta
          </span>
        </div>

        <nav
          aria-label="Primary"
          className="hidden md:flex items-center gap-6 text-sm text-ink"
        >
          <Link
            href={`/${locale}`}
            className="hover:text-burgundy transition-colors"
          >
            {t("shows")}
          </Link>
          <Link
            href={`/${locale}#teatterit`}
            className="hover:text-burgundy transition-colors"
          >
            {t("theatres")}
          </Link>
          <Link
            href={`/${locale}/sarjaliput`}
            className="hover:text-burgundy transition-colors"
          >
            {t("passes")}
          </Link>
          <Link
            href={`/${locale}#kalenteri`}
            className="hover:text-burgundy transition-colors"
          >
            {t("calendar")}
          </Link>
        </nav>

        <div className="flex items-center gap-3 sm:gap-4 text-xs">
          <nav aria-label="Language" className="flex items-center border border-rule bg-ivory">
            {LOCALES.map((loc) => {
              const active = loc === locale;
              return (
                <Link
                  key={loc}
                  href={`/${loc}${basePath}`}
                  hrefLang={loc}
                  aria-current={active ? "page" : undefined}
                  className={`px-2.5 py-1.5 uppercase tracking-wider font-medium transition-colors ${
                    active
                      ? "bg-ink text-ivory"
                      : "text-graphite hover:text-ink hover:bg-linen"
                  }`}
                >
                  {loc}
                </Link>
              );
            })}
          </nav>

          <Link
            href={`/${locale}/crm`}
            className="border border-ink px-3 py-1.5 font-medium text-ink hover:bg-ink hover:text-ivory transition-colors whitespace-nowrap"
          >
            {t("crm")}
          </Link>
        </div>
      </div>
    </header>
  );
}
