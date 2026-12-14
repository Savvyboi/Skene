"use client";

import { useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { BRAND_CONFIG } from "@/config/brand";
import { formatEur } from "@/lib/vat";
import type { SupportedLocale } from "@/config/brand";

interface FeeTransparencyDialogProps {
  locale: SupportedLocale;
  triggerLabel: string;
}

export function FeeTransparencyDialog({
  locale,
  triggerLabel,
}: FeeTransparencyDialogProps) {
  const t = useTranslations("feeDialog");
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    // Fallback light-dismiss for browsers without <dialog closedby="any">
    if (!("closedBy" in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const isOutside = (e: PointerEvent) => {
        const r = dialog.getBoundingClientRect();
        return (
          e.clientX < r.left ||
          e.clientX > r.right ||
          e.clientY < r.top ||
          e.clientY > r.bottom
        );
      };
      const onDown = (e: PointerEvent) => {
        pressedOutside = isOutside(e);
      };
      const onUp = (e: PointerEvent) => {
        if (pressedOutside && isOutside(e)) {
          dialog.close();
        }
      };
      dialog.addEventListener("pointerdown", onDown);
      dialog.addEventListener("pointerup", onUp);
      return () => {
        dialog.removeEventListener("pointerdown", onDown);
        dialog.removeEventListener("pointerup", onUp);
      };
    }
  }, []);

  return (
    <>
      <button
        type="button"
        onClick={() => dialogRef.current?.showModal()}
        className="underline decoration-rule underline-offset-4 hover:text-burgundy transition-colors cursor-pointer text-sm font-medium"
      >
        {triggerLabel}
      </button>

      <dialog
        ref={dialogRef}
        aria-labelledby="fee-dialog-title"
        {...({ closedby: "any" } as Record<string, string>)}
      >
        <div className="p-6 sm:p-8 space-y-5">
          <div className="flex items-start justify-between gap-4 border-b border-rule pb-4">
            <h1
              id="fee-dialog-title"
              className="font-serif text-2xl font-medium text-ink"
            >
              {t("title")}
            </h1>
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className="border border-rule px-3 py-1 text-xs uppercase tracking-wider hover:bg-linen cursor-pointer"
            >
              {t("close")}
            </button>
          </div>

          <p className="text-sm leading-relaxed text-graphite">{t("lead")}</p>

          <div className="border border-rule divide-y divide-rule bg-paper">
            <div className="flex items-center justify-between px-4 py-3 text-sm">
              <span className="font-medium text-ink">{t("coopRow")}</span>
              <span className="font-mono tabular-nums font-semibold text-seat-available">
                {formatEur(BRAND_CONFIG.coopFeeCents, locale)}
              </span>
            </div>
            <div className="flex items-center justify-between px-4 py-3 text-sm">
              <span className="text-graphite">{t("commercialRow")}</span>
              <span className="font-mono tabular-nums text-graphite line-through">
                {formatEur(BRAND_CONFIG.commercialComparisonFeeCents, locale)}
              </span>
            </div>
          </div>

          <p className="text-xs leading-relaxed text-graphite">
            {t("directSettlement")}
          </p>

          <div className="flex justify-end pt-2">
            <button
              type="button"
              autoFocus
              onClick={() => dialogRef.current?.close()}
              className="bg-ink text-ivory px-5 py-2.5 text-sm font-medium hover:bg-burgundy transition-colors cursor-pointer"
            >
              {t("close")}
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
