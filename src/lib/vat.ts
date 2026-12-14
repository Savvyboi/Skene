import type { SupportedLocale } from "@/config/brand";

export interface VatLineInput {
  quantity: number;
  unitPriceCents: number; // Gross price including VAT
  vatRateBps: number; // e.g., 1350 = 13.5%, 2550 = 25.5%, 0 = 0%
}

export interface VatLineBreakdown {
  grossCents: number;
  netCents: number;
  vatCents: number;
  vatRateBps: number;
}

export interface VatSummaryBucket {
  vatRateBps: number;
  vatPercentLabel: string;
  grossCents: number;
  netCents: number;
  vatCents: number;
}

/**
 * Pure integer-cent Finnish VAT calculation (gross-to-net extraction).
 * Uses half-up rounding on total line gross to avoid per-unit drift.
 */
export function calculateLineVat(input: VatLineInput): VatLineBreakdown {
  if (!Number.isInteger(input.quantity) || input.quantity < 0) {
    throw new Error("Quantity must be a non-negative integer");
  }
  if (!Number.isInteger(input.unitPriceCents) || input.unitPriceCents < 0) {
    throw new Error("unitPriceCents must be a non-negative integer");
  }
  if (!Number.isInteger(input.vatRateBps) || input.vatRateBps < 0) {
    throw new Error("vatRateBps must be a non-negative integer");
  }

  const grossCents = input.quantity * input.unitPriceCents;
  if (input.vatRateBps === 0 || grossCents === 0) {
    return {
      grossCents,
      netCents: grossCents,
      vatCents: 0,
      vatRateBps: input.vatRateBps,
    };
  }

  // net = round(gross * 10000 / (10000 + vatRateBps))
  const denominator = 10000 + input.vatRateBps;
  const netCents = Math.round((grossCents * 10000) / denominator);
  const vatCents = grossCents - netCents;

  return {
    grossCents,
    netCents,
    vatCents,
    vatRateBps: input.vatRateBps,
  };
}

export function formatVatPercent(vatRateBps: number): string {
  const pct = vatRateBps / 100;
  return Number.isInteger(pct) ? `${pct} %` : `${pct.toFixed(1).replace(".", ",")} %`;
}

export function aggregateVatBreakdown(lines: VatLineInput[]): VatSummaryBucket[] {
  const map = new Map<number, { grossCents: number; netCents: number; vatCents: number }>();

  for (const line of lines) {
    const calc = calculateLineVat(line);
    const existing = map.get(calc.vatRateBps) ?? {
      grossCents: 0,
      netCents: 0,
      vatCents: 0,
    };
    existing.grossCents += calc.grossCents;
    existing.netCents += calc.netCents;
    existing.vatCents += calc.vatCents;
    map.set(calc.vatRateBps, existing);
  }

  return Array.from(map.entries())
    .sort((a, b) => b[0] - a[0])
    .map(([vatRateBps, totals]) => ({
      vatRateBps,
      vatPercentLabel: formatVatPercent(vatRateBps),
      grossCents: totals.grossCents,
      netCents: totals.netCents,
      vatCents: totals.vatCents,
    }));
}

export function formatEur(
  cents: number,
  locale: SupportedLocale = "fi"
): string {
  const euros = cents / 100;
  const intlLocale =
    locale === "sv" ? "sv-FI" : locale === "en" ? "en-GB" : "fi-FI";
  return new Intl.NumberFormat(intlLocale, {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(euros);
}
