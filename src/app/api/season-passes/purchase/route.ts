import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db/client";
import {
  seasonPassProducts,
  theatres,
  patrons,
  orders,
  orderItems,
  paymentTransactions,
} from "@/db/schema";
import { BRAND_CONFIG } from "@/config/brand";
import { aggregateVatBreakdown } from "@/lib/vat";
import { initiatePaytrailPayment } from "@/lib/payments/registry";
import { getAppBaseUrl } from "@/lib/url";

const schema = z.object({
  productId: z.uuid(),
  fullName: z.string().min(2).max(120),
  email: z.email(),
  locale: z.enum(["fi", "sv", "en"]).default("fi"),
});

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Tarkista nimi ja sähköpostiosoite.", issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const { productId, fullName, email, locale } = parsed.data;
  const [product] = await db
    .select()
    .from(seasonPassProducts)
    .where(and(eq(seasonPassProducts.id, productId), eq(seasonPassProducts.isActive, true)));

  if (!product) {
    return NextResponse.json({ error: "Sarjalippua ei löytynyt." }, { status: 404 });
  }

  const [theatre] = await db
    .select()
    .from(theatres)
    .where(eq(theatres.id, product.theatreId));

  if (!theatre) {
    return NextResponse.json({ error: "Teatteria ei löytynyt." }, { status: 404 });
  }

  const normalizedEmail = email.trim().toLowerCase();
  let [patron] = await db
    .select()
    .from(patrons)
    .where(
      and(
        eq(patrons.theatreId, theatre.id),
        eq(patrons.email, normalizedEmail),
        isNull(patrons.anonymizedAt)
      )
    );

  if (!patron) {
    [patron] = await db
      .insert(patrons)
      .values({
        theatreId: theatre.id,
        fullName: fullName.trim(),
        email: normalizedEmail,
        preferredLocale: locale,
      })
      .returning();
  }

  const orderNumber = `${BRAND_CONFIG.orderPrefix}-2027-${String(
    Math.floor(10000 + Math.random() * 89999)
  )}`;
  const rawAccessToken = crypto.randomBytes(24).toString("hex");
  const accessTokenHash = crypto
    .createHash("sha256")
    .update(rawAccessToken)
    .digest("hex");

  const coopFeeCents = theatre.cooperativeFeeCents;
  const totalCents = product.priceCents + coopFeeCents;
  const vatBreakdown = aggregateVatBreakdown([
    { quantity: 1, unitPriceCents: product.priceCents, vatRateBps: product.vatRateBps },
    { quantity: 1, unitPriceCents: coopFeeCents, vatRateBps: BRAND_CONFIG.coopFeeVatBps },
  ]);

  const [order] = await db
    .insert(orders)
    .values({
      orderNumber,
      theatreId: theatre.id,
      patronId: patron.id,
      accessTokenHash,
      channel: "web",
      status: "pending",
      subtotalCents: product.priceCents,
      coopFeeCents,
      discountCents: 0,
      totalCents,
      vatBreakdownJson: vatBreakdown,
    })
    .returning();

  await db.insert(orderItems).values([
    {
      orderId: order.id,
      theatreId: theatre.id,
      itemType: "season_pass",
      description: product.nameI18n[locale] || product.nameI18n.fi,
      quantity: 1,
      unitPriceCents: product.priceCents,
      vatRateBps: product.vatRateBps,
      paytrailTargetMerchantId: theatre.paytrailMerchantId,
      metadataJson: {
        seasonPassProductId: product.id,
        holderName: fullName.trim(),
        holderEmail: normalizedEmail,
        totalCredits: product.totalCredits,
        validDays: product.validDays,
      },
    },
    {
      orderId: order.id,
      theatreId: theatre.id,
      itemType: "coop_fee",
      description: "Skene osuuskuntamaksu",
      quantity: 1,
      unitPriceCents: coopFeeCents,
      vatRateBps: BRAND_CONFIG.coopFeeVatBps,
      paytrailTargetMerchantId: process.env.COOP_COMMISSION_MERCHANT_ID ?? "695875",
      metadataJson: {},
    },
  ]);

  const txId = crypto.randomUUID();
  const origin = getAppBaseUrl();

  const payment = await initiatePaytrailPayment({
    transactionId: txId,
    orderId: order.id,
    orderNumber,
    amountCents: totalCents,
    currency: "EUR",
    customerEmail: normalizedEmail,
    locale,
    items: [
      {
        id: "sp",
        description: product.nameI18n[locale] || product.nameI18n.fi,
        quantity: 1,
        unitPriceCents: product.priceCents,
        vatRateBps: product.vatRateBps,
        merchantId: theatre.paytrailMerchantId,
        productCode: product.slug,
        category: "season_pass",
      },
      {
        id: "fee",
        description: "Skene osuuskuntamaksu",
        quantity: 1,
        unitPriceCents: coopFeeCents,
        vatRateBps: BRAND_CONFIG.coopFeeVatBps,
        merchantId: process.env.COOP_COMMISSION_MERCHANT_ID ?? "695875",
        productCode: "SKENE-FEE",
        category: "coop_fee",
      },
    ],
    successUrl: `${origin}/${locale}/liput/${rawAccessToken}`,
    cancelUrl: `${origin}/${locale}/sarjaliput?cancelled=1`,
    callbackUrl: `${origin}/api/payments/paytrail/callback`,
  });

  await db.insert(paymentTransactions).values({
    id: txId,
    orderId: order.id,
    theatreId: theatre.id,
    provider: payment.provider,
    externalTxId: payment.externalTxId,
    amountCents: totalCents,
    status: "initiated",
    idempotencyKey: `init-${txId}`,
    rawMetadataJson: { rawAccessToken, locale, kind: "season_pass" },
  });

  return NextResponse.json({ redirectUrl: payment.redirectUrl, orderId: order.id });
}
