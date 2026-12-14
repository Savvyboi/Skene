import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import {
  tickets,
  orders,
  orderItems,
  theatres,
  performances,
  productions,
  venues,
  performanceSeats,
  venueSeats,
} from "@/db/schema";
import { createSignedTicketQr } from "@/lib/tickets/signer";
import { generateTicketsPdfBuffer } from "@/lib/tickets/pdf";

export const runtime = "nodejs";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const rawToken = req.nextUrl.searchParams.get("token");
  if (!rawToken) {
    return NextResponse.json({ error: "Missing access token" }, { status: 401 });
  }

  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");

  const [ticket] = await db.select().from(tickets).where(eq(tickets.id, id));
  if (!ticket) {
    return NextResponse.json({ error: "Ticket not found" }, { status: 404 });
  }

  const [order] = await db
    .select()
    .from(orders)
    .where(eq(orders.id, ticket.orderId));

  if (!order || order.accessTokenHash !== tokenHash) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const [theatre] = await db
    .select()
    .from(theatres)
    .where(eq(theatres.id, order.theatreId));
  if (!theatre) {
    return NextResponse.json({ error: "Theatre not found" }, { status: 404 });
  }

  const orderTickets = await db
    .select()
    .from(tickets)
    .where(eq(tickets.orderId, order.id));

  const items = await db
    .select()
    .from(orderItems)
    .where(eq(orderItems.orderId, order.id));

  const pdfTickets = await Promise.all(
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

      return {
        id: t.id,
        productionTitle: prod?.titleI18n.fi ?? "Esitys",
        venueName: venue?.name ?? "Näyttämö",
        startsAtIso: perf?.startsAt.toISOString() ?? new Date().toISOString(),
        seatLabel,
        ticketTypeLabel: t.ticketType,
        attendeeName: t.attendeeName,
        isPersonalBenefit: t.isPersonalBenefit,
        signedQrToken: createSignedTicketQr({
          tid: t.id,
          pid: t.performanceId,
          v: t.qrVersion,
          nonce: t.qrNonce,
        }),
      };
    })
  );

  const cateringLines = items
    .filter((i) => i.itemType === "catering")
    .map((i) => ({
      description: i.description,
      quantity: i.quantity,
      unitPriceCents: i.unitPriceCents,
    }));

  const pdfBuffer = await generateTicketsPdfBuffer({
    orderNumber: order.orderNumber,
    theatreName: theatre.name,
    theatreBusinessId: theatre.businessId,
    theatreAddress: theatre.address,
    foyerTableNumber: order.foyerTableNumber,
    paidAtIso: (order.paidAt ?? order.createdAt).toISOString(),
    totalCents: order.totalCents,
    vatBreakdown: order.vatBreakdownJson,
    tickets: pdfTickets,
    cateringLines,
  });

  return new NextResponse(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="liput-${order.orderNumber}.pdf"`,
    },
  });
}
