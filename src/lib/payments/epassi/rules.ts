export interface EpassiCartTicketLine {
  id: string;
  ticketType:
    | "standard"
    | "senior"
    | "student"
    | "child"
    | "professional"
    | "companion"
    | "kaikukortti"
    | "comp";
  unitPriceCents: number;
  discountCents?: number;
}

export interface EpassiEligibilityResult {
  eligibleAmountCents: number;
  remainingPaytrailCents: number;
  eligibleTicketId: string | null;
  requiresSplitPayment: boolean;
  reasonCode:
    | "FULL_COVERED"
    | "SPLIT_PERSONAL_BENEFIT"
    | "NO_ELIGIBLE_TICKET"
    | "ZERO_TOTAL";
}

/**
 * Finnish Tax Administration (Vero) Cultural Benefit Rules:
 * - Kulttuurietu is strictly personal (max 1 admission ticket for the benefit holder per order).
 * - Ineligible items: companion tickets, Kaikukortti 0€ tickets, intermission catering (coffee/pastries/alcohol),
 *   cooperative service fees, and additional tickets bought for friends/family.
 */
export function calculateEpassiSplit(opts: {
  tickets: EpassiCartTicketLine[];
  totalOrderCents: number;
  personalBenefitQuotaCount?: number; // Default 1 per Finnish Vero personal rule
}): EpassiEligibilityResult {
  const maxPersonalTickets = opts.personalBenefitQuotaCount ?? 1;

  if (opts.totalOrderCents <= 0) {
    return {
      eligibleAmountCents: 0,
      remainingPaytrailCents: 0,
      eligibleTicketId: null,
      requiresSplitPayment: false,
      reasonCode: "ZERO_TOTAL",
    };
  }

  // Pick the highest-value paid personal admission ticket (excluding 0€ companion/kaikukortti/comp)
  const paidAdmissionTickets = opts.tickets
    .filter(
      (t) =>
        t.ticketType !== "companion" &&
        t.ticketType !== "kaikukortti" &&
        t.ticketType !== "comp" &&
        t.unitPriceCents - (t.discountCents ?? 0) > 0
    )
    .sort(
      (a, b) =>
        b.unitPriceCents -
        (b.discountCents ?? 0) -
        (a.unitPriceCents - (a.discountCents ?? 0))
    );

  if (paidAdmissionTickets.length === 0 || maxPersonalTickets <= 0) {
    return {
      eligibleAmountCents: 0,
      remainingPaytrailCents: opts.totalOrderCents,
      eligibleTicketId: null,
      requiresSplitPayment: opts.totalOrderCents > 0,
      reasonCode: "NO_ELIGIBLE_TICKET",
    };
  }

  const chosen = paidAdmissionTickets[0];
  const chosenNetPrice = Math.max(
    0,
    chosen.unitPriceCents - (chosen.discountCents ?? 0)
  );
  const eligibleAmountCents = Math.min(chosenNetPrice, opts.totalOrderCents);
  const remainingPaytrailCents = Math.max(
    0,
    opts.totalOrderCents - eligibleAmountCents
  );

  return {
    eligibleAmountCents,
    remainingPaytrailCents,
    eligibleTicketId: chosen.id,
    requiresSplitPayment: remainingPaytrailCents > 0,
    reasonCode:
      remainingPaytrailCents === 0 ? "FULL_COVERED" : "SPLIT_PERSONAL_BENEFIT",
  };
}
