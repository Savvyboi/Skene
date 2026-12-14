export interface AllocatableSeat {
  id: string;
  section: string;
  rowLabel: string;
  seatNumber: number;
  x: number;
  y: number;
  priceTier: "A" | "B" | "C";
  status: "available" | "locked" | "sold" | "house_hold";
  isWheelchair: boolean;
  isCompanion: boolean;
  isRestrictedView: boolean;
}

/**
 * Picks the best contiguous seats in a section/tier without leaving an isolated
 * single orphaned available seat whenever an alternative contiguous block avoids it.
 */
export function pickBestAvailableSeats(opts: {
  seats: AllocatableSeat[];
  quantity: number;
  preferredSection?: string | null;
  preferredTier?: "A" | "B" | "C" | null;
  allowRestrictedView?: boolean;
}): AllocatableSeat[] {
  const {
    seats,
    quantity,
    preferredSection,
    preferredTier,
    allowRestrictedView = false,
  } = opts;

  if (quantity <= 0) return [];

  const eligible = seats.filter((s) => {
    if (s.status !== "available") return false;
    if (s.isWheelchair || s.isCompanion) return false;
    if (!allowRestrictedView && s.isRestrictedView) return false;
    if (preferredSection && s.section !== preferredSection) return false;
    if (preferredTier && s.priceTier !== preferredTier) return false;
    return true;
  });

  if (eligible.length < quantity) return [];

  // Group all seats by section + row to detect orphan gaps accurately
  const rowAllMap = new Map<string, AllocatableSeat[]>();
  for (const s of seats) {
    const key = `${s.section}::${s.rowLabel}`;
    const list = rowAllMap.get(key) ?? [];
    list.push(s);
    rowAllMap.set(key, list);
  }

  const candidates: Array<{ seats: AllocatableSeat[]; score: number }> = [];

  for (const [rowKey, rowSeats] of rowAllMap.entries()) {
    const sorted = [...rowSeats].sort((a, b) => a.seatNumber - b.seatNumber);
    const eligibleIds = new Set(
      eligible
        .filter((e) => `${e.section}::${e.rowLabel}` === rowKey)
        .map((e) => e.id)
    );

    if (eligibleIds.size < quantity) continue;

    // Compute row center x
    const minX = Math.min(...sorted.map((s) => s.x));
    const maxX = Math.max(...sorted.map((s) => s.x));
    const centerX = (minX + maxX) / 2;

    for (let i = 0; i <= sorted.length - quantity; i++) {
      const slice = sorted.slice(i, i + quantity);
      const isContiguous = slice.every((seat, idx) => {
        if (!eligibleIds.has(seat.id)) return false;
        if (idx === 0) return true;
        return seat.seatNumber === slice[idx - 1].seatNumber + 1;
      });
      if (!isContiguous) continue;

      // Check if selecting this slice leaves a 1-seat orphan on either side
      const leftSeat = i > 0 ? sorted[i - 1] : null;
      const leftLeftSeat = i > 1 ? sorted[i - 2] : null;
      const rightSeat =
        i + quantity < sorted.length ? sorted[i + quantity] : null;
      const rightRightSeat =
        i + quantity + 1 < sorted.length ? sorted[i + quantity + 1] : null;

      let createsOrphan = false;
      if (
        leftSeat &&
        leftSeat.status === "available" &&
        !leftSeat.isWheelchair &&
        (!leftLeftSeat || leftLeftSeat.status !== "available")
      ) {
        createsOrphan = true;
      }
      if (
        rightSeat &&
        rightSeat.status === "available" &&
        !rightSeat.isWheelchair &&
        (!rightRightSeat || rightRightSeat.status !== "available")
      ) {
        createsOrphan = true;
      }

      const avgX = slice.reduce((acc, s) => acc + s.x, 0) / slice.length;
      const avgY = slice.reduce((acc, s) => acc + s.y, 0) / slice.length;
      const centerDist = Math.abs(avgX - centerX);
      const tierPenalty =
        slice[0].priceTier === "A" ? 0 : slice[0].priceTier === "B" ? 40 : 80;

      const score =
        (createsOrphan ? 10000 : 0) + tierPenalty + centerDist * 0.5 + avgY * 0.2;
      candidates.push({ seats: slice, score });
    }
  }

  if (candidates.length > 0) {
    candidates.sort((a, b) => a.score - b.score);
    return candidates[0].seats;
  }

  // Fallback: non-contiguous best seats if no contiguous block fits
  return [...eligible]
    .sort((a, b) => a.y - b.y || a.seatNumber - b.seatNumber)
    .slice(0, quantity);
}
