import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { paymentTransactions } from "@/db/schema";
import { calculateEpassiMac } from "@/lib/payments/epassi/mock-provider";

const schema = z.object({
  txId: z.uuid(),
  status: z.enum(["OK", "FAIL", "CANCEL"]),
});

export async function POST(req: NextRequest) {
  if ((process.env.EPASSI_MODE ?? "mock") !== "mock") {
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

  const site = process.env.EPASSI_SITE_ID ?? "skene-demo";
  const secret = process.env.EPASSI_SECRET ?? "epassi-demo-secret";
  const amountEur = (tx.amountCents / 100).toFixed(2);
  const mac = calculateEpassiMac(secret, {
    stamp: tx.id,
    site,
    amountEur,
    status: parsed.data.status,
  });

  const url = new URL("/api/payments/epassi/callback", req.url);
  url.searchParams.set("STAMP", tx.id);
  url.searchParams.set("SITE", site);
  url.searchParams.set("AMOUNT", amountEur);
  url.searchParams.set("STATUS", parsed.data.status);
  url.searchParams.set("MAC", mac);

  return NextResponse.json({ callbackUrl: url.pathname + url.search });
}
