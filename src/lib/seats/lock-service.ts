import crypto from "node:crypto";
import { and, asc, eq, sql } from "drizzle-orm";
import { db, pool } from "@/db/client";
import {
  performances,
  performanceSeats,
  venueSeats,
  venues,
  type PerformancePricingTiers,
  type VenueSeatMapConfig,
} from "@/db/schema";
import { BRAND_CONFIG } from "@/config/brand";

export interface SeatInventoryNode {
  id: string; // performance_seats.id
  venueSeatId: string;
  section: string;
  rowLabel: string;
  seatNumber: number;
  x: number;
  y: number;
  priceTier: "A" | "B" | "C";
  status: "available" | "locked" | "sold" | "house_hold";
  holdReason: "press" | "vip" | "technical" | "group_hold" | null;
  lockExpiresAt: string | null;
  isLockedByMe: boolean;
  isWheelchair: boolean;
  isCompanion: boolean;
  isRestrictedView: boolean;
  hasHearingLoop: boolean;
}

export interface PerformanceInventoryResponse {
  performanceId: string;
  theatreId: string;
  startsAt: string;
  doorsOpenAt: string;
  status: "on_sale" | "sold_out" | "cancelled";
  seatingType: "reserved" | "general_admission";
  venueName: string;
  seatMapConfig: VenueSeatMapConfig;
  pricingTiers: PerformancePricingTiers;
  kaikukorttiRemaining: number;
  gaCapacity: number;
  gaRemaining: number;
  seats: SeatInventoryNode[];
}

export async function getPerformanceSeatInventory(
  performanceId: string,
  callerLockToken?: string | null
): Promise<PerformanceInventoryResponse | null> {
  // Reclaim expired locks first
  await db
    .update(performanceSeats)
    .set({ status: "available", lockToken: null, lockExpiresAt: null })
    .where(
      and(
        eq(performanceSeats.performanceId, performanceId),
        eq(performanceSeats.status, "locked"),
        sql`${performanceSeats.lockExpiresAt} < NOW()`
      )
    );

  const [perf] = await db
    .select()
    .from(performances)
    .where(eq(performances.id, performanceId));
  if (!perf) return null;

  const [venue] = await db
    .select()
    .from(venues)
    .where(eq(venues.id, perf.venueId));
  if (!venue) return null;

  const rows = await db
    .select({
      ps: performanceSeats,
      vs: venueSeats,
    })
    .from(performanceSeats)
    .innerJoin(venueSeats, eq(venueSeats.id, performanceSeats.venueSeatId))
    .where(eq(performanceSeats.performanceId, performanceId))
    .orderBy(asc(venueSeats.section), asc(venueSeats.y), asc(venueSeats.seatNumber));

  return {
    performanceId: perf.id,
    theatreId: perf.theatreId,
    startsAt: perf.startsAt.toISOString(),
    doorsOpenAt: perf.doorsOpenAt.toISOString(),
    status: perf.status,
    seatingType: venue.seatingType,
    venueName: venue.name,
    seatMapConfig: venue.seatMapJson,
    pricingTiers: perf.pricingTiersJson,
    kaikukorttiRemaining: Math.max(0, perf.kaikukorttiQuota - perf.kaikukorttiUsed),
    gaCapacity: perf.gaCapacity,
    gaRemaining: Math.max(0, perf.gaCapacity - perf.gaSoldCount - perf.gaLockedCount),
    seats: rows.map(({ ps, vs }) => ({
      id: ps.id,
      venueSeatId: vs.id,
      section: vs.section,
      rowLabel: vs.rowLabel,
      seatNumber: vs.seatNumber,
      x: vs.x,
      y: vs.y,
      priceTier: ps.priceTier,
      status: ps.status,
      holdReason: ps.holdReason,
      lockExpiresAt: ps.lockExpiresAt ? ps.lockExpiresAt.toISOString() : null,
      isLockedByMe: Boolean(
        callerLockToken && ps.status === "locked" && ps.lockToken === callerLockToken
      ),
      isWheelchair: vs.isWheelchair,
      isCompanion: vs.isCompanion,
      isRestrictedView: vs.isRestrictedView,
      hasHearingLoop: vs.hasHearingLoop,
    })),
  };
}

export type SeatLockResult =
  | {
      ok: true;
      lockToken: string;
      lockExpiresAt: string;
      lockedSeatIds: string[];
      gaQuantity: number;
    }
  | {
      ok: false;
      status: 404 | 409;
      error: string;
      conflictingSeatIds: string[];
    };

/**
 * Acquires atomic row-level locks (`FOR UPDATE SKIP LOCKED`) on the requested seats
 * inside a PostgreSQL transaction, guaranteeing zero double-booking under concurrency.
 */
export async function lockSeatsAtomically(opts: {
  performanceId: string;
  seatIds: string[];
  gaQuantity?: number;
  lockToken?: string | null;
}): Promise<SeatLockResult> {
  const lockToken = opts.lockToken || crypto.randomUUID();
  const uniqueSeatIds = Array.from(new Set(opts.seatIds)).sort();
  const gaQty = opts.gaQuantity ?? 0;

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const perfRes = await client.query<{
      id: string;
      status: string;
      seating_type: string;
      ga_capacity: number;
      ga_sold_count: number;
      ga_locked_count: number;
    }>(
      `SELECT p.id, p.status, v.seating_type, p.ga_capacity, p.ga_sold_count, p.ga_locked_count
       FROM performances p
       JOIN venues v ON v.id = p.venue_id
       WHERE p.id = $1
       FOR UPDATE OF p`,
      [opts.performanceId]
    );

    const perf = perfRes.rows[0];
    if (!perf) {
      await client.query("ROLLBACK");
      return {
        ok: false,
        status: 404,
        error: "Performance not found",
        conflictingSeatIds: [],
      };
    }

    if (perf.status === "cancelled") {
      await client.query("ROLLBACK");
      return {
        ok: false,
        status: 409,
        error: "Performance is cancelled",
        conflictingSeatIds: uniqueSeatIds,
      };
    }

    const expiresAt = new Date(
      Date.now() + BRAND_CONFIG.seatLockTtlMinutes * 60 * 1000
    );

    if (perf.seating_type === "general_admission") {
      const remaining = perf.ga_capacity - perf.ga_sold_count - perf.ga_locked_count;
      if (gaQty <= 0 || remaining < gaQty) {
        await client.query("ROLLBACK");
        return {
          ok: false,
          status: 409,
          error: "Not enough general admission places left",
          conflictingSeatIds: [],
        };
      }
      await client.query(
        `UPDATE performances SET ga_locked_count = ga_locked_count + $1 WHERE id = $2`,
        [gaQty, opts.performanceId]
      );
      await client.query("COMMIT");
      return {
        ok: true,
        lockToken,
        lockExpiresAt: expiresAt.toISOString(),
        lockedSeatIds: [],
        gaQuantity: gaQty,
      };
    }

    if (uniqueSeatIds.length === 0) {
      await client.query("ROLLBACK");
      return {
        ok: false,
        status: 409,
        error: "No seats specified",
        conflictingSeatIds: [],
      };
    }

    // Reclaim expired locks on this performance
    await client.query(
      `UPDATE performance_seats
       SET status = 'available', lock_token = NULL, lock_expires_at = NULL
       WHERE performance_id = $1 AND status = 'locked' AND lock_expires_at < NOW()`,
      [opts.performanceId]
    );

    // Release previous locks held by this lockToken not in the new set
    await client.query(
      `UPDATE performance_seats
       SET status = 'available', lock_token = NULL, lock_expires_at = NULL
       WHERE performance_id = $1 AND status = 'locked' AND lock_token = $2 AND NOT (id = ANY($3::uuid[]))`,
      [opts.performanceId, lockToken, uniqueSeatIds]
    );

    // Lock target rows in deterministic ID order using SKIP LOCKED
    const seatRowsRes = await client.query<{
      id: string;
      status: string;
      lock_token: string | null;
      lock_expires_at: Date | null;
    }>(
      `SELECT id, status, lock_token, lock_expires_at
       FROM performance_seats
       WHERE performance_id = $1 AND id = ANY($2::uuid[])
       ORDER BY id ASC
       FOR UPDATE SKIP LOCKED`,
      [opts.performanceId, uniqueSeatIds]
    );

    // If fewer rows returned than requested, another txn holds a lock on at least one seat
    if (seatRowsRes.rows.length !== uniqueSeatIds.length) {
      const lockedSet = new Set(seatRowsRes.rows.map((r) => r.id));
      const missing = uniqueSeatIds.filter((id) => !lockedSet.has(id));
      await client.query("ROLLBACK");
      return {
        ok: false,
        status: 409,
        error: "One or more seats are currently being reserved by another buyer",
        conflictingSeatIds: missing,
      };
    }

    const now = new Date();
    const conflicts: string[] = [];
    for (const row of seatRowsRes.rows) {
      const isAvailable = row.status === "available";
      const isOwnValidLock =
        row.status === "locked" &&
        row.lock_token === lockToken &&
        row.lock_expires_at !== null &&
        row.lock_expires_at > now;
      const isExpiredLock =
        row.status === "locked" &&
        (row.lock_expires_at === null || row.lock_expires_at <= now);

      if (!isAvailable && !isOwnValidLock && !isExpiredLock) {
        conflicts.push(row.id);
      }
    }

    if (conflicts.length > 0) {
      await client.query("ROLLBACK");
      return {
        ok: false,
        status: 409,
        error: "Selected seats are no longer available",
        conflictingSeatIds: conflicts,
      };
    }

    await client.query(
      `UPDATE performance_seats
       SET status = 'locked', lock_token = $1, lock_expires_at = $2
       WHERE performance_id = $3 AND id = ANY($4::uuid[])`,
      [lockToken, expiresAt, opts.performanceId, uniqueSeatIds]
    );

    await client.query("COMMIT");
    return {
      ok: true,
      lockToken,
      lockExpiresAt: expiresAt.toISOString(),
      lockedSeatIds: uniqueSeatIds,
      gaQuantity: 0,
    };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function releaseSeatLocks(opts: {
  performanceId: string;
  lockToken: string;
  gaQuantity?: number;
}): Promise<void> {
  if (opts.gaQuantity && opts.gaQuantity > 0) {
    await db
      .update(performances)
      .set({
        gaLockedCount: sql`GREATEST(0, ${performances.gaLockedCount} - ${opts.gaQuantity})`,
      })
      .where(eq(performances.id, opts.performanceId));
  }

  await db
    .update(performanceSeats)
    .set({ status: "available", lockToken: null, lockExpiresAt: null })
    .where(
      and(
        eq(performanceSeats.performanceId, opts.performanceId),
        eq(performanceSeats.status, "locked"),
        eq(performanceSeats.lockToken, opts.lockToken)
      )
    );
}
