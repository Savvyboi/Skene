import type { PaymentInitRequest, PaymentInitResult } from "../types";
import { calculateEpassiMac } from "./mock-provider";

/**
 * Production / Sandbox Epassi Online Payment Adapter.
 * Activated only when EPASSI_MODE=sandbox|live and credentials are configured.
 */
export async function initiateEpassiLive(
  req: PaymentInitRequest
): Promise<PaymentInitResult> {
  const site = process.env.EPASSI_SITE_ID;
  const secret = process.env.EPASSI_SECRET;
  if (!site || !secret) {
    throw new Error("EPASSI_SITE_ID and EPASSI_SECRET must be set for live Epassi mode");
  }

  const amountEur = (req.amountCents / 100).toFixed(2);
  const mac = calculateEpassiMac(secret, {
    stamp: req.transactionId,
    site,
    amountEur,
    status: "INIT",
  });

  const baseUrl =
    process.env.EPASSI_ENDPOINT ?? "https://services.epassi.fi/e_payments/v2";
  const url = new URL(baseUrl);
  url.searchParams.set("STAMP", req.transactionId);
  url.searchParams.set("SITE", site);
  url.searchParams.set("AMOUNT", amountEur);
  url.searchParams.set("MAC", mac);
  url.searchParams.set("RETURN", req.callbackUrl);
  url.searchParams.set("CANCEL", req.cancelUrl);

  return {
    provider: "epassi",
    externalTxId: `ep-live-${req.transactionId}`,
    redirectUrl: url.toString(),
  };
}
