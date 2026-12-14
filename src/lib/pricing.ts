import type { TicketType } from "@/db/schema";

export function computeTierPriceCents(
  baseTierCents: number,
  ticketType: TicketType,
  concessions: {
    seniorDiscountPercent: number;
    studentDiscountPercent: number;
    childPriceCents: number;
    professionalDiscountPercent: number;
  }
): number {
  switch (ticketType) {
    case "companion":
    case "kaikukortti":
    case "comp":
      return 0;
    case "child":
      return Math.min(baseTierCents, concessions.childPriceCents);
    case "senior":
      return Math.round(
        (baseTierCents * (100 - concessions.seniorDiscountPercent)) / 100
      );
    case "student":
      return Math.round(
        (baseTierCents * (100 - concessions.studentDiscountPercent)) / 100
      );
    case "professional":
      return Math.round(
        (baseTierCents * (100 - concessions.professionalDiscountPercent)) / 100
      );
    default:
      return baseTierCents;
  }
}
