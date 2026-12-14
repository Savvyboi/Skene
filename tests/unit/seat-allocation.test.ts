import { describe, it, expect } from "vitest";
import {
  pickBestAvailableSeats,
  type AllocatableSeat,
} from "@/lib/seat-allocation";

function makeRow(statuses: Array<AllocatableSeat["status"]>): AllocatableSeat[] {
  return statuses.map((status, idx) => ({
    id: `s-${idx + 1}`,
    section: "Permanto",
    rowLabel: "1",
    seatNumber: idx + 1,
    x: 100 + idx * 30,
    y: 100,
    priceTier: "A",
    status,
    isWheelchair: false,
    isCompanion: false,
    isRestrictedView: false,
  }));
}

describe("Best-Available Seat Allocation (Anti-Orphan)", () => {
  it("picks contiguous block that avoids leaving a 1-seat orphan", () => {
    // Seats 1..4 available. Picking 2..3 would leave 1 and 4 orphaned; picking 1..2 or 3..4 avoids 2 orphans, wait:
    // Actually for 1..4 all available, picking 1..2 leaves 3..4 (2 seats, no orphan!). Picking 2..3 leaves 1 and 4 (2 orphans).
    const row = makeRow(["available", "available", "available", "available"]);
    const picked = pickBestAvailableSeats({ seats: row, quantity: 2 });
    expect(picked).toHaveLength(2);
    const nums = picked.map((s) => s.seatNumber);
    expect(nums[1] - nums[0]).toBe(1);
    expect(nums).not.toEqual([2, 3]);
  });
});
