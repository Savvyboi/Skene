"use client";

import { useState } from "react";

const FINNISH_BANKS = [
  "OP",
  "Nordea",
  "Danske Bank",
  "S-Pankki",
  "Aktia",
  "POP Pankki",
  "Säästöpankki",
  "MobilePay",
  "Visa / Mastercard",
];

export function MockPaytrailButtons({ txId }: { txId: string }) {
  const [selectedBank, setSelectedBank] = useState("OP");
  const [loading, setLoading] = useState(false);

  async function trigger(outcome: "ok" | "fail" | "pending") {
    setLoading(true);
    const res = await fetch("/api/payments/paytrail/mock-sign", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ txId, outcome, providerLabel: selectedBank }),
    });
    const data = await res.json();
    if (data.callbackUrl) {
      window.location.href = data.callbackUrl;
    } else {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-graphite mb-2">
          Valitse maksutapa
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {FINNISH_BANKS.map((bank) => (
            <button
              key={bank}
              type="button"
              onClick={() => setSelectedBank(bank)}
              aria-pressed={selectedBank === bank}
              className={`border px-3 py-2.5 text-xs font-medium text-left cursor-pointer transition-colors ${
                selectedBank === bank
                  ? "border-burgundy bg-linen text-ink ring-1 ring-burgundy"
                  : "border-rule bg-paper text-graphite hover:text-ink"
              }`}
            >
              {bank}
            </button>
          ))}
        </div>
      </div>

      <div className="border-t border-rule pt-4 flex flex-wrap gap-3">
        <button
          type="button"
          disabled={loading}
          onClick={() => trigger("ok")}
          className="bg-seat-available text-ivory px-5 py-3 text-sm font-medium cursor-pointer hover:opacity-90 disabled:opacity-50"
        >
          Maksa onnistuneesti ({selectedBank}) →
        </button>
        <button
          type="button"
          disabled={loading}
          onClick={() => trigger("pending")}
          className="border border-seat-locked text-ink px-4 py-3 text-xs font-medium cursor-pointer hover:bg-linen"
        >
          Simuloi odottava (Pending)
        </button>
        <button
          type="button"
          disabled={loading}
          onClick={() => trigger("fail")}
          className="border border-burgundy text-burgundy px-4 py-3 text-xs font-medium cursor-pointer hover:bg-linen"
        >
          Peruuta / Epäonnistui
        </button>
      </div>
    </div>
  );
}
