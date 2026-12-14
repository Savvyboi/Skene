"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

export function DemoSandboxDrawer({ locale }: { locale: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  async function switchPersona(
    persona: "guest" | "kp_admin" | "ss_box" | "door_scanner" | "coop_admin"
  ) {
    setBusy(true);
    setStatus(null);
    const res = await fetch("/api/demo/impersonate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ persona }),
    });
    setBusy(false);
    if (!res.ok) {
      setStatus("Roolinvaihto epäonnistui.");
      return;
    }
    if (persona === "guest") {
      setStatus("Vaihdettu: Vierasostaja");
      router.push(`/${locale}`);
    } else if (persona === "door_scanner") {
      setStatus("Vaihdettu: Ovivalvonta");
      router.push(`/${locale}/crm/ovivalvonta`);
    } else {
      setStatus(`Vaihdettu: ${persona}`);
      router.push(`/${locale}/crm`);
    }
    router.refresh();
  }

  async function simulateRivalLock() {
    setBusy(true);
    setStatus(null);
    const res = await fetch("/api/demo/simulate-lock", { method: "POST" });
    const data = await res.json();
    setBusy(false);
    if (res.ok) {
      setStatus(`Kilpaileva ostaja lukitsi: ${(data.seats as string[]).join(", ")}`);
      router.refresh();
    } else {
      setStatus(data.error ?? "Lukitus epäonnistui.");
    }
  }

  async function resetDb() {
    setBusy(true);
    setStatus(null);
    const res = await fetch("/api/demo/reset", { method: "POST" });
    const data = await res.json();
    setBusy(false);
    if (res.ok) {
      setStatus("Demo-tietokanta palautettu alkutilaan.");
      router.refresh();
    } else {
      setStatus(data.error ?? "Palautus epäonnistui.");
    }
  }

  return (
    <div className="fixed bottom-4 right-4 z-50 no-print">
      {open ? (
        <div
          role="region"
          aria-label="Demo Sandbox"
          className="w-80 border border-ink bg-ivory shadow-lg p-4 space-y-3 text-xs"
        >
          <div className="flex items-center justify-between border-b border-rule pb-2">
            <span className="font-mono uppercase tracking-wider font-semibold text-ink">
              Demo-työkalut
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="border border-rule px-2 py-0.5 hover:bg-linen cursor-pointer"
            >
              Piilota
            </button>
          </div>

          {status && (
            <p role="status" className="bg-linen border border-rule p-2 text-ink">
              {status}
            </p>
          )}

          <div className="space-y-1.5">
            <p className="uppercase tracking-wider text-[10px] font-semibold text-graphite">
              Vaihda roolia (1 klikkaus)
            </p>
            <div className="grid grid-cols-1 gap-1">
              {(
                [
                  ["guest", "Vierasostaja (Kirjaudu ulos)"],
                  ["kp_admin", "Kansallispaja Theatre Admin"],
                  ["ss_box", "Svenska Scenen Box Office"],
                  ["door_scanner", "Ovivalvonta (Door Scanner)"],
                  ["coop_admin", "Osuuskunta Super-Admin"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  disabled={busy}
                  onClick={() => switchPersona(key)}
                  className="text-left border border-rule bg-paper px-2.5 py-1.5 hover:border-ink cursor-pointer"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5 border-t border-rule pt-2">
            <button
              type="button"
              disabled={busy}
              onClick={simulateRivalLock}
              className="w-full border border-seat-locked bg-paper px-2.5 py-1.5 hover:bg-linen cursor-pointer text-left"
            >
              Simuloi kilpaileva paikkavaraus (2 paikkaa)
            </button>
            <Link
              href={`/${locale}/demo-inbox`}
              className="block border border-rule bg-paper px-2.5 py-1.5 hover:border-ink"
            >
              Avaa Demo-posti &amp; SMS-loki →
            </Link>
            <button
              type="button"
              disabled={busy}
              onClick={resetDb}
              className="w-full border border-burgundy text-burgundy bg-paper px-2.5 py-1.5 hover:bg-linen cursor-pointer text-left"
            >
              Palauta demo-tietokanta (Reset)
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="bg-ink text-ivory border border-ink px-3.5 py-2 text-xs font-mono uppercase tracking-wider hover:bg-burgundy transition-colors cursor-pointer"
        >
          Demo-työkalut
        </button>
      )}
    </div>
  );
}
