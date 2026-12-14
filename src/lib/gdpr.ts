import { and, eq } from "drizzle-orm";
import { withTenantDb } from "@/db/client";
import { patrons, orders, orderItems, tickets } from "@/db/schema";
import { recordAuditLog } from "./audit";

export async function exportPatronGdprData(
  theatreId: string,
  patronId: string,
  actor: { userId: string; role: string; ip?: string | null }
) {
  const payload = await withTenantDb(theatreId, async (tx) => {
    const [patron] = await tx
      .select()
      .from(patrons)
      .where(and(eq(patrons.id, patronId), eq(patrons.theatreId, theatreId)));

    if (!patron) return null;

    const patronOrders = await tx
      .select()
      .from(orders)
      .where(and(eq(orders.patronId, patron.id), eq(orders.theatreId, theatreId)));

    const patronTickets = await tx
      .select()
      .from(tickets)
      .where(eq(tickets.theatreId, theatreId));

    const orderIds = new Set(patronOrders.map((o) => o.id));
    const filteredTickets = patronTickets.filter((t) => orderIds.has(t.orderId));

    const items = await tx
      .select()
      .from(orderItems)
      .where(eq(orderItems.theatreId, theatreId));
    const filteredItems = items.filter((i) => orderIds.has(i.orderId));

    return {
      exportedAt: new Date().toISOString(),
      legalBasis: "EU GDPR Art. 15 & Art. 20 (Data Portability)",
      patron: {
        id: patron.id,
        fullName: patron.fullName,
        email: patron.email,
        phone: patron.phone,
        preferredLocale: patron.preferredLocale,
        marketingTheatreOptIn: patron.marketingTheatreOptIn,
        marketingCoopOptIn: patron.marketingCoopOptIn,
        consentUpdatedAt: patron.consentUpdatedAt,
        consentPolicyVersion: patron.consentPolicyVersion,
        accessibilityNotes: patron.accessibilityNotes,
        tags: patron.tags,
        createdAt: patron.createdAt,
      },
      orders: patronOrders.map((o) => ({
        orderNumber: o.orderNumber,
        status: o.status,
        totalCents: o.totalCents,
        vatBreakdown: o.vatBreakdownJson,
        createdAt: o.createdAt,
        items: filteredItems
          .filter((i) => i.orderId === o.id)
          .map((i) => ({
            itemType: i.itemType,
            description: i.description,
            quantity: i.quantity,
            unitPriceCents: i.unitPriceCents,
          })),
      })),
      tickets: filteredTickets.map((t) => ({
        id: t.id,
        ticketType: t.ticketType,
        attendeeName: t.attendeeName,
        status: t.status,
      })),
    };
  });

  if (payload) {
    await recordAuditLog({
      theatreId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "PATRON_GDPR_EXPORTED",
      targetType: "patron",
      targetId: patronId,
      ip: actor.ip,
    });
  }

  return payload;
}

/**
 * Right-to-Erasure (GDPR Art. 17) while honoring Finnish Accounting Act (Kirjanpitolaki 6 years):
 * scrubs all patron PII in place without deleting immutable financial order/VAT rows.
 */
export async function anonymizePatronRecord(
  theatreId: string,
  patronId: string,
  actor: { userId: string; role: string; ip?: string | null }
): Promise<{ ok: boolean; alreadyAnonymized?: boolean }> {
  const result = await withTenantDb(theatreId, async (tx) => {
    const [patron] = await tx
      .select()
      .from(patrons)
      .where(and(eq(patrons.id, patronId), eq(patrons.theatreId, theatreId)));

    if (!patron) return { ok: false };
    if (patron.anonymizedAt) return { ok: true, alreadyAnonymized: true };

    await tx
      .update(patrons)
      .set({
        fullName: "Poistettu asiakas",
        email: `deleted-${patron.id}@anonymized.invalid`,
        phone: null,
        accessibilityNotes: null,
        staffNotes: null,
        marketingTheatreOptIn: false,
        marketingCoopOptIn: false,
        tags: [],
        anonymizedAt: new Date(),
      })
      .where(and(eq(patrons.id, patron.id), eq(patrons.theatreId, theatreId)));

    // Also scrub attendeeName on patron's tickets while keeping accounting items intact
    const patronOrders = await tx
      .select({ id: orders.id })
      .from(orders)
      .where(and(eq(orders.patronId, patron.id), eq(orders.theatreId, theatreId)));

    for (const o of patronOrders) {
      await tx
        .update(tickets)
        .set({ attendeeName: "Poistettu asiakas" })
        .where(and(eq(tickets.orderId, o.id), eq(tickets.theatreId, theatreId)));
    }

    return { ok: true, alreadyAnonymized: false };
  });

  if (result.ok && !result.alreadyAnonymized) {
    await recordAuditLog({
      theatreId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "PATRON_GDPR_ANONYMIZED",
      targetType: "patron",
      targetId: patronId,
      metadata: { kirjanpitolakiPreserved: true },
      ip: actor.ip,
    });
  }

  return result;
}
