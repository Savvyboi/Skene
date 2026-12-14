"use client";

import { useTranslations } from "next-intl";
import { formatEur, formatVatPercent } from "@/lib/vat";
import type { SupportedLocale } from "@/config/brand";
import type { LocalizedText } from "@/db/schema";

export interface CateringCatalogItem {
  id: string;
  nameI18n: LocalizedText;
  descriptionI18n: LocalizedText;
  priceCents: number;
  vatRateBps: number;
  isAlcohol: boolean;
  dietaryTags: string[];
}

interface IntermissionCateringStepProps {
  locale: SupportedLocale;
  items: CateringCatalogItem[];
  quantities: Record<string, number>;
  onChangeQuantity: (id: string, qty: number) => void;
}

export function IntermissionCateringStep({
  locale,
  items,
  quantities,
  onChangeQuantity,
}: IntermissionCateringStepProps) {
  const t = useTranslations("seatMap");

  if (items.length === 0) return null;

  return (
    <section
      aria-labelledby="catering-step-heading"
      className="border border-rule bg-ivory p-6 space-y-4"
    >
      <div className="border-b border-rule pb-3">
        <h3 id="catering-step-heading" className="font-serif text-2xl text-ink">
          {t("cateringTitle")}
        </h3>
        <p className="text-sm text-graphite mt-1">{t("cateringLead")}</p>
      </div>

      <ul className="divide-y divide-rule">
        {items.map((item) => {
          const qty = quantities[item.id] ?? 0;
          const name = item.nameI18n[locale] || item.nameI18n.fi;
          const desc = item.descriptionI18n[locale] || item.descriptionI18n.fi;

          return (
            <li
              key={item.id}
              className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-sm text-ink">{name}</span>
                  {item.dietaryTags.map((tag) => (
                    <span
                      key={tag}
                      className="text-[10px] font-mono uppercase px-1.5 py-0.5 border border-rule bg-paper text-graphite"
                    >
                      {tag}
                    </span>
                  ))}
                  <span className="text-[11px] font-mono text-graphite">
                    ALV {formatVatPercent(item.vatRateBps)}
                  </span>
                </div>
                <p className="text-xs text-graphite">{desc}</p>
              </div>

              <div className="flex items-center gap-4 self-end sm:self-center">
                <span className="font-mono text-sm tabular-nums text-ink">
                  {formatEur(item.priceCents, locale)}
                </span>
                <div className="flex items-center border border-rule bg-paper">
                  <button
                    type="button"
                    onClick={() => onChangeQuantity(item.id, Math.max(0, qty - 1))}
                    aria-label={`Vähennä ${name}`}
                    className="w-9 h-9 font-mono hover:bg-linen cursor-pointer"
                  >
                    −
                  </button>
                  <span className="w-8 text-center font-mono text-sm tabular-nums">
                    {qty}
                  </span>
                  <button
                    type="button"
                    onClick={() => onChangeQuantity(item.id, Math.min(10, qty + 1))}
                    aria-label={`Lisää ${name}`}
                    className="w-9 h-9 font-mono hover:bg-linen cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
