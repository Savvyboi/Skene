import "@/db/load-env";
import { describe, it, expect, afterAll } from "vitest";
import { eq } from "drizzle-orm";
import { db, pool } from "@/db/client";
import { tickets } from "@/db/schema";
import { createSignedTicketQr } from "@/lib/tickets/signer";
import { verifyAndCheckInTicket } from "@/lib/tickets/checkin";

describe("Atomic Door Check-In Verification", () => {
  afterAll(async () => {
    await pool.end();
  });

  it("accepts first scan and rejects duplicate scan of the same valid QR", async () => {
    const [validTicket] = await db
      .select()
      .from(tickets)
      .where(eq(tickets.status, "valid"))
      .limit(1);

    expect(validTicket).toBeDefined();

    const qr = createSignedTicketQr({
      tid: validTicket.id,
      pid: validTicket.performanceId,
      v: validTicket.qrVersion,
      nonce: validTicket.qrNonce,
    });

    const first = await verifyAndCheckInTicket({
      theatreId: validTicket.theatreId,
      performanceId: validTicket.performanceId,
      qrOrTicketInput: qr,
      staffUserId: "demo-user-door",
      staffRole: "door_scanner",
    });
    expect(first.status).toBe("CHECKED_IN");

    const second = await verifyAndCheckInTicket({
      theatreId: validTicket.theatreId,
      performanceId: validTicket.performanceId,
      qrOrTicketInput: qr,
      staffUserId: "demo-user-door",
      staffRole: "door_scanner",
    });
    expect(second.status).toBe("ALREADY_CHECKED_IN");

    // Restore ticket to valid so demo remains clean
    await db
      .update(tickets)
      .set({ status: "valid", checkedInAt: null, checkedInBy: null })
      .where(eq(tickets.id, validTicket.id));
  });
});
