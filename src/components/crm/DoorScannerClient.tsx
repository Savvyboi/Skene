"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { CheckInOutcome } from "@/lib/tickets/checkin";

interface DoorScannerClientProps {
  performances: Array<{
    id: string;
    productionTitle: string;
    startsAtIso: string;
    totalValid: number;
    checkedInCount: number;
  }>;
  sampleTickets: Array<{
    id: string;
    performanceId: string;
    attendeeName: string;
    ticketType: string;
    status: string;
    qrToken: string;
  }>;
}

export function DoorScannerClient({
  performances,
  sampleTickets,
}: DoorScannerClientProps) {
  const router = useRouter();
  const [selectedPerfId, setSelectedPerfId] = useState(
    performances[0]?.id ?? ""
  );
  const [manualInput, setManualInput] = useState("");
  const [cameraActive, setCameraActive] = useState(false);
  const [outcome, setOutcome] = useState<CheckInOutcome | null>(null);
  const scannerRef = useRef<{ stop: () => Promise<void> } | null>(null);

  const activePerf = performances.find((p) => p.id === selectedPerfId);
  const perfTickets = sampleTickets.filter(
    (t) => t.performanceId === selectedPerfId
  );

  useEffect(() => {
    return () => {
      if (scannerRef.current) {
        scannerRef.current.stop().catch(() => {});
      }
    };
  }, []);

  async function submitVerification(code: string) {
    if (!selectedPerfId || !code.trim()) return;
    const res = await fetch("/api/checkin/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        performanceId: selectedPerfId,
        qrOrTicketInput: code,
      }),
    });
    const data = (await res.json()) as CheckInOutcome;
    setOutcome(data);
    router.refresh();
  }

  async function startCamera() {
    setCameraActive(true);
    try {
      const { Html5Qrcode } = await import("html5-qrcode");
      const qr = new Html5Qrcode("skene-qr-reader");
      scannerRef.current = qr;
      await qr.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        (decodedText) => {
          submitVerification(decodedText);
        },
        () => {}
      );
    } catch {
      setCameraActive(false);
    }
  }

  async function stopCamera() {
    if (scannerRef.current) {
      await scannerRef.current.stop().catch(() => {});
      scannerRef.current = null;
    }
    setCameraActive(false);
  }

  return (
    <div className="space-y-6">
      <div className="border border-rule bg-ivory p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <label htmlFor="door-perf" className="text-xs font-semibold uppercase text-graphite block">
            Valitse näytös
          </label>
          <select
            id="door-perf"
            value={selectedPerfId}
            onChange={(e) => {
              setSelectedPerfId(e.target.value);
              setOutcome(null);
            }}
            className="border border-rule bg-paper px-3 py-2 text-sm"
          >
            {performances.map((p) => (
              <option key={p.id} value={p.id}>
                {p.productionTitle} —{" "}
                {new Intl.DateTimeFormat("fi-FI", {
                  dateStyle: "short",
                  timeStyle: "short",
                  timeZone: "Europe/Helsinki",
                }).format(new Date(p.startsAtIso))}
              </option>
            ))}
          </select>
        </div>

        {activePerf && (
          <div className="text-right tabular-nums">
            <div className="text-xs uppercase text-graphite">Sisäänluetut</div>
            <div className="font-mono text-2xl font-semibold text-ink">
              {activePerf.checkedInCount} /{" "}
              {activePerf.totalValid + activePerf.checkedInCount}
            </div>
          </div>
        )}
      </div>

      {/* Live Outcome Banner */}
      {outcome && (
        <div
          role="alert"
          className={`border p-5 space-y-1 ${
            outcome.status === "CHECKED_IN"
              ? "border-seat-available bg-ivory text-seat-available"
              : "border-burgundy bg-ivory text-burgundy"
          }`}
        >
          {outcome.status === "CHECKED_IN" ? (
            <>
              <div className="font-serif text-2xl">
                SISÄÄNPÄÄSY HYVÄKSYTTY — {outcome.attendeeName}
              </div>
              <div className="text-xs font-mono text-ink">
                Lipputyyppi: {outcome.ticketType}
                {outcome.kaikukorttiMasked ? ` (${outcome.kaikukorttiMasked})` : ""}
              </div>
              {outcome.requiresIdCheck && (
                <div className="text-xs font-semibold bg-linen border border-seat-locked text-ink px-3 py-1.5 mt-2 inline-block">
                  Huomio: Tarkista Kaikukortti / alennus- tai henkilötodistus!
                </div>
              )}
            </>
          ) : (
            <>
              <div className="font-serif text-2xl">HYLÄTTY ({outcome.status})</div>
              <div className="text-sm text-ink">{outcome.message}</div>
            </>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Camera Scanner */}
        <div className="border border-rule bg-ivory p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-xl text-ink">Kameraskanneri</h2>
            {cameraActive ? (
              <button
                type="button"
                onClick={stopCamera}
                className="border border-burgundy text-burgundy px-3 py-1.5 text-xs cursor-pointer"
              >
                Pysäytä kamera
              </button>
            ) : (
              <button
                type="button"
                onClick={startCamera}
                className="bg-ink text-ivory px-3 py-1.5 text-xs cursor-pointer"
              >
                Käynnistä kameraskanneri
              </button>
            )}
          </div>
          <div
            id="skene-qr-reader"
            className="min-h-[220px] border border-rule bg-paper flex items-center justify-center text-xs text-graphite"
          >
            {!cameraActive && "Kamera ei ole päällä — käynnistä yltä tai skannaa koodi oikealta."}
          </div>
        </div>

        {/* Manual Input + Demo Quick Test Tickets */}
        <div className="border border-rule bg-ivory p-5 space-y-4">
          <h2 className="font-serif text-xl text-ink">Manuaalinen tarkistus</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitVerification(manualInput);
            }}
            className="flex gap-2"
          >
            <label htmlFor="manual-qr" className="visually-hidden">
              QR-koodi tai lipputunnus
            </label>
            <input
              id="manual-qr"
              type="text"
              placeholder="Liitä SKN1.... QR-koodi tai UUID"
              value={manualInput}
              onChange={(e) => setManualInput(e.target.value)}
              className="flex-1 border border-rule bg-paper px-3 py-2 text-xs font-mono"
            />
            <button
              type="submit"
              className="bg-burgundy text-ivory px-4 py-2 text-xs font-medium cursor-pointer"
            >
              Tarkista
            </button>
          </form>

          <div className="border-t border-rule pt-3 space-y-2">
            <p className="text-xs uppercase tracking-wider text-graphite font-semibold">
              Näytöksen liput (pikatestaus)
            </p>
            <ul className="divide-y divide-rule border border-rule bg-paper max-h-56 overflow-y-auto text-xs">
              {perfTickets.map((tk) => (
                <li
                  key={tk.id}
                  className="px-3 py-2 flex items-center justify-between gap-2"
                >
                  <div>
                    <span className="font-medium text-ink">{tk.attendeeName}</span>{" "}
                    <span className="font-mono text-graphite">
                      ({tk.ticketType} · {tk.status})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => submitVerification(tk.qrToken)}
                    className="border border-ink px-2 py-1 hover:bg-ink hover:text-ivory cursor-pointer font-mono"
                  >
                    Skannaa
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
