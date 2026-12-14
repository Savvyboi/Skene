import type { PaymentInitRequest, PaymentInitResult } from "../types";
import { calculatePaytrailHmac } from "./signature";

export async function initiatePaytrailMock(
  req: PaymentInitRequest
): Promise<PaymentInitResult> {
  const externalTxId = `pt-mock-${req.transactionId}`;
  return {
    provider: "paytrail_mock",
    externalTxId,
    redirectUrl: `/mock-payment/paytrail/${encodeURIComponent(req.transactionId)}`,
  };
}

export function buildSignedPaytrailCallbackParams(opts: {
  secret: string;
  merchantId: string;
  transactionId: string;
  orderNumber: string;
  amountCents: number;
  status: "ok" | "fail" | "pending";
  providerLabel?: string;
}): Record<string, string> {
  const params: Record<string, string> = {
    "checkout-account": opts.merchantId,
    "checkout-algorithm": "sha256",
    "checkout-amount": String(opts.amountCents),
    "checkout-reference": opts.orderNumber,
    "checkout-stamp": opts.transactionId,
    "checkout-status": opts.status,
    "checkout-transaction-id": `pt-mock-${opts.transactionId}`,
    "checkout-provider": opts.providerLabel ?? "OP",
  };
  params.signature = calculatePaytrailHmac(opts.secret, params, "");
  return params;
}
