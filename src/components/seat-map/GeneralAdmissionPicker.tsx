"use client";

import { useTranslations } from "next-intl";
import { formatEur } from "@/lib/vat";
import type { SupportedLocale } from "@/config/brand";

interface GeneralAdmissionPickerProps {
  locale: SupportedLocale;
  capacity: number;
  remaining: number;
  basePriceCents: number;
  quantity: number;
  onChangeQuantity: (q: number) => void;
}

export function GeneralAdmissionPicker({
  locale,
  capacity,
  remaining,
  basePriceCents,
  quantity,
  onChangeQuantity,
}: GeneralAdmissionPickerProps) {
  const t = useTranslations("seatMap");
  const maxAllowed = Math.min(10, remaining);

  return (
    <div className="border border-rule bg-ivory p-6 space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-rule pb-3">
        <h3 className="font-serif text-2xl text-ink">{t("gaTitle")}</h3>
        <span className="font-mono text-xs text-graphite tabular-nums">
          {t("gaAvailable", { count: remaining, capacity })}
        </span>
      </div>

      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-ink">{t("tiers.standard")}</p>
          <p className="font-mono text-sm text-graphite tabular-nums">
            {formatEur(basePriceCents, locale)} / lippu
          </p>
        </div>

        <div className="flex items-center border border-rule bg-paper">
          <button
            type="button"
            onClick={() => onChangeQuantity(Math.max(1, quantity - 1))}
            aria-label="Vähennä lippuja"
            className="w-11 h-11 font-mono text-lg hover:bg-linen cursor-pointer"
          >
            −
          </button>
          <span
            aria-live="polite"
            className="w-12 text-center font-mono text-base tabular-nums font-medium"
          >
            {quantity}
          </span>
          <button
            type="button"
            onClick={() => onChangeQuantity(Math.min(maxAllowed, quantity + 1))}
            aria-label="Lisää lippuja"
            className="w-11 h-11 font-mono text-lg hover:bg-linen cursor-pointer"
          >
            +
          </button>
        </div>
      </div>
    </div>
  );
}
