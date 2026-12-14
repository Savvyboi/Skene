"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { formatEur } from "@/lib/vat";
import type { SupportedLocale } from "@/config/brand";

interface ProductItem {
  id: string;
  slug: string;
  name: string;
  description: string;
  totalCredits: number;
  priceCents: number;
  vatRateBps: number;
  validDays: number;
  theatreName: string;
  accentColor: string;
}

export function SeasonPassClient({
  locale,
  products,
}: {
  locale: SupportedLocale;
  products: ProductItem[];
}) {
  const router = useRouter();
  const [selectedProduct, setSelectedProduct] = useState<ProductItem | null>(
    products[0] ?? null
  );
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleBuy(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedProduct) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/season-passes/purchase", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: selectedProduct.id,
          fullName,
          email,
          locale,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Tilaus epäonnistui");
        setSubmitting(false);
        return;
      }
      router.push(data.redirectUrl);
    } catch {
      setError("Verkkovirhe");
      setSubmitting(false);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
      <div className="lg:col-span-7 space-y-4">
        {products.map((p) => {
          const active = selectedProduct?.id === p.id;
          return (
            <div
              key={p.id}
              className={`border p-5 bg-ivory transition-colors ${
                active ? "border-burgundy" : "border-rule"
              }`}
              style={{ borderLeft: `4px solid ${p.accentColor}` }}
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs uppercase tracking-wider text-graphite">
                    {p.theatreName}
                  </p>
                  <h2 className="font-serif text-2xl text-ink mt-0.5">{p.name}</h2>
                </div>
                <span className="font-mono text-lg font-medium tabular-nums text-ink">
                  {formatEur(p.priceCents, locale)}
                </span>
              </div>
              <p className="text-sm text-graphite mt-2">{p.description}</p>
              <div className="mt-4 flex items-center justify-between text-xs text-graphite">
                <span className="font-mono">
                  {p.totalCredits} lippua · voimassa {p.validDays} vrk · ALV 13,5 %
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedProduct(p)}
                  className={`px-3 py-1.5 border font-medium cursor-pointer ${
                    active
                      ? "bg-burgundy text-ivory border-burgundy"
                      : "bg-paper text-ink border-rule hover:border-ink"
                  }`}
                >
                  {active ? "Valittu" : "Valitse"}
                </button>
              </div>
            </div>
          );
        })}

        <div className="border border-rule bg-linen p-4 text-xs text-graphite">
          Demo-vinkki: Kassalla voit jo testata olemassa olevaa sarjalippukoodia{" "}
          <code className="font-mono text-ink font-semibold">SARJA-2027-KP01</code>{" "}
          (3 lippua jäljellä Kansallispajan esityksiin).
        </div>
      </div>

      <form
        onSubmit={handleBuy}
        className="lg:col-span-5 border border-rule bg-ivory p-6 space-y-4 self-start"
      >
        <h2 className="font-serif text-2xl text-ink border-b border-rule pb-2">
          {selectedProduct ? selectedProduct.name : "Valitse sarjalippu"}
        </h2>

        {error && (
          <p role="alert" className="text-sm text-burgundy bg-linen border border-burgundy p-3">
            {error}
          </p>
        )}

        <div className="flex flex-col gap-1">
          <label htmlFor="sp-name" className="text-xs font-semibold uppercase tracking-wider text-graphite">
            Haltijan koko nimi
          </label>
          <input
            id="sp-name"
            name="fullName"
            type="text"
            required
            autoComplete="name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="border border-rule bg-paper px-3 py-2.5 text-sm min-h-11"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="sp-email" className="text-xs font-semibold uppercase tracking-wider text-graphite">
            Sähköpostiosoite
          </label>
          <input
            id="sp-email"
            name="email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="border border-rule bg-paper px-3 py-2.5 text-sm min-h-11"
          />
        </div>

        {selectedProduct && (
          <div className="border-t border-rule pt-3 text-sm flex justify-between tabular-nums">
            <span>Yhteensä (sis. ALV 13,5 %)</span>
            <span className="font-mono font-semibold">
              {formatEur(selectedProduct.priceCents, locale)}
            </span>
          </div>
        )}

        <button
          type="submit"
          disabled={submitting || !selectedProduct}
          className="w-full bg-burgundy hover:bg-burgundy-hover text-ivory py-3 text-sm font-medium cursor-pointer disabled:opacity-60"
        >
          {submitting ? "Luodaan maksua..." : "Osta sarjalippu (Paytrail) →"}
        </button>
      </form>
    </div>
  );
}
