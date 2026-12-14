import { eq, sql } from "drizzle-orm";
import { setRequestLocale } from "next-intl/server";
import { requireCrmPageContext } from "@/lib/auth";
import { withTenantDb } from "@/db/client";
import {
  orders,
  orderItems,
  paymentTransactions,
  tickets,
} from "@/db/schema";
import { aggregateVatBreakdown, formatEur } from "@/lib/vat";
import type { SupportedLocale } from "@/config/brand";

export const dynamic = "force-dynamic";

export default async function CrmReportsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const loc = locale as SupportedLocale;
  const ctx = await requireCrmPageContext(locale, ["coop_admin", "theatre_admin"]);
  const theatreId = ctx.activeTheatre.theatreId;

  const data = await withTenantDb(theatreId, async (tx) => {
    const items = await tx
      .select({
        item: orderItems,
        orderStatus: orders.status,
      })
      .from(orderItems)
      .innerJoin(orders, eq(orders.id, orderItems.orderId))
      .where(eq(orders.status, "paid"));

    const txRows = await tx
      .select({
        provider: paymentTransactions.provider,
        totalCents: sql<number>`COALESCE(SUM(${paymentTransactions.amountCents}), 0)::int`,
        txCount: sql<number>`COUNT(*)::int`,
      })
      .from(paymentTransactions)
      .where(eq(paymentTransactions.status, "paid"))
      .groupBy(paymentTransactions.provider);

    const [kaikuRow] = await tx
      .select({
        count: sql<number>`COUNT(*)::int`,
      })
      .from(tickets)
      .where(eq(tickets.ticketType, "kaikukortti"));

    return { items, txRows, kaikuCount: kaikuRow?.count ?? 0 };
  });

  const vatBuckets = aggregateVatBreakdown(
    data.items.map(({ item }) => ({
      quantity: item.quantity,
      unitPriceCents: item.unitPriceCents,
      vatRateBps: item.vatRateBps,
    }))
  );

  // Paytrail Shop-in-Shop sub-merchant settlement aggregation
  const settlementByMerchant = new Map<
    string,
    { merchantId: string; grossCents: number }
  >();
  for (const { item } of data.items) {
    const existing = settlementByMerchant.get(item.paytrailTargetMerchantId) ?? {
      merchantId: item.paytrailTargetMerchantId,
      grossCents: 0,
    };
    existing.grossCents += item.quantity * item.unitPriceCents;
    settlementByMerchant.set(item.paytrailTargetMerchantId, existing);
  }

  return (
    <main className="space-y-8">
      <div className="border-b border-rule pb-4 flex flex-wrap items-baseline justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.14em] text-graphite">
            {ctx.activeTheatre.theatreName} · Kirjanpitolain mukainen erittely
          </p>
          <h1 className="font-serif text-3xl text-ink mt-1">
            Talous-, ALV- &amp; Shop-in-Shop -tilitysraportti
          </h1>
        </div>
        <a
          href="/api/crm/reports/export"
          download
          className="bg-ink hover:bg-burgundy text-ivory px-4 py-2 text-xs font-medium"
        >
          Lataa kirjanpito-CSV ↓
        </a>
      </div>

      {/* 2026 Finnish VAT Breakdown */}
      <section className="space-y-3">
        <h2 className="font-serif text-2xl text-ink">
          ALV-kannoittainen yhteenveto (2026)
        </h2>
        <div className="skene-table-wrap">
          <table className="skene-table skene-table-stack">
            <thead>
              <tr>
                <th scope="col">ALV-kanta</th>
                <th scope="col">Veroton</th>
                <th scope="col">ALV</th>
                <th scope="col">Brutto</th>
              </tr>
            </thead>
            <tbody>
              {vatBuckets.map((b) => (
                <tr key={b.vatRateBps}>
                  <th scope="row" className="font-mono">
                    {b.vatPercentLabel}
                  </th>
                  <td data-label="Veroton" className="font-mono tabular-nums">
                    {formatEur(b.netCents, loc)}
                  </td>
                  <td data-label="ALV" className="font-mono tabular-nums">
                    {formatEur(b.vatCents, loc)}
                  </td>
                  <td data-label="Brutto" className="font-mono font-semibold tabular-nums">
                    {formatEur(b.grossCents, loc)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Payment Channels & Kaikukortti */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="space-y-3">
          <h2 className="font-serif text-2xl text-ink">Maksutavoittain</h2>
          <div className="border border-rule bg-ivory divide-y divide-rule text-sm">
            {data.txRows.map((row) => (
              <div key={row.provider} className="px-4 py-3 flex justify-between tabular-nums">
                <span className="font-mono text-xs uppercase">
                  {row.provider} ({row.txCount} kpl)
                </span>
                <span className="font-mono font-medium">
                  {formatEur(row.totalCents, loc)}
                </span>
              </div>
            ))}
            <div className="px-4 py-3 flex justify-between bg-linen text-xs">
              <span>Lunastetut Kaikukortti-liput (0 €)</span>
              <span className="font-mono font-semibold">{data.kaikuCount} kpl</span>
            </div>
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="font-serif text-2xl text-ink">
            Paytrail Shop-in-Shop -tilitysjako
          </h2>
          <div className="border border-rule bg-ivory divide-y divide-rule text-sm">
            {Array.from(settlementByMerchant.values()).map((s) => (
              <div key={s.merchantId} className="px-4 py-3 flex justify-between tabular-nums">
                <span className="font-mono text-xs">
                  Kauppiastunnus {s.merchantId}
                </span>
                <span className="font-mono font-semibold">
                  {formatEur(s.grossCents, loc)}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
