import crypto from "node:crypto";
import type { PaymentInitRequest, PaymentInitResult } from "../types";
import { calculatePaytrailHmac } from "./signature";

/**
 * Live / Sandbox Paytrail Shop-in-Shop Payment Adapter.
 * Uses https://services.paytrail.com/payments with Shop-in-Shop item-level merchant IDs.
 */
export async function initiatePaytrailLive(
  req: PaymentInitRequest
): Promise<PaymentInitResult> {
  const account = process.env.PAYTRAIL_MERCHANT_ID ?? "695861";
  const secret = process.env.PAYTRAIL_SECRET ?? "MONISAIPPUAKAUPPIAS";
  const timestamp = new Date().toISOString();
  const nonce = crypto.randomUUID();

  const bodyObj = {
    stamp: req.transactionId,
    reference: req.orderNumber,
    amount: req.amountCents,
    currency: req.currency,
    language: req.locale.toUpperCase(),
    items: req.items.map((item) => ({
      unitPrice: item.unitPriceCents,
      units: item.quantity,
      vatPercentage: Number((item.vatRateBps / 100).toFixed(1)),
      productCode: item.productCode,
      description: item.description,
      merchant: item.merchantId,
      stamp: `${req.transactionId}-${item.id}`,
      reference: `${req.orderNumber}-${item.id}`,
    })),
    customer: {
      email: req.customerEmail,
    },
    redirectUrls: {
      success: req.successUrl,
      cancel: req.cancelUrl,
    },
    callbackUrls: {
      success: req.callbackUrl,
      cancel: req.callbackUrl,
    },
  };

  const body = JSON.stringify(bodyObj);
  const headers: Record<string, string> = {
    "checkout-account": account,
    "checkout-algorithm": "sha256",
    "checkout-method": "POST",
    "checkout-nonce": nonce,
    "checkout-timestamp": timestamp,
  };
  const signature = calculatePaytrailHmac(secret, headers, body);

  const res = await fetch("https://services.paytrail.com/payments", {
    method: "POST",
    headers: {
      ...headers,
      signature,
      "content-type": "application/json; charset=utf-8",
    },
    body,
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Paytrail API error (${res.status}): ${errText}`);
  }

  const data = (await res.json()) as { transactionId: string; href: string };
  return {
    provider: "paytrail",
    externalTxId: data.transactionId,
    redirectUrl: data.href,
  };
}
