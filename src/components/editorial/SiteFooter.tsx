"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { FeeTransparencyDialog } from "./FeeTransparencyDialog";
import type { SupportedLocale } from "@/config/brand";

export function SiteFooter({ locale }: { locale: string }) {
  const tNav = useTranslations("nav");
  const tBrand = useTranslations("brand");
  const tHome = useTranslations("home");
  const pathname = usePathname() ?? `/${locale}`;

  if (pathname.includes("/embed/")) return null;

  return (
    <footer className="border-t border-rule bg-linen mt-16 no-print">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-sm">
        <div className="space-y-1">
          <div className="flex items-center gap-3">
            <span className="font-serif text-lg font-medium text-ink">
              Skene
            </span>
            <span className="text-xs uppercase tracking-widest text-graphite">
              AGPL-3.0
            </span>
          </div>
          <p className="text-xs text-graphite max-w-xl">
            {tBrand("coopOwnerNote")}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-5 text-xs text-graphite">
          <FeeTransparencyDialog
            locale={locale as SupportedLocale}
            triggerLabel={tHome("transparencyLink")}
          />
          <Link
            href={`/${locale}/saavutettavuus`}
            className="hover:text-ink underline underline-offset-4 decoration-rule"
          >
            {tNav("accessibility")}
          </Link>
          <Link
            href={`/${locale}/demo-inbox`}
            className="hover:text-ink underline underline-offset-4 decoration-rule"
          >
            {tNav("demoInbox")}
          </Link>
          <Link
            href={`/${locale}/crm`}
            className="hover:text-ink underline underline-offset-4 decoration-rule"
          >
            {tNav("crm")}
          </Link>
        </div>
      </div>
    </footer>
  );
}
