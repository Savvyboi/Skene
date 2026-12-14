import { NextRequest, NextResponse } from "next/server";
import { verifyEpassiMac } from "@/lib/payments/epassi/mock-provider";
import { finalizePaymentTransaction } from "@/lib/orders/finalize-order";

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const stamp = sp.get("STAMP") ?? "";
  const site = sp.get("SITE") ?? "";
  const amountEur = sp.get("AMOUNT") ?? "";
  const status = sp.get("STATUS") ?? "";
  const mac = sp.get("MAC") ?? "";

  const secret = process.env.EPASSI_SECRET ?? "epassi-demo-secret";
  if (!verifyEpassiMac(secret, { stamp, site, amountEur, status, mac })) {
    return NextResponse.json({ error: "Invalid Epassi MAC" }, { status: 403 });
  }

  const outcome =
    status === "OK" ? "paid" : status === "CANCEL" ? "cancelled" : "failed";

  const result = await finalizePaymentTransaction({
    transactionId: stamp,
    outcome,
    providerMeta: {
      epassiStatus: status,
      verifiedMac: true,
    },
  });

  return NextResponse.redirect(new URL(result.nextRedirectUrl, req.url));
}
