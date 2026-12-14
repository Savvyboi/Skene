"use client";

import { useState } from "react";

export function MockEpassiButtons({ txId }: { txId: string }) {
  const [loading, setLoading] = useState(false);

  async function trigger(status: "OK" | "FAIL" | "CANCEL") {
    setLoading(true);
    const res = await fetch("/api/payments/epassi/mock-sign", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ txId, status }),
    });
    const data = await res.json();
    if (data.callbackUrl) {
      window.location.href = data.callbackUrl;
    } else {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-wrap gap-3">
      <button
        type="button"
        disabled={loading}
        onClick={() => trigger("OK")}
        className="bg-seat-available text-ivory px-5 py-3 text-sm font-medium cursor-pointer hover:opacity-90 disabled:opacity-50"
      >
        Vahvista Epassi-maksu →
      </button>
      <button
        type="button"
        disabled={loading}
        onClick={() => trigger("FAIL")}
        className="border border-seat-locked text-ink px-4 py-3 text-xs font-medium cursor-pointer hover:bg-linen"
      >
        Saldo ei riitä
      </button>
      <button
        type="button"
        disabled={loading}
        onClick={() => trigger("CANCEL")}
        className="border border-burgundy text-burgundy px-4 py-3 text-xs font-medium cursor-pointer hover:bg-linen"
      >
        Peruuta
      </button>
    </div>
  );
}
