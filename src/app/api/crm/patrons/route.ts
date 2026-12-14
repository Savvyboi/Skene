import { NextResponse } from "next/server";
import { desc, sql } from "drizzle-orm";
import { requireTheatreRole, AuthorizationError } from "@/lib/auth";
import { withTenantDb } from "@/db/client";
import { patrons, orders } from "@/db/schema";

export async function GET() {
  try {
    const ctx = await requireTheatreRole([
      "coop_admin",
      "theatre_admin",
      "box_office",
    ]);
    const theatreId = ctx.activeTheatre.theatreId;
    const hideStaffNotes = ctx.activeTheatre.role === "coop_admin";

    const rows = await withTenantDb(theatreId, async (tx) => {
      const pList = await tx
        .select()
        .from(patrons)
        .orderBy(desc(patrons.createdAt));

      const stats = await tx
        .select({
          patronId: orders.patronId,
          orderCount: sql<number>`COUNT(*) FILTER (WHERE ${orders.status} = 'paid')::int`,
          lifetimeSpendCents: sql<number>`COALESCE(SUM(${orders.totalCents}) FILTER (WHERE ${orders.status} = 'paid'), 0)::int`,
        })
        .from(orders)
        .groupBy(orders.patronId);
      const statMap = new Map(stats.map((s) => [s.patronId, s]));

      return pList.map((p) => ({
        ...p,
        staffNotes: hideStaffNotes ? null : p.staffNotes,
        orderCount: statMap.get(p.id)?.orderCount ?? 0,
        lifetimeSpendCents: statMap.get(p.id)?.lifetimeSpendCents ?? 0,
      }));
    });

    return NextResponse.json({ patrons: rows });
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: "Error" }, { status: 400 });
  }
}
