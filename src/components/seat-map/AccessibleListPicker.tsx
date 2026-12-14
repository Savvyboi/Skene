"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import type { SeatInventoryNode } from "@/lib/seats/lock-service";
import { pickBestAvailableSeats } from "@/lib/seat-allocation";
import type { PerformancePricingTiers } from "@/db/schema";
import type { SupportedLocale } from "@/config/brand";
import { formatEur } from "@/lib/vat";

interface AccessibleListPickerProps {
  locale: SupportedLocale;
  seats: SeatInventoryNode[];
  pricingTiers: PerformancePricingTiers;
  onApplySelection: (seatIds: string[]) => void;
}

export function AccessibleListPicker({
  locale,
  seats,
  pricingTiers,
  onApplySelection,
}: AccessibleListPickerProps) {
  const t = useTranslations("seatMap");
  const sections = useMemo(
    () => Array.from(new Set(seats.map((s) => s.section))),
    [seats]
  );

  const [section, setSection] = useState<string>("any");
  const [quantity, setQuantity] = useState<number>(2);
  const [allowRestricted, setAllowRestricted] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  function handleFind(e: React.FormEvent) {
    e.preventDefault();
    const chosen = pickBestAvailableSeats({
      seats: seats.map((s) => ({
        id: s.id,
        section: s.section,
        rowLabel: s.rowLabel,
        seatNumber: s.seatNumber,
        x: s.x,
        y: s.y,
        priceTier: s.priceTier,
        status: s.isLockedByMe ? "available" : s.status,
        isWheelchair: s.isWheelchair,
        isCompanion: s.isCompanion,
        isRestrictedView: s.isRestrictedView,
      })),
      quantity,
      preferredSection: section === "any" ? null : section,
      allowRestrictedView: allowRestricted,
    });

    if (chosen.length < quantity) {
      setStatusMsg(
        `Valitulla rajauksella löytyi vain ${chosen.length} vapaata paikkaa.`
      );
      return;
    }

    onApplySelection(chosen.map((c) => c.id));
    const desc = chosen
      .map(
        (c) =>
          `${c.section} rivi ${c.rowLabel} paikka ${c.seatNumber} (${formatEur(
            pricingTiers.tiers[c.priceTier],
            locale
          )})`
      )
      .join(", ");
    setStatusMsg(`Valittu: ${desc}`);
  }

  return (
    <form
      onSubmit={handleFind}
      className="border border-rule bg-ivory p-6 space-y-4"
    >
      <h3 className="font-serif text-xl text-ink">{t("bestAvailableTitle")}</h3>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="flex flex-col gap-1">
          <label
            htmlFor="list-section"
            className="text-xs font-semibold uppercase tracking-wider text-graphite"
          >
            {t("section")}
          </label>
          <select
            id="list-section"
            value={section}
            onChange={(e) => setSection(e.target.value)}
            className="border border-rule bg-paper px-3 py-2.5 text-sm min-h-11"
          >
            <option value="any">{t("anySection")}</option>
            {sections.map((sec) => (
              <option key={sec} value={sec}>
                {sec}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label
            htmlFor="list-qty"
            className="text-xs font-semibold uppercase tracking-wider text-graphite"
          >
            {t("quantity")}
          </label>
          <select
            id="list-qty"
            value={quantity}
            onChange={(e) => setQuantity(Number(e.target.value))}
            className="border border-rule bg-paper px-3 py-2.5 text-sm min-h-11"
          >
            {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </div>
      </div>

      <label className="inline-flex items-center gap-2 text-sm text-ink cursor-pointer">
        <input
          type="checkbox"
          checked={allowRestricted}
          onChange={(e) => setAllowRestricted(e.target.checked)}
          className="accent-burgundy w-4 h-4"
        />
        Salli myös näkörajoitteiset paikat
      </label>

      <div className="flex flex-wrap items-center gap-4">
        <button
          type="submit"
          className="bg-ink hover:bg-burgundy text-ivory px-5 py-2.5 text-sm font-medium cursor-pointer"
        >
          {t("findSeats")}
        </button>
        {statusMsg && (
          <p role="status" className="text-sm text-seat-available font-medium">
            {statusMsg}
          </p>
        )}
      </div>
    </form>
  );
}
