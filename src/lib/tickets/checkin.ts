import { and, eq, sql } from "drizzle-orm";
import { withTenantDb } from "@/db/client";
import { tickets, performances, productions } from "@/db/schema";
import { verifySignedTicketQr } from "./signer";
import { recordAuditLog } from "@/lib/audit";

export type CheckInOutcome =
  | {
      status: "CHECKED_IN";
      ticketId: string;
      attendeeName: string;
      ticketType: string;
      kaikukorttiMasked: string | null;
      requiresIdCheck: boolean;
      checkedInAt: string;
    }
  | {
      status:
        | "ALREADY_CHECKED_IN"
        | "WRONG_PERFORMANCE"
        | "QR_ROTATED_OLD_SCREENSHOT"
        | "INVALID_SIGNATURE"
        | "NOT_FOUND"
        | "CANCELLED";
      message: string;
      checkedInAt?: string;
    };

export async function verifyAndCheckInTicket(opts: {
  theatreId: string;
  performanceId: string;
  qrOrTicketInput: string;
  staffUserId: string;
  staffRole: string;
}): Promise<CheckInOutcome> {
  const input = opts.qrOrTicketInput.trim();
  let targetTicketId: string | null = null;
  let expectedVersion: number | null = null;
  let expectedNonce: string | null = null;

  if (input.startsWith("SKN1.")) {
    const verified = verifySignedTicketQr(input);
    if (!verified.valid) {
      return {
        status: "INVALID_SIGNATURE",
        message: "QR-koodin kryptografinen allekirjoitus on virheellinen.",
      };
    }
    targetTicketId = verified.payload.tid;
    expectedVersion = verified.payload.v;
    expectedNonce = verified.payload.nonce;
  } else if (/^[0-9a-f-]{36}$/i.test(input)) {
    targetTicketId = input;
  } else {
    return {
      status: "INVALID_SIGNATURE",
      message: "Virheellinen QR- tai lipputunnus.",
    };
  }

  const outcome = await withTenantDb<CheckInOutcome>(
    opts.theatreId,
    async (tx) => {
      const [existing] = await tx
        .select()
        .from(tickets)
        .where(
          and(
            eq(tickets.id, targetTicketId!),
            eq(tickets.theatreId, opts.theatreId)
          )
        );

      if (!existing) {
        return {
          status: "NOT_FOUND",
          message: "Lippua ei löytynyt tämän teatterin näytöksistä.",
        };
      }

      if (existing.performanceId !== opts.performanceId) {
        const [otherPerf] = await tx
          .select({ prodTitle: productions.titleI18n })
          .from(performances)
          .innerJoin(productions, eq(productions.id, performances.productionId))
          .where(eq(performances.id, existing.performanceId));

        return {
          status: "WRONG_PERFORMANCE",
          message: `Lippu kuuluu toiseen näytökseen (${otherPerf?.prodTitle.fi ?? "toinen esitys"}).`,
        };
      }

      if (
        expectedVersion !== null &&
        (existing.qrVersion !== expectedVersion ||
          existing.qrNonce !== expectedNonce)
      ) {
        return {
          status: "QR_ROTATED_OLD_SCREENSHOT",
          message:
            "Vanhentunut QR-kuvakaappaus: lippu on siirretty uudelle haltijalle.",
        };
      }

      if (existing.status === "cancelled" || existing.status === "refunded") {
        return {
          status: "CANCELLED",
          message: `Lippu on mitätöity (${existing.status}).`,
        };
      }

      // Atomic status transition: only 1 concurrent scan can transition valid -> checked_in
      const updatedRows = await tx
        .update(tickets)
        .set({
          status: "checked_in",
          checkedInAt: sql`NOW()`,
          checkedInBy: opts.staffUserId,
        })
        .where(
          and(
            eq(tickets.id, existing.id),
            eq(tickets.theatreId, opts.theatreId),
            eq(tickets.status, "valid")
          )
        )
        .returning();

      const updated = updatedRows[0];
      if (!updated) {
        return {
          status: "ALREADY_CHECKED_IN",
          message: "Lippu on jo skannattu sisään!",
          checkedInAt: existing.checkedInAt?.toISOString(),
        };
      }

      return {
        status: "CHECKED_IN",
        ticketId: updated.id,
        attendeeName: updated.attendeeName,
        ticketType: updated.ticketType,
        kaikukorttiMasked: updated.kaikukorttiMasked,
        requiresIdCheck:
          updated.ticketType === "kaikukortti" ||
          updated.ticketType === "student" ||
          updated.isPersonalBenefit,
        checkedInAt: (updated.checkedInAt ?? new Date()).toISOString(),
      };
    }
  );

  await recordAuditLog({
    theatreId: opts.theatreId,
    actorUserId: opts.staffUserId,
    actorRole: opts.staffRole,
    action: `DOOR_CHECKIN_${outcome.status}`,
    targetType: "ticket",
    targetId: targetTicketId ?? "unknown",
  });

  return outcome;
}
