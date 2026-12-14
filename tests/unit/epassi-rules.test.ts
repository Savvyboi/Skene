import { describe, it, expect } from "vitest";
import { calculateEpassiSplit } from "@/lib/payments/epassi/rules";

describe("Epassi Kulttuurietu Vero Split Rules", () => {
  it("allows only 1 personal ticket from multi-ticket + catering cart", () => {
    // 2 x 28€ tickets + 15€ coffee & pastry + 1.50€ coop fee = 72.50€
    const res = calculateEpassiSplit({
      tickets: [
        { id: "t1", ticketType: "standard", unitPriceCents: 2800 },
        { id: "t2", ticketType: "standard", unitPriceCents: 2800 },
      ],
      totalOrderCents: 7250,
    });

    expect(res.eligibleAmountCents).toBe(2800);
    expect(res.remainingPaytrailCents).toBe(4450);
    expect(res.requiresSplitPayment).toBe(true);
    expect(res.eligibleTicketId).toBe("t1");
    expect(res.reasonCode).toBe("SPLIT_PERSONAL_BENEFIT");
  });

  it("excludes Kaikukortti and companion 0€ tickets", () => {
    const res = calculateEpassiSplit({
      tickets: [
        { id: "t1", ticketType: "kaikukortti", unitPriceCents: 0 },
        { id: "t2", ticketType: "companion", unitPriceCents: 0 },
      ],
      totalOrderCents: 750, // only catering left
    });
    expect(res.eligibleAmountCents).toBe(0);
    expect(res.remainingPaytrailCents).toBe(750);
    expect(res.reasonCode).toBe("NO_ELIGIBLE_TICKET");
  });

  it("handles exact single-ticket coverage without split when total equals ticket", () => {
    const res = calculateEpassiSplit({
      tickets: [{ id: "t1", ticketType: "standard", unitPriceCents: 3200 }],
      totalOrderCents: 3200,
    });
    expect(res.eligibleAmountCents).toBe(3200);
    expect(res.remainingPaytrailCents).toBe(0);
    expect(res.requiresSplitPayment).toBe(false);
    expect(res.reasonCode).toBe("FULL_COVERED");
  });
});
