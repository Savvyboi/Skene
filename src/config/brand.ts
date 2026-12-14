export const BRAND_CONFIG = {
  name: "Skene",
  orderPrefix: "SKN",
  cooperativeLegalName: "Kulttuuriosuuskunta Skene",
  cooperativeBusinessId: "3481920-7",
  coopFeeCents: 150, // 1,50 € transparent cooperative fee per order
  coopFeeVatBps: 2550, // 25.5% standard Finnish VAT
  commercialComparisonFeeCents: 450, // Typical commercial agency fee benchmark
  seatLockTtlMinutes: 10,
  locales: ["fi", "sv", "en"] as const,
  defaultLocale: "fi" as const,
  consentPolicyVersion: "2026-09-v1",
  vatRatesBps: {
    cultureAndFood: 1350, // 13.5% (2026 Finnish reduced rate)
    standardAndAlcohol: 2550, // 25.5%
    exempt: 0,
  },
} as const;

export type SupportedLocale = (typeof BRAND_CONFIG.locales)[number];
