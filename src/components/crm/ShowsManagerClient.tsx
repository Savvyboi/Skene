"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { PerformanceInventoryResponse, SeatInventoryNode } from "@/lib/seats/lock-service";

interface ShowsManagerClientProps {
  theatreSlug: string;
  productions: Array<{ id: string; title: string; genre: string }>;
  venues: Array<{ id: string; name: string; seatingType: string }>;
  performances: Array<{
    id: string;
    productionTitle: string;
    venueName: string;
    startsAtIso: string;
    seatingType: string;
  }>;
}

export function ShowsManagerClient({
  theatreSlug,
  productions,
  venues,
  performances,
}: ShowsManagerClientProps) {
  const router = useRouter();
  const [selectedPerfId, setSelectedPerfId] = useState(
    performances.find((p) => p.seatingType === "reserved")?.id ??
      performances[0]?.id ??
      ""
  );
  const [inventory, setInventory] = useState<PerformanceInventoryResponse | null>(
    null
  );
  const [holdMode, setHoldMode] = useState<"press" | "vip" | "technical" | "release">(
    "press"
  );
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // New production form
  const [titleFi, setTitleFi] = useState("");
  const [subtitleFi, setSubtitleFi] = useState("");
  const [synopsisFi, setSynopsisFi] = useState("");
  const [genre, setGenre] = useState("drama");
  const [durationMinutes, setDurationMinutes] = useState(110);

  // New performance form
  const [prodId, setProdId] = useState(productions[0]?.id ?? "");
  const [venueId, setVenueId] = useState(venues[0]?.id ?? "");
  const [startsAtLocal, setStartsAtLocal] = useState("2027-02-14T19:00");
  const [tierAEur, setTierAEur] = useState("34");

  useEffect(() => {
    if (!selectedPerfId) return;
    fetch(`/api/performances/${encodeURIComponent(selectedPerfId)}/seats`)
      .then((r) => r.json())
      .then((d: PerformanceInventoryResponse) => setInventory(d))
      .catch(() => {});
  }, [selectedPerfId]);

  async function toggleHold(seat: SeatInventoryNode) {
    if (seat.status === "sold") {
      setStatusMsg("Myytyä paikkaa ei voi siirtää kiintiöön.");
      return;
    }
    const reason =
      holdMode === "release" || seat.status === "house_hold" ? null : holdMode;

    const res = await fetch("/api/crm/seats/hold", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        performanceId: selectedPerfId,
        performanceSeatId: seat.id,
        holdReason: reason,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setStatusMsg(data.error ?? "Virhe kiintiömuutoksessa");
      return;
    }
    setInventory((prev) =>
      prev
        ? {
            ...prev,
            seats: prev.seats.map((s) =>
              s.id === seat.id
                ? {
                    ...s,
                    status: data.seat.status,
                    holdReason: data.seat.holdReason,
                  }
                : s
            ),
          }
        : null
    );
    setStatusMsg(
      reason
        ? `Paikka ${seat.section} ${seat.rowLabel}-${seat.seatNumber} asetettu kiintiöön (${reason}).`
        : `Paikka ${seat.section} ${seat.rowLabel}-${seat.seatNumber} vapautettu myyntiin.`
    );
  }

  async function handleCreateProduction(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/crm/shows", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "production",
        titleFi,
        subtitleFi,
        synopsisFi,
        genre,
        durationMinutes,
        intermissionMinutes: 20,
        ageRating: "12+",
      }),
    });
    if (res.ok) {
      setTitleFi("");
      setSubtitleFi("");
      setSynopsisFi("");
      setStatusMsg("Uusi tuotanto luotu.");
      router.refresh();
    }
  }

  async function handleCreatePerformance(e: React.FormEvent) {
    e.preventDefault();
    const aCents = Math.round(Number(tierAEur) * 100);
    const res = await fetch("/api/crm/shows", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "performance",
        productionId: prodId,
        venueId,
        startsAtIso: new Date(startsAtLocal).toISOString(),
        tierACents: aCents,
        tierBCents: Math.round(aCents * 0.8),
        tierCCents: Math.round(aCents * 0.65),
        kaikukorttiQuota: 4,
      }),
    });
    if (res.ok) {
      setStatusMsg("Uusi näytös lisätty ja katsomokartta alustettu.");
      router.refresh();
    }
  }

  return (
    <div className="space-y-10">
      {statusMsg && (
        <p
          role="status"
          className="border border-seat-available bg-ivory p-3 text-sm text-seat-available font-medium"
        >
          {statusMsg}
        </p>
      )}

      {/* Live Seat Map House Holds */}
      <section className="border border-rule bg-ivory p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-rule pb-3">
          <h2 className="font-serif text-2xl text-ink">
            Näytöksen paikkakartta &amp; talon kiintiöt
          </h2>
          <div className="flex flex-wrap gap-2 text-xs">
            <select
              aria-label="Valitse näytös"
              value={selectedPerfId}
              onChange={(e) => setSelectedPerfId(e.target.value)}
              className="border border-rule bg-paper px-3 py-2 text-xs"
            >
              {performances.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.productionTitle} —{" "}
                  {new Intl.DateTimeFormat("fi-FI", {
                    dateStyle: "short",
                    timeStyle: "short",
                    timeZone: "Europe/Helsinki",
                  }).format(new Date(p.startsAtIso))}{" "}
                  ({p.venueName})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="uppercase tracking-wider text-graphite font-semibold mr-2">
            Klikkaustoiminto:
          </span>
          {(["press", "vip", "technical", "release"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setHoldMode(m)}
              aria-pressed={holdMode === m}
              className={`px-3 py-1.5 border cursor-pointer ${
                holdMode === m
                  ? "bg-ink text-ivory border-ink"
                  : "bg-paper text-ink border-rule hover:bg-linen"
              }`}
            >
              {m === "press"
                ? "Lehdistökiintiö"
                : m === "vip"
                  ? "Kutsuvieras (VIP)"
                  : m === "technical"
                    ? "Tekninen este"
                    : "Vapauta myyntiin"}
            </button>
          ))}
        </div>

        {inventory && inventory.seatingType === "reserved" ? (
          <div className="border border-rule bg-paper overflow-auto p-2">
            <svg
              viewBox={`0 0 ${inventory.seatMapConfig.viewBoxWidth} ${inventory.seatMapConfig.viewBoxHeight}`}
              className="w-full max-h-[460px] h-auto"
            >
              <rect
                x={inventory.seatMapConfig.stageRect.x}
                y={inventory.seatMapConfig.stageRect.y}
                width={inventory.seatMapConfig.stageRect.width}
                height={inventory.seatMapConfig.stageRect.height}
                fill="#151412"
              />
              <text
                x={
                  inventory.seatMapConfig.stageRect.x +
                  inventory.seatMapConfig.stageRect.width / 2
                }
                y={
                  inventory.seatMapConfig.stageRect.y +
                  inventory.seatMapConfig.stageRect.height / 2 +
                  4
                }
                textAnchor="middle"
                fill="#F7F5F0"
                fontSize={12}
              >
                {inventory.seatMapConfig.stageRect.label}
              </text>

              {inventory.seats.map((seat) => {
                let fill = "#2D6A4F";
                if (seat.status === "sold") fill = "#D4CFC7";
                else if (seat.status === "locked") fill = "#B07D2B";
                else if (seat.status === "house_hold") fill = "#7D1D2B";

                return (
                  <g
                    key={seat.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`${seat.section} ${seat.rowLabel}-${seat.seatNumber} (${seat.status}${seat.holdReason ? `: ${seat.holdReason}` : ""})`}
                    onClick={() => toggleHold(seat)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        toggleHold(seat);
                      }
                    }}
                    style={{ cursor: seat.status === "sold" ? "not-allowed" : "pointer" }}
                  >
                    <circle cx={seat.x} cy={seat.y} r={11} fill={fill} />
                    <text
                      x={seat.x}
                      y={seat.y + 3.5}
                      textAnchor="middle"
                      fill={seat.status === "sold" ? "#5C5852" : "#FFFFFF"}
                      fontSize={8.5}
                      fontFamily="var(--font-jetbrains), monospace"
                    >
                      {seat.status === "house_hold"
                        ? (seat.holdReason?.[0] ?? "H").toUpperCase()
                        : seat.seatNumber}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        ) : (
          <p className="text-sm text-graphite">
            Tämä näytös on numeroimaton katsomo (General Admission).
          </p>
        )}
      </section>

      {/* Create Production & Showtime Forms */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form
          onSubmit={handleCreateProduction}
          className="border border-rule bg-ivory p-6 space-y-3"
        >
          <h2 className="font-serif text-2xl text-ink border-b border-rule pb-2">
            Luo uusi tuotanto
          </h2>
          <div className="flex flex-col gap-1">
            <label htmlFor="np-title" className="text-xs font-semibold uppercase text-graphite">
              Nimi (suomeksi)
            </label>
            <input
              id="np-title"
              required
              value={titleFi}
              onChange={(e) => setTitleFi(e.target.value)}
              className="border border-rule bg-paper px-3 py-2 text-sm"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="np-sub" className="text-xs font-semibold uppercase text-graphite">
              Alaotsikko
            </label>
            <input
              id="np-sub"
              required
              value={subtitleFi}
              onChange={(e) => setSubtitleFi(e.target.value)}
              className="border border-rule bg-paper px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label htmlFor="np-genre" className="text-xs font-semibold uppercase text-graphite">
                Laji
              </label>
              <select
                id="np-genre"
                value={genre}
                onChange={(e) => setGenre(e.target.value)}
                className="border border-rule bg-paper px-3 py-2 text-sm"
              >
                <option value="drama">Draama</option>
                <option value="musical">Musikaali</option>
                <option value="dance">Nykytanssi</option>
                <option value="children">Lastenteatteri</option>
                <option value="comedy">Komedia</option>
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="np-dur" className="text-xs font-semibold uppercase text-graphite">
                Kesto (min)
              </label>
              <input
                id="np-dur"
                type="number"
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                className="border border-rule bg-paper px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="np-syn" className="text-xs font-semibold uppercase text-graphite">
              Kuvaus
            </label>
            <textarea
              id="np-syn"
              rows={2}
              required
              value={synopsisFi}
              onChange={(e) => setSynopsisFi(e.target.value)}
              className="border border-rule bg-paper px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            className="bg-ink hover:bg-burgundy text-ivory px-4 py-2 text-xs font-medium cursor-pointer"
          >
            Tallenna tuotanto
          </button>
        </form>

        <form
          onSubmit={handleCreatePerformance}
          className="border border-rule bg-ivory p-6 space-y-3"
        >
          <h2 className="font-serif text-2xl text-ink border-b border-rule pb-2">
            Lisää näytösaika
          </h2>
          <div className="flex flex-col gap-1">
            <label htmlFor="ns-prod" className="text-xs font-semibold uppercase text-graphite">
              Tuotanto
            </label>
            <select
              id="ns-prod"
              value={prodId}
              onChange={(e) => setProdId(e.target.value)}
              className="border border-rule bg-paper px-3 py-2 text-sm"
            >
              {productions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="ns-venue" className="text-xs font-semibold uppercase text-graphite">
              Näyttämö
            </label>
            <select
              id="ns-venue"
              value={venueId}
              onChange={(e) => setVenueId(e.target.value)}
              className="border border-rule bg-paper px-3 py-2 text-sm"
            >
              {venues.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} ({v.seatingType})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label htmlFor="ns-time" className="text-xs font-semibold uppercase text-graphite">
                Ajankohta
              </label>
              <input
                id="ns-time"
                type="datetime-local"
                value={startsAtLocal}
                onChange={(e) => setStartsAtLocal(e.target.value)}
                className="border border-rule bg-paper px-3 py-2 text-sm"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="ns-price" className="text-xs font-semibold uppercase text-graphite">
                Perushinta A (€)
              </label>
              <input
                id="ns-price"
                type="number"
                value={tierAEur}
                onChange={(e) => setTierAEur(e.target.value)}
                className="border border-rule bg-paper px-3 py-2 text-sm font-mono"
              />
            </div>
          </div>
          <button
            type="submit"
            className="bg-ink hover:bg-burgundy text-ivory px-4 py-2 text-xs font-medium cursor-pointer"
          >
            Lisää näytös kalenteriin
          </button>

          <div className="border-t border-rule pt-3 text-xs text-graphite">
            <strong>Upotuskoodi teatterin sivuille:</strong>
            <pre className="bg-paper border border-rule p-2 mt-1 overflow-x-auto font-mono">
              {`<script src="/embed-widget.js" data-skene-theatre="${theatreSlug}" data-skene-locale="fi"></script>`}
            </pre>
          </div>
        </form>
      </div>
    </div>
  );
}
