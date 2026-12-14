import { eq } from "drizzle-orm";
import { setRequestLocale } from "next-intl/server";
import { requireCrmPageContext } from "@/lib/auth";
import { withTenantDb } from "@/db/client";
import { orders, orderItems, patrons } from "@/db/schema";
import { PrintKitchenButton } from "@/components/crm/PrintKitchenButton";

export const dynamic = "force-dynamic";

export default async function CrmCateringPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const ctx = await requireCrmPageContext(locale, [
    "coop_admin",
    "theatre_admin",
    "box_office",
  ]);
  const theatreId = ctx.activeTheatre.theatreId;

  const { totals, tableRoster } = await withTenantDb(theatreId, async (tx) => {
    const rows = await tx
      .select({
        item: orderItems,
        orderNumber: orders.orderNumber,
        foyerTable: orders.foyerTableNumber,
        patronName: patrons.fullName,
      })
      .from(orderItems)
      .innerJoin(orders, eq(orders.id, orderItems.orderId))
      .innerJoin(patrons, eq(patrons.id, orders.patronId))
      .where(eq(orderItems.itemType, "catering"));

    const summaryMap = new Map<
      string,
      { description: string; qty: number; tags: string[] }
    >();
    const rosterMap = new Map<
      string,
      { table: string; orderNumber: string; patronName: string; items: string[] }
    >();

    for (const r of rows) {
      const existing = summaryMap.get(r.item.description) ?? {
        description: r.item.description,
        qty: 0,
        tags: (r.item.metadataJson.dietaryTags as string[]) ?? [],
      };
      existing.qty += r.item.quantity;
      summaryMap.set(r.item.description, existing);

      const tblKey = r.orderNumber;
      const roster = rosterMap.get(tblKey) ?? {
        table: r.foyerTable ?? "Lämpiö",
        orderNumber: r.orderNumber,
        patronName: r.patronName,
        items: [],
      };
      roster.items.push(`${r.item.quantity}× ${r.item.description}`);
      rosterMap.set(tblKey, roster);
    }

    return {
      totals: Array.from(summaryMap.values()),
      tableRoster: Array.from(rosterMap.values()),
    };
  });

  return (
    <main className="space-y-8">
      <div className="border-b border-rule pb-4 flex flex-wrap items-baseline justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.14em] text-graphite">
            {ctx.activeTheatre.theatreName} · Kahvila &amp; keittiö
          </p>
          <h1 className="font-serif text-3xl text-ink mt-1">
            Väliaikatarjoilujen keittiö- ja pöytälista
          </h1>
        </div>
        <PrintKitchenButton />
      </div>

      <section className="space-y-3">
        <h2 className="font-serif text-2xl text-ink">Yhteenveto keittiölle</h2>
        <div className="border border-rule bg-ivory divide-y divide-rule">
          {totals.length === 0 ? (
            <p className="p-4 text-sm text-graphite">Ei ennakkotilattuja tarjoiluja.</p>
          ) : (
            totals.map((t) => (
              <div
                key={t.description}
                className="px-4 py-3 flex items-center justify-between text-sm"
              >
                <div>
                  <span className="font-medium text-ink">{t.description}</span>
                  {t.tags.length > 0 && (
                    <span className="ml-2 text-xs font-mono text-graphite">
                      [{t.tags.join(", ")}]
                    </span>
                  )}
                </div>
                <span className="font-mono text-lg font-semibold tabular-nums">
                  {t.qty} kpl
                </span>
              </div>
            ))
          )}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="font-serif text-2xl text-ink">Pöytäkohtainen lämpiölista</h2>
        <div className="skene-table-wrap">
          <table className="skene-table skene-table-stack">
            <thead>
              <tr>
                <th scope="col">Pöytä</th>
                <th scope="col">Tilaus</th>
                <th scope="col">Katsoja</th>
                <th scope="col">Tarjoilut</th>
              </tr>
            </thead>
            <tbody>
              {tableRoster.map((row) => (
                <tr key={row.orderNumber}>
                  <th scope="row" className="font-mono font-semibold">
                    {row.table}
                  </th>
                  <td data-label="Tilaus" className="font-mono text-xs">
                    {row.orderNumber}
                  </td>
                  <td data-label="Katsoja">{row.patronName}</td>
                  <td data-label="Tarjoilut">{row.items.join(", ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
