import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { paymentTransactions, orders, theatres } from "@/db/schema";
import { formatEur } from "@/lib/vat";
import { MockEpassiButtons } from "@/components/checkout/MockEpassiButtons";

export const dynamic = "force-dynamic";

export default async function MockEpassiGatewayPage({
  params,
}: {
  params: Promise<{ txId: string }>;
}) {
  const { txId } = await params;

  const [tx] = await db
    .select()
    .from(paymentTransactions)
    .where(eq(paymentTransactions.id, txId));
  if (!tx) notFound();

  const [order] = await db
    .select()
    .from(orders)
    .where(eq(orders.id, tx.orderId));
  const [theatre] = await db
    .select()
    .from(theatres)
    .where(eq(theatres.id, tx.theatreId));

  if (!order || !theatre) notFound();

  const remainingAfterEpassi = Math.max(0, order.totalCents - tx.amountCents);

  return (
    <main className="mx-auto max-w-xl px-4 py-10">
      <div className="border border-rule bg-ivory p-6 sm:p-8 space-y-6">
        <div className="border-b border-rule pb-4">
          <p className="text-xs uppercase tracking-[0.14em] text-graphite">
            Epassi Kulttuurietu · Demo-simulaattori
          </p>
          <h1 className="font-serif text-3xl text-ink mt-1">
            Veloita henkilökohtainen kulttuurietu
          </h1>
        </div>

        <div className="border border-rule bg-linen p-4 space-y-2 text-sm">
          <div className="flex justify-between">
            <span className="text-graphite">Kohde:</span>
            <span className="font-medium text-ink">{theatre.name}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-graphite">Tilaus:</span>
            <span className="font-mono">{order.orderNumber}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-graphite">Epassi-saldo (demo):</span>
            <span className="font-mono text-seat-available font-medium">
              140,00 €
            </span>
          </div>
          <div className="flex justify-between border-t border-rule pt-2 text-base">
            <span className="font-medium">Epassi-veloitus (1 oma lippu):</span>
            <span className="font-mono font-semibold text-ink tabular-nums">
              {formatEur(tx.amountCents, "fi")}
            </span>
          </div>
          {remainingAfterEpassi > 0 && (
            <p className="text-xs text-graphite pt-1">
              Tämän jälkeen sinut ohjataan maksamaan loput{" "}
              <strong className="font-mono text-ink">
                {formatEur(remainingAfterEpassi, "fi")}
              </strong>{" "}
              (lisäliput / tarjoilut / maksu) Paytrailin kautta.
            </p>
          )}
        </div>

        <p className="text-xs text-graphite bg-paper border border-rule p-3">
          Verohallinnon säännön mukaan Epassilla maksettava lippu merkitään
          henkilökohtaiseksi edunsaajan lipuksi, eikä sitä voi siirtää toiselle
          henkilölle jälkikäteen.
        </p>

        <MockEpassiButtons txId={tx.id} />
      </div>
    </main>
  );
}
