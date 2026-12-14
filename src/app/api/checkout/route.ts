import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db/client";
import {
  patrons,
  orders,
  orderItems,
  paymentTransactions,
  performanceSeats,
} from "@/db/schema";
import { BRAND_CONFIG } from "@/config/brand";
import { checkRateLimit } from "@/lib/rate-limit";
import { computeServerQuote, quoteSchema } from "@/lib/checkout/quote";
import {
  hashKaikukorttiNumber,
  maskKaikukorttiNumber,
} from "@/lib/tickets/signer";
import {
  initiateEpassiPayment,
  initiatePaytrailPayment,
} from "@/lib/payments/registry";
import type { PaymentSplitItem } from "@/lib/payments/types";
import { completeZeroTotalOrder } from "@/lib/orders/finalize-order";
import { getAppBaseUrl } from "@/lib/url";

const checkoutSchema = quoteSchema.extend({
  lockToken: z.uuid(),
  fullName: z.string().min(2).max(120),
  email: z.email(),
  phone: z.string().max(40).optional(),
  smsDeliveryRequested: z.boolean().default(false),
  kaikukorttiNumber: z.string().max(40).optional(),
  marketingTheatreOptIn: z.boolean().default(false),
  marketingCoopOptIn: z.boolean().default(false),
  paymentMethod: z.enum(["paytrail", "epassi_split"]).default("paytrail"),
});

export async function POST(req: NextRequest) {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  const rl = checkRateLimit(`checkout:${ip}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Liian monta kassapyyntöä, odota hetki." },
      { status: 429 }
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = checkoutSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Tarkista lomakkeen tiedot.", issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const quote = await computeServerQuote(data);

  // Verify Kaikukortti quota & card format if Kaikukortti tickets are present
  const kaikuCount = quote.ticketLines
    .filter((l) => l.ticketType === "kaikukortti")
    .reduce((acc, l) => acc + l.quantity, 0);

  let kaikukorttiHash: string | null = null;
  let kaikukorttiMasked: string | null = null;

  if (kaikuCount > 0) {
    const remainingQuota =
      quote.performance.kaikukorttiQuota - quote.performance.kaikukorttiUsed;
    if (kaikuCount > remainingQuota) {
      return NextResponse.json(
        { error: `Kaikukortti-kiintiössä jäljellä ${remainingQuota} paikkaa.` },
        { status: 409 }
      );
    }
    const rawCard = data.kaikukorttiNumber?.trim() ?? "";
    if (rawCard.length < 5) {
      return NextResponse.json(
        { error: "Syötä kelvollinen Kaikukortti-numero (esim. KAIKU-DEMO-001)." },
        { status: 400 }
      );
    }
    kaikukorttiHash = hashKaikukorttiNumber(rawCard);
    kaikukorttiMasked = maskKaikukorttiNumber(rawCard);
  }

  // Verify numbered seat locks are still valid and belong to lockToken
  if (quote.venue.seatingType === "reserved") {
    const seatIds = data.seats.map((s) => s.performanceSeatId);
    if (seatIds.length === 0) {
      return NextResponse.json(
        { error: "Valitse vähintään yksi paikka." },
        { status: 400 }
      );
    }
    const lockedRows = await db
      .select()
      .from(performanceSeats)
      .where(
        and(
          eq(performanceSeats.performanceId, quote.performance.id),
          inArray(performanceSeats.id, seatIds)
        )
      );
    const now = new Date();
    const invalid = lockedRows.some(
      (r) =>
        r.status !== "locked" ||
        r.lockToken !== data.lockToken ||
        !r.lockExpiresAt ||
        r.lockExpiresAt < now
    );
    if (lockedRows.length !== seatIds.length || invalid) {
      return NextResponse.json(
        { error: "Paikkavarauksesi on umpeutunut. Valitse paikat uudelleen." },
        { status: 409 }
      );
    }
  }

  // Upsert theatre-scoped patron with granular GDPR consent timestamp
  const normalizedEmail = data.email.trim().toLowerCase();
  let [patron] = await db
    .select()
    .from(patrons)
    .where(
      and(
        eq(patrons.theatreId, quote.theatre.id),
        eq(patrons.email, normalizedEmail),
        isNull(patrons.anonymizedAt)
      )
    );

  if (!patron) {
    [patron] = await db
      .insert(patrons)
      .values({
        theatreId: quote.theatre.id,
        fullName: data.fullName.trim(),
        email: normalizedEmail,
        phone: data.phone?.trim() || null,
        preferredLocale: data.locale,
        marketingTheatreOptIn: data.marketingTheatreOptIn,
        marketingCoopOptIn: data.marketingCoopOptIn,
        consentUpdatedAt: new Date(),
        consentPolicyVersion: BRAND_CONFIG.consentPolicyVersion,
      })
      .returning();
  } else {
    [patron] = await db
      .update(patrons)
      .set({
        fullName: data.fullName.trim(),
        phone: data.phone?.trim() || patron.phone,
        marketingTheatreOptIn:
          data.marketingTheatreOptIn || patron.marketingTheatreOptIn,
        marketingCoopOptIn: data.marketingCoopOptIn || patron.marketingCoopOptIn,
        consentUpdatedAt: new Date(),
        consentPolicyVersion: BRAND_CONFIG.consentPolicyVersion,
      })
      .where(eq(patrons.id, patron.id))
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

  const [order] = await db
    .insert(orders)
    .values({
      orderNumber,
      theatreId: quote.theatre.id,
      patronId: patron.id,
      accessTokenHash,
      channel: "web",
      status: "pending",
      subtotalCents: quote.subtotalCents,
      coopFeeCents: quote.coopFeeCents,
      discountCents: quote.discountCents,
      totalCents: quote.totalCents,
      vatBreakdownJson: quote.vatBreakdown,
      smsDeliveryRequested: data.smsDeliveryRequested,
    })
    .returning();

  // Insert order items
  for (let idx = 0; idx < quote.ticketLines.length; idx++) {
    const tLine = quote.ticketLines[idx];
    const discountMeta =
      idx === 0
        ? {
            appliedVoucherId: quote.appliedVoucher?.id,
            appliedVoucherAmountCents: quote.appliedVoucher?.amountCents,
            appliedSeasonPassId: quote.appliedSeasonPass?.id,
            appliedSeasonPassCredits: quote.appliedSeasonPass?.creditsUsed,
          }
        : {};

    await db.insert(orderItems).values({
      orderId: order.id,
      theatreId: quote.theatre.id,
      itemType: "ticket",
      description: tLine.description,
      quantity: tLine.quantity,
      unitPriceCents: tLine.unitPriceCents,
      vatRateBps: tLine.vatRateBps,
      paytrailTargetMerchantId: quote.theatre.paytrailMerchantId,
      metadataJson: {
        performanceId: quote.performance.id,
        performanceSeatId: tLine.performanceSeatId,
        lockToken: data.lockToken,
        gaQuantity: tLine.performanceSeatId ? 0 : tLine.quantity,
        ticketType: tLine.ticketType,
        attendeeName: data.fullName.trim(),
        kaikukorttiHash:
          tLine.ticketType === "kaikukortti" ? kaikukorttiHash : null,
        kaikukorttiMasked:
          tLine.ticketType === "kaikukortti" ? kaikukorttiMasked : null,
        ...discountMeta,
      },
    });
  }

  for (const cLine of quote.cateringLines) {
    await db.insert(orderItems).values({
      orderId: order.id,
      theatreId: quote.theatre.id,
      itemType: "catering",
      description: cLine.description,
      quantity: cLine.quantity,
      unitPriceCents: cLine.unitPriceCents,
      vatRateBps: cLine.vatRateBps,
      paytrailTargetMerchantId:
        quote.theatre.cateringMerchantId ?? quote.theatre.paytrailMerchantId,
      metadataJson: {
        cateringItemId: cLine.cateringItemId,
        dietaryTags: cLine.dietaryTags,
      },
    });
  }

  if (quote.coopFeeCents > 0) {
    await db.insert(orderItems).values({
      orderId: order.id,
      theatreId: quote.theatre.id,
      itemType: "coop_fee",
      description: "Skene osuuskuntamaksu",
      quantity: 1,
      unitPriceCents: quote.coopFeeCents,
      vatRateBps: BRAND_CONFIG.coopFeeVatBps,
      paytrailTargetMerchantId:
        process.env.COOP_COMMISSION_MERCHANT_ID ?? "695875",
      metadataJson: {},
    });
  }

  // Zero-total order (e.g., Kaikukortti + Companion, or fully covered by Gift Card / Season Pass)
  if (quote.totalCents === 0) {
    const finalized = await completeZeroTotalOrder({
      orderId: order.id,
      rawAccessToken,
      locale: data.locale,
    });
    return NextResponse.json({
      redirectUrl: finalized.nextRedirectUrl,
      orderNumber,
    });
  }

  const origin = getAppBaseUrl();
  const paytrailSplitItems: PaymentSplitItem[] = [
    ...quote.ticketLines.map((l, i) => ({
      id: `t-${i}`,
      description: l.description,
      quantity: l.quantity,
      unitPriceCents: l.unitPriceCents,
      vatRateBps: l.vatRateBps,
      merchantId: quote.theatre.paytrailMerchantId,
      productCode: `TKT-${quote.performance.id.slice(0, 6)}`,
      category: "ticket" as const,
    })),
    ...quote.cateringLines.map((c, i) => ({
      id: `c-${i}`,
      description: c.description,
      quantity: c.quantity,
      unitPriceCents: c.unitPriceCents,
      vatRateBps: c.vatRateBps,
      merchantId:
        quote.theatre.cateringMerchantId ?? quote.theatre.paytrailMerchantId,
      productCode: `CAT-${c.cateringItemId.slice(0, 6)}`,
      category: c.isAlcohol
        ? ("catering_alcohol" as const)
        : ("catering_food" as const),
    })),
    ...(quote.coopFeeCents > 0
      ? [
          {
            id: "fee",
            description: "Skene osuuskuntamaksu",
            quantity: 1,
            unitPriceCents: quote.coopFeeCents,
            vatRateBps: BRAND_CONFIG.coopFeeVatBps,
            merchantId: process.env.COOP_COMMISSION_MERCHANT_ID ?? "695875",
            productCode: "SKENE-FEE",
            category: "coop_fee" as const,
          },
        ]
      : []),
  ];

  // Epassi Kulttuurietu (+ optional Paytrail split remainder)
  if (
    data.paymentMethod === "epassi_split" &&
    quote.epassiSplit.eligibleAmountCents > 0
  ) {
    const epassiTxId = crypto.randomUUID();
    const epassiInit = await initiateEpassiPayment({
      transactionId: epassiTxId,
      orderId: order.id,
      orderNumber,
      amountCents: quote.epassiSplit.eligibleAmountCents,
      currency: "EUR",
      customerEmail: normalizedEmail,
      locale: data.locale,
      items: paytrailSplitItems,
      successUrl: `${origin}/${data.locale}/liput/${rawAccessToken}`,
      cancelUrl: `${origin}/${data.locale}/kassa?cancelled=1`,
      callbackUrl: `${origin}/api/payments/epassi/callback`,
    });

    await db.insert(paymentTransactions).values({
      id: epassiTxId,
      orderId: order.id,
      theatreId: quote.theatre.id,
      provider: epassiInit.provider,
      externalTxId: epassiInit.externalTxId,
      amountCents: quote.epassiSplit.eligibleAmountCents,
      status: "initiated",
      idempotencyKey: `init-ep-${epassiTxId}`,
      rawMetadataJson: {
        rawAccessToken,
        locale: data.locale,
        personalBenefitOnly: true,
      },
    });

    if (quote.epassiSplit.remainingPaytrailCents > 0) {
      const paytrailTxId = crypto.randomUUID();
      const paytrailInit = await initiatePaytrailPayment({
        transactionId: paytrailTxId,
        orderId: order.id,
        orderNumber,
        amountCents: quote.epassiSplit.remainingPaytrailCents,
        currency: "EUR",
        customerEmail: normalizedEmail,
        locale: data.locale,
        items: paytrailSplitItems,
        successUrl: `${origin}/${data.locale}/liput/${rawAccessToken}`,
        cancelUrl: `${origin}/${data.locale}/kassa?cancelled=1`,
        callbackUrl: `${origin}/api/payments/paytrail/callback`,
      });

      await db.insert(paymentTransactions).values({
        id: paytrailTxId,
        orderId: order.id,
        theatreId: quote.theatre.id,
        provider: paytrailInit.provider,
        externalTxId: paytrailInit.externalTxId,
        amountCents: quote.epassiSplit.remainingPaytrailCents,
        status: "initiated",
        idempotencyKey: `init-pt-${paytrailTxId}`,
        rawMetadataJson: {
          rawAccessToken,
          locale: data.locale,
          splitRemainderAfterEpassi: true,
          redirectUrl: paytrailInit.redirectUrl,
        },
      });
    }

    return NextResponse.json({
      redirectUrl: epassiInit.redirectUrl,
      orderNumber,
    });
  }

  // Standard Paytrail Shop-in-Shop payment
  const paytrailTxId = crypto.randomUUID();
  const paytrailInit = await initiatePaytrailPayment({
    transactionId: paytrailTxId,
    orderId: order.id,
    orderNumber,
    amountCents: quote.totalCents,
    currency: "EUR",
    customerEmail: normalizedEmail,
    locale: data.locale,
    items: paytrailSplitItems,
    successUrl: `${origin}/${data.locale}/liput/${rawAccessToken}`,
    cancelUrl: `${origin}/${data.locale}/kassa?cancelled=1`,
    callbackUrl: `${origin}/api/payments/paytrail/callback`,
  });

  await db.insert(paymentTransactions).values({
    id: paytrailTxId,
    orderId: order.id,
    theatreId: quote.theatre.id,
    provider: paytrailInit.provider,
    externalTxId: paytrailInit.externalTxId,
    amountCents: quote.totalCents,
    status: "initiated",
    idempotencyKey: `init-pt-${paytrailTxId}`,
    rawMetadataJson: {
      rawAccessToken,
      locale: data.locale,
      shopInShop: true,
    },
  });

  return NextResponse.json({
    redirectUrl: paytrailInit.redirectUrl,
    orderNumber,
  });
}
