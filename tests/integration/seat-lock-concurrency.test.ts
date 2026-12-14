import "@/db/load-env";
import crypto from "node:crypto";
import { describe, it, expect, afterAll } from "vitest";
import { and, eq } from "drizzle-orm";
import { db, pool } from "@/db/client";
import {
  performances,
  performanceSeats,
  productions,
  tickets,
} from "@/db/schema";
import { lockSeatsAtomically, releaseSeatLocks } from "@/lib/seats/lock-service";

describe("Atomic Seat Locking & Double-Booking Prevention", () => {
  afterAll(async () => {
    await pool.end();
  });

  it("allows exactly 1 winner when 2 buyers race for the exact same seat", async () => {
    const [prod] = await db
      .select()
      .from(productions)
      .where(eq(productions.slug, "pohjan-tahti"));
    const [perf] = await db
      .select()
      .from(performances)
      .where(eq(performances.productionId, prod.id));

    const [availSeat] = await db
      .select()
      .from(performanceSeats)
      .where(
        and(
          eq(performanceSeats.performanceId, perf.id),
          eq(performanceSeats.status, "available")
        )
      )
      .limit(1);

    expect(availSeat).toBeDefined();

    const tokenA = crypto.randomUUID();
    const tokenB = crypto.randomUUID();

    const [resA, resB] = await Promise.all([
      lockSeatsAtomically({
        performanceId: perf.id,
        seatIds: [availSeat.id],
        lockToken: tokenA,
      }),
      lockSeatsAtomically({
        performanceId: perf.id,
        seatIds: [availSeat.id],
        lockToken: tokenB,
      }),
    ]);

    const successes = [resA, resB].filter((r) => r.ok);
    const conflicts = [resA, resB].filter((r) => !r.ok);

    expect(successes).toHaveLength(1);
    expect(conflicts).toHaveLength(1);
    if (!conflicts[0].ok) {
      expect(conflicts[0].status).toBe(409);
    }

    // Cleanup lock
    const winnerToken = successes[0].ok ? successes[0].lockToken : tokenA;
    await releaseSeatLocks({ performanceId: perf.id, lockToken: winnerToken });
  });

  it("enforces DB partial unique index against duplicate active tickets on the same seat", async () => {
    const [existingTicket] = await db
      .select()
      .from(tickets)
      .where(eq(tickets.status, "valid"))
      .limit(1);

    expect(existingTicket).toBeDefined();

    await expect(
      db.insert(tickets).values({
        orderId: existingTicket.orderId,
        orderItemId: existingTicket.orderItemId,
        theatreId: existingTicket.theatreId,
        performanceId: existingTicket.performanceId,
        performanceSeatId: existingTicket.performanceSeatId,
        ticketType: "standard",
        attendeeName: "Duplicate Test",
        qrVersion: 1,
        qrNonce: "dup123",
        status: "valid",
      })
    ).rejects.toThrow();
  });
});
