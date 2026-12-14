import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { orders, tickets } from "@/db/schema";
import { createSignedTicketQr } from "@/lib/tickets/signer";
import { recordAuditLog } from "@/lib/audit";

const schema = z.object({
  token: z.string().min(8),
  attendeeName: z.string().min(2).max(120),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Anna uuden katsojan nimi." },
      { status: 400 }
    );
  }

  const tokenHash = crypto
    .createHash("sha256")
    .update(parsed.data.token)
    .digest("hex");

  const [ticket] = await db.select().from(tickets).where(eq(tickets.id, id));
  if (!ticket) {
    return NextResponse.json({ error: "Lippua ei löytynyt." }, { status: 404 });
  }

  const [order] = await db
    .select()
    .from(orders)
    .where(eq(orders.id, ticket.orderId));
  if (!order || order.accessTokenHash !== tokenHash) {
    return NextResponse.json({ error: "Ei käyttöoikeutta." }, { status: 403 });
  }

  if (ticket.isPersonalBenefit || ticket.ticketType === "kaikukortti") {
    return NextResponse.json(
      {
        error:
          "Epassi-kulttuuriedulla tai Kaikukortilla lunastettu lippu on henkilökohtainen eikä sitä voi siirtää.",
      },
      { status: 403 }
    );
  }

  if (ticket.status !== "valid") {
    return NextResponse.json(
      { error: "Vain käyttämätön lippu voidaan siirtää." },
      { status: 409 }
    );
  }

  const nextVersion = ticket.qrVersion + 1;
  const nextNonce = crypto.randomBytes(6).toString("hex");

  const [updated] = await db
    .update(tickets)
    .set({
      attendeeName: parsed.data.attendeeName.trim(),
      qrVersion: nextVersion,
      qrNonce: nextNonce,
    })
    .where(eq(tickets.id, ticket.id))
    .returning();

  await recordAuditLog({
    theatreId: ticket.theatreId,
    actorRole: "patron",
    action: "TICKET_TRANSFERRED_QR_ROTATED",
    targetType: "ticket",
    targetId: ticket.id,
    metadata: { newQrVersion: nextVersion },
    ip: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
  });

  const newQrToken = createSignedTicketQr({
    tid: updated.id,
    pid: updated.performanceId,
    v: updated.qrVersion,
    nonce: updated.qrNonce,
  });

  return NextResponse.json({
    attendeeName: updated.attendeeName,
    qrVersion: updated.qrVersion,
    qrToken: newQrToken,
  });
}
