import { describe, it, expect } from "vitest";
import {
  createSignedTicketQr,
  verifySignedTicketQr,
  maskKaikukorttiNumber,
} from "@/lib/tickets/signer";

describe("Cryptographic Ticket QR Signing", () => {
  it("signs and verifies a ticket payload", () => {
    const token = createSignedTicketQr({
      tid: "ticket-uuid-1",
      pid: "perf-uuid-1",
      v: 1,
      nonce: "abc123",
    });

    expect(token.startsWith("SKN1.")).toBe(true);
    const verified = verifySignedTicketQr(token);
    expect(verified.valid).toBe(true);
    if (verified.valid) {
      expect(verified.payload.tid).toBe("ticket-uuid-1");
      expect(verified.payload.v).toBe(1);
    }
  });

  it("rejects tampered tokens", () => {
    const token = createSignedTicketQr({
      tid: "ticket-uuid-1",
      pid: "perf-uuid-1",
      v: 1,
      nonce: "abc123",
    });
    const tampered = `${token.slice(0, -4)}zzzz`;
    const verified = verifySignedTicketQr(tampered);
    expect(verified.valid).toBe(false);
  });

  it("masks Kaikukortti numbers consistently", () => {
    expect(maskKaikukorttiNumber("kaiku-demo-0001")).toBe("KK-****-0001");
  });
});
