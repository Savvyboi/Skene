import crypto from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { db, pool } from "@/db/client";
import {
  orders,
  orderItems,
  tickets,
  paymentTransactions,
  performanceSeats,
  performances,
  patrons,
  theatres,
  vouchers,
  patronSeasonPasses,
  mockMessages,
  type TicketType,
} from "@/db/schema";
import { createSignedTicketQr } from "@/lib/tickets/signer";
import { formatEur } from "@/lib/vat";
import type { SupportedLocale } from "@/config/brand";

export interface FinalizeResult {
  orderId: string;
  orderNumber: string;
  status: "paid" | "partially_paid" | "cancelled" | "pending";
  nextRedirectUrl: string;
}

/**
 * Idempotently settles a payment transaction and, once the order is fully paid,
 * atomically converts locked seats to sold, issues signed QR tickets (or season passes),
 * and records confirmation email + optional SMS in mockMessages.
 */
export async function finalizePaymentTransaction(opts: {
  transactionId: string;
  outcome: "paid" | "failed" | "cancelled" | "pending";
  providerMeta?: Record<string, unknown>;
  epassiEligibleTicketIndex?: number | null;
}): Promise<FinalizeResult> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const txRes = await client.query<{
      id: string;
      order_id: string;
      theatre_id: string;
      provider: string;
      amount_cents: number;
      status: string;
      raw_metadata_json: Record<string, unknown>;
    }>(
      `SELECT id, order_id, theatre_id, provider, amount_cents, status, raw_metadata_json
       FROM payment_transactions WHERE id = $1 FOR UPDATE`,
      [opts.transactionId]
    );
    const txRow = txRes.rows[0];
    if (!txRow) {
      throw new Error(`Payment transaction not found: ${opts.transactionId}`);
    }

    const orderRes = await client.query<{
      id: string;
      order_number: string;
      theatre_id: string;
      patron_id: string;
      status: string;
      total_cents: number;
      sms_delivery_requested: boolean;
      foyer_table_number: string | null;
    }>(
      `SELECT id, order_number, theatre_id, patron_id, status, total_cents, sms_delivery_requested, foyer_table_number
       FROM orders WHERE id = $1 FOR UPDATE`,
      [txRow.order_id]
    );
    const order = orderRes.rows[0];
    if (!order) throw new Error("Order not found");

    const rawAccessToken = String(txRow.raw_metadata_json.rawAccessToken ?? "");
    const locale = (String(txRow.raw_metadata_json.locale ?? "fi") || "fi") as SupportedLocale;

    // Idempotent exit if already paid
    if (order.status === "paid") {
      await client.query("COMMIT");
      return {
        orderId: order.id,
        orderNumber: order.order_number,
        status: "paid",
        nextRedirectUrl: `/${locale}/liput/${encodeURIComponent(rawAccessToken)}`,
      };
    }

    if (opts.outcome === "failed" || opts.outcome === "cancelled") {
      await client.query(
        `UPDATE payment_transactions SET status = $1, raw_metadata_json = raw_metadata_json || $2::jsonb WHERE id = $3`,
        [opts.outcome, JSON.stringify(opts.providerMeta ?? {}), txRow.id]
      );

      // Release locks tied to order metadata if present
      const itemsRes = await client.query<{ metadata_json: Record<string, unknown> }>(
        `SELECT metadata_json FROM order_items WHERE order_id = $1 AND item_type = 'ticket'`,
        [order.id]
      );
      for (const item of itemsRes.rows) {
        const lockToken = item.metadata_json.lockToken as string | undefined;
        const performanceId = item.metadata_json.performanceId as string | undefined;
        const gaQty = Number(item.metadata_json.gaQuantity ?? 0);
        if (lockToken && performanceId) {
          await client.query(
            `UPDATE performance_seats SET status = 'available', lock_token = NULL, lock_expires_at = NULL
             WHERE performance_id = $1 AND status = 'locked' AND lock_token = $2`,
            [performanceId, lockToken]
          );
        }
        if (gaQty > 0 && performanceId) {
          await client.query(
            `UPDATE performances SET ga_locked_count = GREATEST(0, ga_locked_count - $1) WHERE id = $2`,
            [gaQty, performanceId]
          );
        }
      }

      await client.query(`UPDATE orders SET status = 'cancelled' WHERE id = $1`, [
        order.id,
      ]);
      await client.query("COMMIT");
      return {
        orderId: order.id,
        orderNumber: order.order_number,
        status: "cancelled",
        nextRedirectUrl: `/${locale}/kassa?cancelled=1`,
      };
    }

    if (opts.outcome === "pending") {
      await client.query("COMMIT");
      return {
        orderId: order.id,
        orderNumber: order.order_number,
        status: "pending",
        nextRedirectUrl: `/${locale}/kassa?pending=1`,
      };
    }

    // Mark current transaction paid
    if (txRow.status !== "paid") {
      await client.query(
        `UPDATE payment_transactions
         SET status = 'paid', settled_at = NOW(), raw_metadata_json = raw_metadata_json || $1::jsonb
         WHERE id = $2`,
        [JSON.stringify(opts.providerMeta ?? {}), txRow.id]
      );
    }

    // Check if there is a pending second split leg (e.g., Epassi finished -> Paytrail remainder)
    const allTxRes = await client.query<{
      id: string;
      provider: string;
      status: string;
      amount_cents: number;
      raw_metadata_json: Record<string, unknown>;
    }>(
      `SELECT id, provider, status, amount_cents, raw_metadata_json FROM payment_transactions WHERE order_id = $1`,
      [order.id]
    );

    const paidTotal = allTxRes.rows
      .filter((r) => r.status === "paid")
      .reduce((acc, r) => acc + r.amount_cents, 0);

    const nextInitiated = allTxRes.rows.find((r) => r.status === "initiated");
    if (paidTotal < order.total_cents && nextInitiated) {
      await client.query(
        `UPDATE orders SET status = 'partially_paid' WHERE id = $1`,
        [order.id]
      );
      await client.query("COMMIT");
      const nextUrl = String(
        nextInitiated.raw_metadata_json?.redirectUrl ??
          (nextInitiated.provider === "paytrail_mock"
            ? `/mock-payment/paytrail/${encodeURIComponent(nextInitiated.id)}`
            : `/${locale}/kassa`)
      );
      return {
        orderId: order.id,
        orderNumber: order.order_number,
        status: "partially_paid",
        nextRedirectUrl: nextUrl,
      };
    }

    // Order is now fully paid! Complete issuance atomically.
    const usedEpassi = allTxRes.rows.some(
      (r) =>
        (r.provider === "epassi" || r.provider === "epassi_mock") &&
        r.status === "paid"
    );

    await completePaidOrderInsideTx(client, {
      orderId: order.id,
      orderNumber: order.order_number,
      theatreId: order.theatre_id,
      patronId: order.patron_id,
      totalCents: order.total_cents,
      smsRequested: order.sms_delivery_requested,
      rawAccessToken,
      locale,
      usedEpassi,
    });

    await client.query("COMMIT");
    return {
      orderId: order.id,
      orderNumber: order.order_number,
      status: "paid",
      nextRedirectUrl: `/${locale}/liput/${encodeURIComponent(rawAccessToken)}`,
    };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function completeZeroTotalOrder(opts: {
  orderId: string;
  rawAccessToken: string;
  locale: SupportedLocale;
}): Promise<FinalizeResult> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const orderRes = await client.query<{
      id: string;
      order_number: string;
      theatre_id: string;
      patron_id: string;
      total_cents: number;
      sms_delivery_requested: boolean;
    }>(
      `SELECT id, order_number, theatre_id, patron_id, total_cents, sms_delivery_requested
       FROM orders WHERE id = $1 FOR UPDATE`,
      [opts.orderId]
    );
    const order = orderRes.rows[0];
    if (!order) throw new Error("Order not found");

    await completePaidOrderInsideTx(client, {
      orderId: order.id,
      orderNumber: order.order_number,
      theatreId: order.theatre_id,
      patronId: order.patron_id,
      totalCents: order.total_cents,
      smsRequested: order.sms_delivery_requested,
      rawAccessToken: opts.rawAccessToken,
      locale: opts.locale,
      usedEpassi: false,
    });

    await client.query("COMMIT");
    return {
      orderId: order.id,
      orderNumber: order.order_number,
      status: "paid",
      nextRedirectUrl: `/${opts.locale}/liput/${encodeURIComponent(opts.rawAccessToken)}`,
    };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

async function completePaidOrderInsideTx(
  client: import("pg").PoolClient,
  opts: {
    orderId: string;
    orderNumber: string;
    theatreId: string;
    patronId: string;
    totalCents: number;
    smsRequested: boolean;
    rawAccessToken: string;
    locale: SupportedLocale;
    usedEpassi: boolean;
  }
) {
  const itemsRes = await client.query<{
    id: string;
    item_type: string;
    description: string;
    quantity: number;
    unit_price_cents: number;
    metadata_json: Record<string, unknown>;
  }>(`SELECT id, item_type, description, quantity, unit_price_cents, metadata_json FROM order_items WHERE order_id = $1`, [
    opts.orderId,
  ]);

  const hasCatering = itemsRes.rows.some((r) => r.item_type === "catering");
  const tableNumber = hasCatering
    ? `Pöytä ${10 + (Math.floor(Math.random() * 25))}`
    : null;

  await client.query(
    `UPDATE orders SET status = 'paid', paid_at = NOW(), foyer_table_number = COALESCE(foyer_table_number, $1) WHERE id = $2`,
    [tableNumber, opts.orderId]
  );

  // Fetch patron & theatre for notification
  const patronRes = await client.query<{
    full_name: string;
    email: string;
    phone: string | null;
  }>(`SELECT full_name, email, phone FROM patrons WHERE id = $1`, [
    opts.patronId,
  ]);
  const patron = patronRes.rows[0];

  const theatreRes = await client.query<{ name: string }>(
    `SELECT name FROM theatres WHERE id = $1`,
    [opts.theatreId]
  );
  const theatreName = theatreRes.rows[0]?.name ?? "Skene";

  const issuedTicketLinks: Array<{ id: string; qr: string }> = [];
  let epassiAssigned = false;

  for (const item of itemsRes.rows) {
    // Decrement voucher / season pass balances if applied in metadata
    if (item.metadata_json.appliedVoucherId && item.metadata_json.appliedVoucherAmountCents) {
      await client.query(
        `UPDATE vouchers SET remaining_balance_cents = GREATEST(0, remaining_balance_cents - $1) WHERE id = $2`,
        [Number(item.metadata_json.appliedVoucherAmountCents), String(item.metadata_json.appliedVoucherId)]
      );
    }
    if (item.metadata_json.appliedSeasonPassId && item.metadata_json.appliedSeasonPassCredits) {
      await client.query(
        `UPDATE patron_season_passes SET remaining_credits = GREATEST(0, remaining_credits - $1) WHERE id = $2`,
        [Number(item.metadata_json.appliedSeasonPassCredits), String(item.metadata_json.appliedSeasonPassId)]
      );
    }

    if (item.item_type === "season_pass") {
      const spCode = `SARJA-2027-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
      const validDays = Number(item.metadata_json.validDays ?? 365);
      const totalCredits = Number(item.metadata_json.totalCredits ?? 4);
      const expiresAt = new Date(Date.now() + validDays * 86400000);
      await client.query(
        `INSERT INTO patron_season_passes (theatre_id, product_id, patron_id, code, holder_name, holder_email, remaining_credits, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          opts.theatreId,
          String(item.metadata_json.seasonPassProductId),
          opts.patronId,
          spCode,
          String(item.metadata_json.holderName ?? patron?.full_name ?? "Haltija"),
          String(item.metadata_json.holderEmail ?? patron?.email ?? ""),
          totalCredits,
          expiresAt,
        ]
      );

      await client.query(
        `INSERT INTO mock_messages (channel, recipient, subject, html_body, attachments_meta_json)
         VALUES ('email', $1, $2, $3, '[]'::jsonb)`,
        [
          patron?.email ?? "",
          `Sarjalippusi: ${spCode} (${theatreName})`,
          `<p>Hei ${patron?.full_name},</p><p>Sarjalippukoodisi on <strong><code>${spCode}</code></strong> (${totalCredits} lippua). Voit käyttää koodia suoraan kassalla.</p><p><a href="/${opts.locale}/liput/${opts.rawAccessToken}">Avaa tilauskuitti →</a></p>`,
        ]
      );
      continue;
    }

    if (item.item_type !== "ticket") continue;

    const performanceId = String(item.metadata_json.performanceId);
    const seatId = item.metadata_json.performanceSeatId
      ? String(item.metadata_json.performanceSeatId)
      : null;
    const ticketType = (item.metadata_json.ticketType ?? "standard") as TicketType;
    const attendeeName = String(
      item.metadata_json.attendeeName ?? patron?.full_name ?? "Katsoja"
    );
    const kaikuHash = item.metadata_json.kaikukorttiHash
      ? String(item.metadata_json.kaikukorttiHash)
      : null;
    const kaikuMasked = item.metadata_json.kaikukorttiMasked
      ? String(item.metadata_json.kaikukorttiMasked)
      : null;

    if (seatId) {
      await client.query(
        `UPDATE performance_seats
         SET status = 'sold', lock_token = NULL, lock_expires_at = NULL
         WHERE id = $1 AND performance_id = $2`,
        [seatId, performanceId]
      );
    } else {
      // General admission
      await client.query(
        `UPDATE performances
         SET ga_sold_count = ga_sold_count + $1, ga_locked_count = GREATEST(0, ga_locked_count - $1)
         WHERE id = $2`,
        [item.quantity, performanceId]
      );
    }

    if (ticketType === "kaikukortti") {
      await client.query(
        `UPDATE performances SET kaikukortti_used = kaikukortti_used + $1 WHERE id = $2`,
        [seatId ? 1 : item.quantity, performanceId]
      );
    }

    const issueCount = seatId ? 1 : item.quantity;
    for (let q = 0; q < issueCount; q++) {
      const tid = crypto.randomUUID();
      const qrNonce = crypto.randomBytes(6).toString("hex");
      const isPersonal =
        opts.usedEpassi &&
        !epassiAssigned &&
        ticketType !== "companion" &&
        ticketType !== "kaikukortti" &&
        ticketType !== "comp" &&
        item.unit_price_cents > 0;
      if (isPersonal) epassiAssigned = true;

      await client.query(
        `INSERT INTO tickets (
           id, order_id, order_item_id, theatre_id, performance_id, performance_seat_id,
           ticket_type, attendee_name, is_personal_benefit, kaikukortti_hash, kaikukortti_masked,
           qr_version, qr_nonce, status
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,1,$12,'valid')`,
        [
          tid,
          opts.orderId,
          item.id,
          opts.theatreId,
          performanceId,
          seatId,
          ticketType,
          attendeeName,
          isPersonal,
          kaikuHash,
          kaikuMasked,
          qrNonce,
        ]
      );

      issuedTicketLinks.push({
        id: tid,
        qr: createSignedTicketQr({ tid, pid: performanceId, v: 1, nonce: qrNonce }),
      });
    }
  }

  if (issuedTicketLinks.length > 0 && patron) {
    const portalUrl = `/${opts.locale}/liput/${opts.rawAccessToken}`;
    const firstTicketId = issuedTicketLinks[0].id;
    const pdfUrl = `/api/tickets/${firstTicketId}/pdf?token=${encodeURIComponent(
      opts.rawAccessToken
    )}`;

    await client.query(
      `INSERT INTO mock_messages (channel, recipient, subject, html_body, attachments_meta_json)
       VALUES ('email', $1, $2, $3, $4::jsonb)`,
      [
        patron.email,
        `Lippusi ja kuitti — ${theatreName} (${opts.orderNumber})`,
        `<p>Hei ${patron.full_name},</p><p>Kiitos tilauksestasi! Yhteensä ${formatEur(
          opts.totalCents,
          opts.locale
        )}.</p>${
          tableNumber
            ? `<p><strong>Väliaikatarjoilujen pöytä:</strong> ${tableNumber}</p>`
            : ""
        }<p><a href="${portalUrl}">Avaa liput, QR-koodit ja itsepalvelu →</a></p>`,
        JSON.stringify([{ name: `liput-${opts.orderNumber}.pdf`, href: pdfUrl }]),
      ]
    );

    if (opts.smsRequested && patron.phone) {
      await client.query(
        `INSERT INTO mock_messages (channel, recipient, subject, html_body, attachments_meta_json)
         VALUES ('sms', $1, $2, $3, '[]'::jsonb)`,
        [
          patron.phone,
          `Skene-lippu ${opts.orderNumber}`,
          `Skene (${theatreName}): Liput tilaukselle ${opts.orderNumber} valmiina: ${portalUrl}`,
        ]
      );
    }
  }
}

// Re-export helpers to avoid unused import warnings if referenced externally
export { db, eq, sql, orders, orderItems, tickets, paymentTransactions, performanceSeats, performances, patrons, theatres, vouchers, patronSeasonPasses, mockMessages };
