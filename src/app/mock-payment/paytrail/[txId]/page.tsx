import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { paymentTransactions, orders, orderItems, theatres } from "@/db/schema";
import { formatEur } from "@/lib/vat";
import { MockPaytrailButtons } from "@/components/checkout/MockPaytrailButtons";

export const dynamic = "force-dynamic";

export default async function MockPaytrailGatewayPage({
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
  const items = await db
    .select()
    .from(orderItems)
    .where(eq(orderItems.orderId, tx.orderId));

  if (!order || !theatre) notFound();

  return (
    <main className="mx-auto max-w-2xl px-4 py-10 space-y-6">
      <div className="border border-rule bg-ivory p-6 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-rule pb-4">
          <div>
            <p className="text-xs uppercase tracking-[0.14em] text-graphite">
              Paytrail Shop-in-Shop · Demo-simulaattori
            </p>
            <h1 className="font-serif text-3xl text-ink mt-1">
              Vahvista verkkomaksu
            </h1>
          </div>
          <span className="font-mono text-xs bg-linen border border-rule px-2.5 py-1">
            {order.orderNumber}
          </span>
        </div>

        <div className="bg-linen border border-rule p-4 flex items-baseline justify-between tabular-nums">
          <div className="text-sm text-graphite">
            Saaja: <strong className="text-ink">{theatre.name}</strong> (Sub-merchant{" "}
            <code className="font-mono">{theatre.paytrailMerchantId}</code>)
          </div>
          <div className="font-mono text-2xl font-semibold text-ink">
            {formatEur(tx.amountCents, "fi")}
          </div>
        </div>

        <div className="space-y-1 text-xs text-graphite border-b border-rule pb-4">
          <p className="font-semibold uppercase tracking-wider text-ink">
            Shop-in-Shop -tilityserittely (HMAC-SHA256 allekirjoitettu paluu)
          </p>
          {items.map((item) => (
            <div key={item.id} className="flex justify-between font-mono tabular-nums">
              <span>
                {item.quantity}× {item.description} →{" "}
                {item.paytrailTargetMerchantId}
              </span>
              <span>{formatEur(item.unitPriceCents * item.quantity, "fi")}</span>
            </div>
          ))}
        </div>

        <MockPaytrailButtons txId={tx.id} />
      </div>
    </main>
  );
}
