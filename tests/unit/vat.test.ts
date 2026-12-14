import { describe, it, expect } from "vitest";
import {
  calculateLineVat,
  aggregateVatBreakdown,
  formatEur,
} from "@/lib/vat";

describe("Finnish 2026 VAT Engine", () => {
  it("calculates 13.5% reduced VAT accurately in integer cents", () => {
    // 28.00 € gross at 13.5% -> net = round(2800 * 10000 / 11350) = 2467, vat = 333
    const res = calculateLineVat({
      quantity: 1,
      unitPriceCents: 2800,
      vatRateBps: 1350,
    });
    expect(res.grossCents).toBe(2800);
    expect(res.netCents).toBe(2467);
    expect(res.vatCents).toBe(333);
    expect(res.netCents + res.vatCents).toBe(res.grossCents);
  });

  it("calculates 25.5% standard VAT accurately for fees and alcohol", () => {
    // 1.50 € cooperative fee at 25.5% -> net = round(150 * 10000 / 12550) = 120, vat = 30
    const res = calculateLineVat({
      quantity: 1,
      unitPriceCents: 150,
      vatRateBps: 2550,
    });
    expect(res.grossCents).toBe(150);
    expect(res.netCents).toBe(120);
    expect(res.vatCents).toBe(30);
    expect(res.netCents + res.vatCents).toBe(150);
  });

  it("handles 0% VAT (Kaikukortti / companion) without drift", () => {
    const res = calculateLineVat({
      quantity: 2,
      unitPriceCents: 0,
      vatRateBps: 0,
    });
    expect(res).toEqual({
      grossCents: 0,
      netCents: 0,
      vatCents: 0,
      vatRateBps: 0,
    });
  });

  it("aggregates mixed VAT rates cleanly", () => {
    const buckets = aggregateVatBreakdown([
      { quantity: 2, unitPriceCents: 2800, vatRateBps: 1350 },
      { quantity: 1, unitPriceCents: 750, vatRateBps: 1350 },
      { quantity: 1, unitPriceCents: 1100, vatRateBps: 2550 },
      { quantity: 1, unitPriceCents: 150, vatRateBps: 2550 },
    ]);
    expect(buckets).toHaveLength(2);
    expect(buckets[0].vatRateBps).toBe(2550);
    expect(buckets[0].grossCents).toBe(1250);
    expect(buckets[1].vatRateBps).toBe(1350);
    expect(buckets[1].grossCents).toBe(6350);
  });

  it("formats euro currency in Finnish style", () => {
    expect(formatEur(2850, "fi")).toMatch(/28,50\s*€/);
  });
});
