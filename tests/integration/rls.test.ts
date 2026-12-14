import "@/db/load-env";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { eq } from "drizzle-orm";
import { db, pool, withTenantDb } from "@/db/client";
import { theatres, patrons, orders } from "@/db/schema";

describe("Multi-Tenant PostgreSQL RLS Isolation", () => {
  let kpId = "";
  let ssId = "";

  beforeAll(async () => {
    const [kp] = await db
      .select()
      .from(theatres)
      .where(eq(theatres.slug, "kansallispaja"));
    const [ss] = await db
      .select()
      .from(theatres)
      .where(eq(theatres.slug, "svenska-scenen-abo"));
    kpId = kp.id;
    ssId = ss.id;
  });

  afterAll(async () => {
    await pool.end();
  });

  it("prevents Theatre A session from reading Theatre B patrons or orders even without WHERE filter", async () => {
    const ssPatronsFromSuper = await db
      .select()
      .from(patrons)
      .where(eq(patrons.theatreId, ssId));
    expect(ssPatronsFromSuper.length).toBeGreaterThan(0);

    const kpScopedViewOfSsPatrons = await withTenantDb(kpId, async (tx) => {
      return tx.select().from(patrons).where(eq(patrons.theatreId, ssId));
    });
    expect(kpScopedViewOfSsPatrons).toHaveLength(0);

    const kpScopedOrders = await withTenantDb(kpId, async (tx) => {
      return tx.select().from(orders);
    });
    expect(kpScopedOrders.every((o) => o.theatreId === kpId)).toBe(true);
  });
});
