import type { PaymentInitRequest, PaymentInitResult } from "./types";
import { initiatePaytrailMock } from "./paytrail/mock-provider";
import { initiatePaytrailLive } from "./paytrail/live-provider";
import { initiateEpassiMock } from "./epassi/mock-provider";
import { initiateEpassiLive } from "./epassi/live-provider";

export async function initiatePaytrailPayment(
  req: PaymentInitRequest
): Promise<PaymentInitResult> {
  const mode = process.env.PAYTRAIL_MODE ?? "mock";
  if (mode === "sandbox" || mode === "live") {
    return initiatePaytrailLive(req);
  }
  return initiatePaytrailMock(req);
}

export async function initiateEpassiPayment(
  req: PaymentInitRequest
): Promise<PaymentInitResult> {
  const mode = process.env.EPASSI_MODE ?? "mock";
  if (mode === "sandbox" || mode === "live") {
    return initiateEpassiLive(req);
  }
  return initiateEpassiMock(req);
}
