import { NextRequest, NextResponse } from "next/server";
import { verifyPaytrailSignature } from "@/lib/payments/paytrail/signature";
import { finalizePaymentTransaction } from "@/lib/orders/finalize-order";

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const params: Record<string, string> = {};
  sp.forEach((value, key) => {
    params[key] = value;
  });

  const secret = process.env.PAYTRAIL_SECRET ?? "MONISAIPPUAKAUPPIAS";
  const providedSig = params.signature;

  if (!verifyPaytrailSignature(secret, params, providedSig, "")) {
    return NextResponse.json(
      { error: "Invalid Paytrail HMAC signature" },
      { status: 403 }
    );
  }

  const stamp = params["checkout-stamp"];
  const status = params["checkout-status"];
  if (!stamp) {
    return NextResponse.json({ error: "Missing checkout-stamp" }, { status: 400 });
  }

  const outcome =
    status === "ok"
      ? "paid"
      : status === "pending"
        ? "pending"
        : status === "fail"
          ? "cancelled"
          : "failed";

  const result = await finalizePaymentTransaction({
    transactionId: stamp,
    outcome,
    providerMeta: {
      provider: params["checkout-provider"] ?? "Paytrail",
      paytrailTxId: params["checkout-transaction-id"],
      verifiedHmac: true,
    },
  });

  return NextResponse.redirect(new URL(result.nextRedirectUrl, req.url));
}
