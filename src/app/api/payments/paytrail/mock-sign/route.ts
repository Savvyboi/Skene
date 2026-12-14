import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { paymentTransactions, orders } from "@/db/schema";
import { buildSignedPaytrailCallbackParams } from "@/lib/payments/paytrail/mock-provider";

const schema = z.object({
  txId: z.uuid(),
  outcome: z.enum(["ok", "fail", "pending"]),
  providerLabel: z.string().max(40).default("OP"),
});

export async function POST(req: NextRequest) {
  if ((process.env.PAYTRAIL_MODE ?? "mock") !== "mock") {
    return NextResponse.json(
      { error: "Mock signer disabled outside mock mode" },
      { status: 403 }
    );
  }
  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const [tx] = await db
    .select()
    .from(paymentTransactions)
    .where(eq(paymentTransactions.id, parsed.data.txId));
  if (!tx) {
    return NextResponse.json({ error: "Transaction not found" }, { status: 404 });
  }

  const [order] = await db
    .select()
    .from(orders)
    .where(eq(orders.id, tx.orderId));
  if (!order) {
    return NextResponse.json({ error: "Order not found" }, { status: 404 });
  }

  const secret = process.env.PAYTRAIL_SECRET ?? "MONISAIPPUAKAUPPIAS";
  const merchantId = process.env.PAYTRAIL_MERCHANT_ID ?? "695861";

  const signedParams = buildSignedPaytrailCallbackParams({
    secret,
    merchantId,
    transactionId: tx.id,
    orderNumber: order.orderNumber,
    amountCents: tx.amountCents,
    status: parsed.data.outcome,
    providerLabel: parsed.data.providerLabel,
  });

  const url = new URL("/api/payments/paytrail/callback", req.url);
  for (const [k, v] of Object.entries(signedParams)) {
    url.searchParams.set(k, v);
  }

  return NextResponse.json({ callbackUrl: url.pathname + url.search });
}
