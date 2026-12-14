import Link from "next/link";
import { desc, eq, sql } from "drizzle-orm";
import { setRequestLocale } from "next-intl/server";
import { requireCrmPageContext } from "@/lib/auth";
import { withTenantDb } from "@/db/client";
import {
  orders,
  orderItems,
  performances,
  performanceSeats,
  productions,
  venues,
  patrons,
} from "@/db/schema";
import { BRAND_CONFIG, type SupportedLocale } from "@/config/brand";
import { formatEur } from "@/lib/vat";

export const dynamic = "force-dynamic";

export default async function CrmDashboardPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const loc = locale as SupportedLocale;
  const ctx = await requireCrmPageContext(locale, [
    "coop_admin",
    "theatre_admin",
    "box_office",
  ]);
  const theatreId = ctx.activeTheatre.theatreId;

  const data = await withTenantDb(theatreId, async (tx) => {
    const perfRows = await tx
      .select({
        perf: performances,
        prodTitle: productions.titleI18n,
        venueName: venues.name,
        seatingType: venues.seatingType,
      })
      .from(performances)
      .innerJoin(productions, eq(productions.id, performances.productionId))
      .innerJoin(venues, eq(venues.id, performances.venueId))
      .orderBy(performances.startsAt);

    const seatStats = await tx
      .select({
        performanceId: performanceSeats.performanceId,
        total: sql<number>`COUNT(*)::int`,
        soldOrHold: sql<number>`COUNT(*) FILTER (WHERE ${performanceSeats.status} IN ('sold', 'house_hold'))::int`,
      })
      .from(performanceSeats)
      .groupBy(performanceSeats.performanceId);
    const statMap = new Map(seatStats.map((s) => [s.performanceId, s]));

    const paidOrders = await tx
      .select({
        order: orders,
        patronName: patrons.fullName,
      })
      .from(orders)
      .innerJoin(patrons, eq(patrons.id, orders.patronId))
      .where(eq(orders.status, "paid"))
      .orderBy(desc(orders.createdAt))
      .limit(8);

    const [revRow] = await tx
      .select({
        grossCents: sql<number>`COALESCE(SUM(${orders.totalCents}), 0)::int`,
        orderCount: sql<number>`COUNT(*)::int`,
      })
      .from(orders)
      .where(eq(orders.status, "paid"));

    const [catRow] = await tx
      .select({
        qty: sql<number>`COALESCE(SUM(${orderItems.quantity}), 0)::int`,
      })
      .from(orderItems)
      .where(eq(orderItems.itemType, "catering"));

    return { perfRows, statMap, paidOrders, revRow, catRow };
  });

  // Compute aggregate occupancy
  let totalCap = 0;
  let totalTaken = 0;
  const occupancyList = data.perfRows.map((row) => {
    const isGA = row.seatingType === "general_admission";
    const st = data.statMap.get(row.perf.id);
    const cap = isGA ? row.perf.gaCapacity : st?.total ?? 0;
    const sold = isGA ? row.perf.gaSoldCount : st?.soldOrHold ?? 0;
    totalCap += cap;
    totalTaken += sold;
    const pct = cap > 0 ? Math.round((sold / cap) * 100) : 0;
    return {
      id: row.perf.id,
      title: row.prodTitle[loc] || row.prodTitle.fi,
      venueName: row.venueName,
      startsAt: row.perf.startsAt,
      cap,
      sold,
      pct,
    };
  });

  const avgOccupancy = totalCap > 0 ? Math.round((totalTaken / totalCap) * 100) : 0;
  const orderCount = data.revRow?.orderCount ?? 0;
  const savedFeesCents =
    orderCount *
    (BRAND_CONFIG.commercialComparisonFeeCents - BRAND_CONFIG.coopFeeCents);

  return (
    <main className="space-y-8">
      <div className="border-b border-rule pb-4 flex flex-wrap items-baseline justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.14em] text-graphite">
            {ctx.activeTheatre.theatreName}
          </p>
          <h1 className="font-serif text-3xl sm:text-4xl font-normal text-ink mt-1">
            Teatteristudion yleiskuva
          </h1>
        </div>
        <Link
          href={`/${loc}/crm/lippukassa`}
          className="bg-burgundy hover:bg-burgundy-hover text-ivory px-4 py-2 text-xs font-medium"
        >
          Avaa lippukassa →
        </Link>
      </div>

      {/* KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        <div className="border border-rule bg-ivory p-4">
          <p className="text-[11px] uppercase tracking-wider text-graphite">
            Näytökset
          </p>
          <p className="font-mono text-2xl font-medium text-ink mt-1 tabular-nums">
            {occupancyList.length}
          </p>
        </div>
        <div className="border border-rule bg-ivory p-4">
          <p className="text-[11px] uppercase tracking-wider text-graphite">
            Täyttöaste
          </p>
          <p className="font-mono text-2xl font-medium text-ink mt-1 tabular-nums">
            {avgOccupancy} %
          </p>
        </div>
        <div className="border border-rule bg-ivory p-4">
          <p className="text-[11px] uppercase tracking-wider text-graphite">
            Bruttomyynti
          </p>
          <p className="font-mono text-2xl font-medium text-ink mt-1 tabular-nums">
            {formatEur(data.revRow?.grossCents ?? 0, loc)}
          </p>
        </div>
        <div className="border border-rule bg-ivory p-4">
          <p className="text-[11px] uppercase tracking-wider text-graphite">
            Säästetty palvelumaksu
          </p>
          <p className="font-mono text-2xl font-medium text-seat-available mt-1 tabular-nums">
            {formatEur(savedFeesCents, loc)}
          </p>
        </div>
        <div className="border border-rule bg-ivory p-4">
          <p className="text-[11px] uppercase tracking-wider text-graphite">
            Väliaikatarjoilut
          </p>
          <p className="font-mono text-2xl font-medium text-ink mt-1 tabular-nums">
            {data.catRow?.qty ?? 0} kpl
          </p>
        </div>
      </section>

      {/* Live Occupancy Bars */}
      <section className="space-y-3">
        <h2 className="font-serif text-2xl text-ink border-b border-rule pb-2">
          Näytösten täyttöaste
        </h2>
        <div className="border border-rule bg-ivory divide-y divide-rule">
          {occupancyList.map((item) => (
            <div key={item.id} className="p-4 space-y-2">
              <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                <div>
                  <span className="font-serif text-lg text-ink">{item.title}</span>
                  <span className="ml-2 text-xs text-graphite">
                    {item.venueName} ·{" "}
                    {new Intl.DateTimeFormat("fi-FI", {
                      dateStyle: "short",
                      timeStyle: "short",
                      timeZone: "Europe/Helsinki",
                    }).format(item.startsAt)}
                  </span>
                </div>
                <span className="font-mono text-xs tabular-nums text-ink">
                  {item.sold} / {item.cap} ({item.pct} %)
                </span>
              </div>
              <div className="h-2 bg-linen w-full overflow-hidden">
                <div
                  className="h-full bg-burgundy transition-all"
                  style={{ width: `${item.pct}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Recent Orders */}
      <section className="space-y-3">
        <h2 className="font-serif text-2xl text-ink border-b border-rule pb-2">
          Viimeisimmät maksetut tilaukset
        </h2>
        <div className="skene-table-wrap">
          <table className="skene-table skene-table-stack">
            <thead>
              <tr>
                <th scope="col">Tilaus</th>
                <th scope="col">Asiakas</th>
                <th scope="col">Kanava</th>
                <th scope="col">Summa</th>
              </tr>
            </thead>
            <tbody>
              {data.paidOrders.map(({ order, patronName }) => (
                <tr key={order.id}>
                  <th scope="row" className="font-mono text-xs font-medium">
                    {order.orderNumber}
                  </th>
                  <td data-label="Asiakas">{patronName}</td>
                  <td data-label="Kanava" className="font-mono text-xs">
                    {order.channel}
                  </td>
                  <td data-label="Summa" className="font-mono tabular-nums">
                    {formatEur(order.totalCents, loc)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
