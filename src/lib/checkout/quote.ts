import { z } from "zod";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db/client";
import {
  performances,
  performanceSeats,
  venueSeats,
  venues,
  theatres,
  cateringItems,
  vouchers,
  patronSeasonPasses,
  type TicketType,
} from "@/db/schema";
import { BRAND_CONFIG } from "@/config/brand";
import { aggregateVatBreakdown } from "@/lib/vat";
import { computeTierPriceCents } from "@/lib/pricing";
import { calculateEpassiSplit } from "@/lib/payments/epassi/rules";

export const quoteSchema = z.object({
  performanceId: z.uuid(),
  seats: z
    .array(
      z.object({
        performanceSeatId: z.uuid(),
        ticketType: z.enum([
          "standard",
          "senior",
          "student",
          "child",
          "professional",
          "companion",
          "kaikukortti",
        ]),
      })
    )
    .default([]),
  gaQuantity: z.number().int().min(0).max(12).default(0),
  gaTicketType: z
    .enum([
      "standard",
      "senior",
      "student",
      "child",
      "professional",
      "kaikukortti",
    ])
    .default("standard"),
  catering: z
    .array(
      z.object({
        cateringItemId: z.uuid(),
        quantity: z.number().int().min(1).max(10),
      })
    )
    .default([]),
  voucherCode: z.string().max(64).optional(),
  locale: z.enum(["fi", "sv", "en"]).default("fi"),
});

export async function computeServerQuote(input: z.infer<typeof quoteSchema>) {
  const [perf] = await db
    .select()
    .from(performances)
    .where(eq(performances.id, input.performanceId));
  if (!perf) throw new Error("PERFORMANCE_NOT_FOUND");

  const [theatre] = await db
    .select()
    .from(theatres)
    .where(eq(theatres.id, perf.theatreId));
  const [venue] = await db
    .select()
    .from(venues)
    .where(eq(venues.id, perf.venueId));
  if (!theatre || !venue) throw new Error("THEATRE_OR_VENUE_NOT_FOUND");

  const ticketLines: Array<{
    id: string;
    performanceSeatId: string | null;
    description: string;
    ticketType: TicketType;
    quantity: number;
    unitPriceCents: number;
    vatRateBps: number;
  }> = [];

  if (venue.seatingType === "general_admission") {
    const unit = computeTierPriceCents(
      perf.pricingTiersJson.tiers.A,
      input.gaTicketType,
      perf.pricingTiersJson.concessions
    );
    if (input.gaQuantity > 0) {
      ticketLines.push({
        id: "ga-line",
        performanceSeatId: null,
        description: `${venue.name} — Numeroimaton paikka (${input.gaTicketType})`,
        ticketType: input.gaTicketType,
        quantity: input.gaQuantity,
        unitPriceCents: unit,
        vatRateBps: unit === 0 ? 0 : BRAND_CONFIG.vatRatesBps.cultureAndFood,
      });
    }
  } else if (input.seats.length > 0) {
    const seatIds = input.seats.map((s) => s.performanceSeatId);
    const dbSeats = await db
      .select({ ps: performanceSeats, vs: venueSeats })
      .from(performanceSeats)
      .innerJoin(venueSeats, eq(venueSeats.id, performanceSeats.venueSeatId))
      .where(
        and(
          eq(performanceSeats.performanceId, perf.id),
          inArray(performanceSeats.id, seatIds)
        )
      );
    const seatMap = new Map(dbSeats.map((r) => [r.ps.id, r]));

    for (const reqSeat of input.seats) {
      const found = seatMap.get(reqSeat.performanceSeatId);
      if (!found) throw new Error("SEAT_NOT_FOUND");

      const effectiveType: TicketType =
        reqSeat.ticketType === "companion" && !found.vs.isCompanion
          ? "standard"
          : reqSeat.ticketType;

      const base = perf.pricingTiersJson.tiers[found.ps.priceTier];
      const unitPrice = computeTierPriceCents(
        base,
        effectiveType,
        perf.pricingTiersJson.concessions
      );

      ticketLines.push({
        id: found.ps.id,
        performanceSeatId: found.ps.id,
        description: `${found.vs.section} · Rivi ${found.vs.rowLabel} · Paikka ${found.vs.seatNumber} (${effectiveType})`,
        ticketType: effectiveType,
        quantity: 1,
        unitPriceCents: unitPrice,
        vatRateBps: unitPrice === 0 ? 0 : BRAND_CONFIG.vatRatesBps.cultureAndFood,
      });
    }
  }

  const cateringLines: Array<{
    cateringItemId: string;
    description: string;
    quantity: number;
    unitPriceCents: number;
    vatRateBps: number;
    isAlcohol: boolean;
    dietaryTags: string[];
  }> = [];

  if (input.catering.length > 0) {
    const cIds = input.catering.map((c) => c.cateringItemId);
    const dbItems = await db
      .select()
      .from(cateringItems)
      .where(
        and(
          eq(cateringItems.theatreId, theatre.id),
          inArray(cateringItems.id, cIds)
        )
      );
    const cMap = new Map(dbItems.map((i) => [i.id, i]));
    for (const cReq of input.catering) {
      const cItem = cMap.get(cReq.cateringItemId);
      if (!cItem) continue;
      cateringLines.push({
        cateringItemId: cItem.id,
        description: cItem.nameI18n[input.locale] || cItem.nameI18n.fi,
        quantity: cReq.quantity,
        unitPriceCents: cItem.priceCents,
        vatRateBps: cItem.vatRateBps,
        isAlcohol: cItem.isAlcohol,
        dietaryTags: cItem.dietaryTags,
      });
    }
  }

  const ticketsGross = ticketLines.reduce(
    (acc, l) => acc + l.unitPriceCents * l.quantity,
    0
  );
  const cateringGross = cateringLines.reduce(
    (acc, l) => acc + l.unitPriceCents * l.quantity,
    0
  );
  const subtotalCents = ticketsGross + cateringGross;
  const isEntirelyFreeOrder = subtotalCents === 0;
  const coopFeeCents = isEntirelyFreeOrder ? 0 : theatre.cooperativeFeeCents;

  let discountCents = 0;
  let ticketVatReductionCents = 0;
  let codeMessage: string | null = null;
  let appliedVoucher: { id: string; code: string; amountCents: number } | null = null;
  let appliedSeasonPass: { id: string; code: string; creditsUsed: number } | null = null;

  const trimmedCode = input.voucherCode?.trim().toUpperCase();
  if (trimmedCode) {
    const [sp] = await db
      .select()
      .from(patronSeasonPasses)
      .where(eq(patronSeasonPasses.code, trimmedCode));
    if (sp) {
      if (sp.theatreId !== theatre.id) {
        codeMessage = "Sarjalippu kuuluu toiselle teatterille.";
      } else if (sp.remainingCredits <= 0 || sp.expiresAt < new Date()) {
        codeMessage = "Sarjalipulla ei ole enää käyttökertoja tai se on vanhentunut.";
      } else {
        const paidUnits = ticketLines.filter((l) => l.unitPriceCents > 0);
        const creditsToUse = Math.min(
          sp.remainingCredits,
          paidUnits.reduce((acc, l) => acc + l.quantity, 0)
        );
        if (creditsToUse > 0) {
          let remainingToCover = creditsToUse;
          for (const l of paidUnits) {
            const take = Math.min(l.quantity, remainingToCover);
            discountCents += take * l.unitPriceCents;
            remainingToCover -= take;
          }
          ticketVatReductionCents = discountCents;
          appliedSeasonPass = { id: sp.id, code: sp.code, creditsUsed: creditsToUse };
          codeMessage = `Sarjalippu ${sp.code}: ${creditsToUse} lippu(a) katettu.`;
        }
      }
    } else {
      const [v] = await db
        .select()
        .from(vouchers)
        .where(and(eq(vouchers.code, trimmedCode), eq(vouchers.isActive, true)));
      if (!v || v.expiresAt < new Date()) {
        codeMessage = "Koodia ei löytynyt tai se on vanhentunut.";
      } else if (v.theatreId && v.theatreId !== theatre.id) {
        codeMessage = "Koodi ei ole voimassa tässä teatterissa.";
      } else if (v.type === "percent_promo") {
        discountCents = Math.round((ticketsGross * v.percentOff) / 100);
        ticketVatReductionCents = discountCents;
        codeMessage = `Alennuskoodi ${v.code} (-${v.percentOff} %) aktivoitu.`;
      } else if (v.type === "gift_card" || v.type === "fixed_promo") {
        const maxApplicable = subtotalCents + coopFeeCents;
        discountCents = Math.min(v.remainingBalanceCents, maxApplicable);
        if (v.type === "fixed_promo") {
          ticketVatReductionCents = Math.min(ticketsGross, discountCents);
        }
        appliedVoucher = { id: v.id, code: v.code, amountCents: discountCents };
        codeMessage = `Lahjakortti ${v.code} käytetty (-${(discountCents / 100).toFixed(2)} €).`;
      }
    }
  }

  const totalCents = Math.max(0, subtotalCents + coopFeeCents - discountCents);

  const taxableTicketsGross = Math.max(0, ticketsGross - ticketVatReductionCents);
  const vatInputs = [
    ...(taxableTicketsGross > 0
      ? [
          {
            quantity: 1,
            unitPriceCents: taxableTicketsGross,
            vatRateBps: BRAND_CONFIG.vatRatesBps.cultureAndFood,
          },
        ]
      : []),
    ...cateringLines.map((c) => ({
      quantity: c.quantity,
      unitPriceCents: c.unitPriceCents,
      vatRateBps: c.vatRateBps,
    })),
  ];
  if (coopFeeCents > 0) {
    vatInputs.push({
      quantity: 1,
      unitPriceCents: coopFeeCents,
      vatRateBps: BRAND_CONFIG.coopFeeVatBps,
    });
  }

  const vatBreakdown = aggregateVatBreakdown(vatInputs);

  const flatTicketsForEpassi = ticketLines.flatMap((l) =>
    Array.from({ length: l.quantity }, (_, idx) => ({
      id: `${l.id}-${idx}`,
      ticketType: l.ticketType,
      unitPriceCents: l.unitPriceCents,
    }))
  );
  const epassiSplit = calculateEpassiSplit({
    tickets: flatTicketsForEpassi,
    totalOrderCents: totalCents,
  });

  return {
    theatre,
    venue,
    performance: perf,
    ticketLines,
    cateringLines,
    subtotalCents,
    coopFeeCents,
    discountCents,
    totalCents,
    vatBreakdown,
    epassiSplit,
    codeMessage,
    appliedVoucher,
    appliedSeasonPass,
  };
}
