import "@/db/load-env";
import crypto from "node:crypto";
import { describe, it, expect, afterAll } from "vitest";
import { eq } from "drizzle-orm";
import { db, pool } from "@/db/client";
import { theatres, patrons, orders, auditLogs } from "@/db/schema";
import { anonymizePatronRecord } from "@/lib/gdpr";

describe("GDPR Right-to-Erasure vs Finnish Kirjanpitolaki Retention", () => {
  afterAll(async () => {
    await pool.end();
  });

  it("scrubs patron PII while preserving accounting order totals and writing an audit log", async () => {
    const [kp] = await db
      .select()
      .from(theatres)
      .where(eq(theatres.slug, "kansallispaja"));

    const [patron] = await db
      .insert(patrons)
      .values({
        theatreId: kp.id,
        fullName: "Testi Anonymisoitava",
        email: `gdpr-test-${Date.now()}@esimerkki.example`,
        phone: "+358409998888",
        staffNotes: "Salainen huomio",
        tags: ["Testi"],
      })
      .returning();

    const [order] = await db
      .insert(orders)
      .values({
        orderNumber: `SKN-GDPR-${Date.now()}`,
        theatreId: kp.id,
        patronId: patron.id,
        accessTokenHash: crypto.randomBytes(16).toString("hex"),
        channel: "web",
        status: "paid",
        subtotalCents: 3600,
        coopFeeCents: 150,
        discountCents: 0,
        totalCents: 3750,
        vatBreakdownJson: [
          {
            vatRateBps: 1350,
            vatPercentLabel: "13,5 %",
            grossCents: 3600,
            netCents: 3172,
            vatCents: 428,
          },
        ],
      })
      .returning();

    const res = await anonymizePatronRecord(kp.id, patron.id, {
      userId: "demo-user-kp-admin",
      role: "theatre_admin",
    });
    expect(res.ok).toBe(true);

    const [scrubbed] = await db
      .select()
      .from(patrons)
      .where(eq(patrons.id, patron.id));
    expect(scrubbed.fullName).toBe("Poistettu asiakas");
    expect(scrubbed.email).toContain("@anonymized.invalid");
    expect(scrubbed.phone).toBeNull();
    expect(scrubbed.staffNotes).toBeNull();
    expect(scrubbed.anonymizedAt).not.toBeNull();

    const [preservedOrder] = await db
      .select()
      .from(orders)
      .where(eq(orders.id, order.id));
    expect(preservedOrder.totalCents).toBe(3750);

    const logs = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.targetId, patron.id));
    expect(logs.some((l) => l.action === "PATRON_GDPR_ANONYMIZED")).toBe(true);
  });
});
