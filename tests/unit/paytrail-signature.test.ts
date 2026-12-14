import { describe, it, expect } from "vitest";
import {
  calculatePaytrailHmac,
  verifyPaytrailSignature,
} from "@/lib/payments/paytrail/signature";
import { buildSignedPaytrailCallbackParams } from "@/lib/payments/paytrail/mock-provider";

describe("Paytrail HMAC-SHA256 Signatures", () => {
  const secret = "MONISAIPPUAKAUPPIAS";

  it("signs and verifies checkout-* sorted callback parameters", () => {
    const params = buildSignedPaytrailCallbackParams({
      secret,
      merchantId: "695861",
      transactionId: "tx-1234",
      orderNumber: "SKN-2027-0001",
      amountCents: 5750,
      status: "ok",
    });

    expect(params.signature).toMatch(/^[0-9a-f]{64}$/);
    expect(verifyPaytrailSignature(secret, params, params.signature)).toBe(true);
  });

  it("rejects tampered amount or wrong secret", () => {
    const params = buildSignedPaytrailCallbackParams({
      secret,
      merchantId: "695861",
      transactionId: "tx-1234",
      orderNumber: "SKN-2027-0001",
      amountCents: 5750,
      status: "ok",
    });

    const tampered = { ...params, "checkout-amount": "100" };
    expect(verifyPaytrailSignature(secret, tampered, params.signature)).toBe(
      false
    );
    expect(
      verifyPaytrailSignature("WRONG_SECRET", params, params.signature)
    ).toBe(false);
  });

  it("ignores non-checkout-* parameters when computing HMAC", () => {
    const base = {
      "checkout-account": "375917",
      "checkout-algorithm": "sha256",
      "checkout-amount": "1000",
    };
    const withExtra = {
      ...base,
      signature: "ignored",
      utm_source: "test",
    };
    expect(calculatePaytrailHmac(secret, base)).toBe(
      calculatePaytrailHmac(secret, withExtra)
    );
  });
});
