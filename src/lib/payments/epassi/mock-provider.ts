import crypto from "node:crypto";
import type { PaymentInitRequest, PaymentInitResult } from "../types";

export function calculateEpassiMac(
  secret: string,
  fields: {
    stamp: string;
    site: string;
    amountEur: string;
    status: string;
  }
): string {
  const payload = `${fields.stamp}&${fields.site}&${fields.amountEur}&${fields.status}&${secret}`;
  return crypto.createHash("sha512").update(payload, "utf8").digest("hex");
}

export function verifyEpassiMac(
  secret: string,
  fields: {
    stamp: string;
    site: string;
    amountEur: string;
    status: string;
    mac: string;
  }
): boolean {
  if (!fields.mac || !/^[0-9a-f]{128}$/i.test(fields.mac)) return false;
  const expected = calculateEpassiMac(secret, fields);
  const a = Buffer.from(expected, "hex");
  const b = Buffer.from(fields.mac.toLowerCase(), "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function initiateEpassiMock(
  req: PaymentInitRequest
): Promise<PaymentInitResult> {
  return {
    provider: "epassi_mock",
    externalTxId: `ep-mock-${req.transactionId}`,
    redirectUrl: `/mock-payment/epassi/${encodeURIComponent(req.transactionId)}`,
  };
}
