import { NextRequest, NextResponse } from "next/server";
import { verifyPaytrailSignature } from "@/lib/payments/paytrail/signature";
import { finalizePaymentTransaction } from "@/lib/orders/finalize-order";

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const headersObj: Record<string, string> = {};
  req.headers.forEach((v, k) => {
    headersObj[k.toLowerCase()] = v;
  });

  const secret = process.env.PAYTRAIL_SECRET ?? "MONISAIPPUAKAUPPIAS";
  const sig = headersObj.signature;

  if (!verifyPaytrailSignature(secret, headersObj, sig, rawBody)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 403 });
  }

  const payload = JSON.parse(rawBody || "{}") as {
    stamp?: string;
    status?: string;
  };
  if (!payload.stamp) {
    return NextResponse.json({ error: "Missing stamp" }, { status: 400 });
  }

  const outcome = payload.status === "ok" ? "paid" : "failed";
  const result = await finalizePaymentTransaction({
    transactionId: payload.stamp,
    outcome,
    providerMeta: { webhookVerified: true },
  });

  return NextResponse.json({ ok: true, status: result.status });
}
