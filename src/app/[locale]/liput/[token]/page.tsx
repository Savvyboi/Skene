import crypto from "node:crypto";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { eq } from "drizzle-orm";
import QRCode from "qrcode";
import { db } from "@/db/client";
import {
  orders,
  orderItems,
  tickets,
  theatres,
  performances,
  productions,
  venues,
  performanceSeats,
  venueSeats,
  patronSeasonPasses,
} from "@/db/schema";
import { createSignedTicketQr } from "@/lib/tickets/signer";
import type { SupportedLocale } from "@/config/brand";
import { TicketPortalClient } from "@/components/tickets/TicketPortalClient";

export const dynamic = "force-dynamic";

export default async function TicketPortalPage({
  params,
}: {
  params: Promise<{ locale: string; token: string }>;
}) {
  const { locale, token } = await params;
  setRequestLocale(locale);
  const loc = locale as SupportedLocale;

  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  const [order] = await db
    .select()
    .from(orders)
    .where(eq(orders.accessTokenHash, tokenHash));

  if (!order) notFound();

  const [theatre] = await db
    .select()
    .from(theatres)
    .where(eq(theatres.id, order.theatreId));
  if (!theatre) notFound();

  const items = await db
    .select()
    .from(orderItems)
    .where(eq(orderItems.orderId, order.id));

  const orderTickets = await db
    .select()
    .from(tickets)
    .where(eq(tickets.orderId, order.id));

  const hydratedTickets = await Promise.all(
    orderTickets.map(async (t) => {
      const [perf] = await db
        .select()
        .from(performances)
        .where(eq(performances.id, t.performanceId));
      const [prod] = perf
        ? await db
            .select()
            .from(productions)
            .where(eq(productions.id, perf.productionId))
        : [];
      const [venue] = perf
        ? await db.select().from(venues).where(eq(venues.id, perf.venueId))
        : [];

      let seatLabel = "Numeroimaton katsomo";
      if (t.performanceSeatId) {
        const [ps] = await db
          .select({ vs: venueSeats })
          .from(performanceSeats)
          .innerJoin(venueSeats, eq(venueSeats.id, performanceSeats.venueSeatId))
          .where(eq(performanceSeats.id, t.performanceSeatId));
        if (ps) {
          seatLabel = `${ps.vs.section} · Rivi ${ps.vs.rowLabel} · Paikka ${ps.vs.seatNumber}`;
        }
      }

      const qrToken = createSignedTicketQr({
        tid: t.id,
        pid: t.performanceId,
        v: t.qrVersion,
        nonce: t.qrNonce,
      });
      const qrSvg = await QRCode.toString(qrToken, {
        type: "svg",
        margin: 1,
        width: 160,
        color: { dark: "#151412", light: "#FFFFFF" },
      });

      return {
        id: t.id,
        productionTitle: prod ? prod.titleI18n[loc] || prod.titleI18n.fi : "Esitys",
        venueName: venue?.name ?? "Sali",
        startsAtIso: (perf?.startsAt ?? new Date()).toISOString(),
        seatLabel,
        ticketType: t.ticketType,
        attendeeName: t.attendeeName,
        isPersonalBenefit: t.isPersonalBenefit,
        kaikukorttiMasked: t.kaikukorttiMasked,
        qrVersion: t.qrVersion,
        status: t.status,
        qrToken,
        qrSvg,
      };
    })
  );

  // Check if order bought a season pass
  const seasonPasses = items.some((i) => i.itemType === "season_pass")
    ? await db
        .select()
        .from(patronSeasonPasses)
        .where(eq(patronSeasonPasses.patronId, order.patronId))
    : [];

  return (
    <TicketPortalClient
      locale={loc}
      rawToken={token}
      order={{
        id: order.id,
        orderNumber: order.orderNumber,
        status: order.status,
        totalCents: order.totalCents,
        foyerTableNumber: order.foyerTableNumber,
        vatBreakdown: order.vatBreakdownJson,
      }}
      theatre={{
        name: theatre.name,
        businessId: theatre.businessId,
        address: theatre.address,
      }}
      items={items.map((i) => ({
        id: i.id,
        itemType: i.itemType,
        description: i.description,
        quantity: i.quantity,
        unitPriceCents: i.unitPriceCents,
      }))}
      tickets={hydratedTickets}
      seasonPasses={seasonPasses.map((sp) => ({
        code: sp.code,
        remainingCredits: sp.remainingCredits,
      }))}
    />
  );
}
