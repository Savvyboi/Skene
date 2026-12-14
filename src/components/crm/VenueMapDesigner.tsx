"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { VenueSeatMapConfig } from "@/db/schema";

export interface DesignerSeat {
  key: string;
  id?: string;
  section: string;
  rowLabel: string;
  seatNumber: number;
  x: number;
  y: number;
  defaultTier: "A" | "B" | "C";
  isWheelchair: boolean;
  isCompanion: boolean;
  isRestrictedView: boolean;
  hasHearingLoop: boolean;
}

export interface DesignerVenue {
  id: string;
  name: string;
  seatingType: "reserved" | "general_admission";
  seatMapJson: VenueSeatMapConfig;
  seats: DesignerSeat[];
}

export function VenueMapDesigner({
  initialVenues,
}: {
  initialVenues: DesignerVenue[];
}) {
  const router = useRouter();
  const [venuesList] = useState(initialVenues);
  const [activeVenueId, setActiveVenueId] = useState(
    initialVenues.find((v) => v.seatingType === "reserved")?.id ??
      initialVenues[0]?.id ??
      ""
  );

  const activeVenue =
    venuesList.find((v) => v.id === activeVenueId) ?? venuesList[0];

  const [seats, setSeats] = useState<DesignerSeat[]>(activeVenue?.seats ?? []);
  const [mapConfig, setMapConfig] = useState<VenueSeatMapConfig>(
    activeVenue?.seatMapJson ?? {
      viewBoxWidth: 660,
      viewBoxHeight: 480,
      stageRect: { x: 130, y: 20, width: 400, height: 50, label: "NÄYTTÄMÖ" },
      sectionLabels: [],
    }
  );
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [draggingKey, setDraggingKey] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Batch add row state
  const [rowSection, setRowSection] = useState("Permanto");
  const [rowLabel, setRowLabel] = useState("11");
  const [rowCount, setRowCount] = useState(10);
  const [rowSpacing, setRowSpacing] = useState(36);
  const [rowCurve, setRowCurve] = useState(4);
  const [rowTier, setRowTier] = useState<"A" | "B" | "C">("B");

  // New venue state
  const [newVenueName, setNewVenueName] = useState("");

  const svgRef = useRef<SVGSVGElement | null>(null);

  function handleSelectVenue(id: string) {
    setActiveVenueId(id);
    const v = venuesList.find((item) => item.id === id);
    if (v) {
      setSeats(v.seats);
      setMapConfig(v.seatMapJson);
      setSelectedKey(null);
    }
  }

  function clientToSvgPoint(clientX: number, clientY: number) {
    const svg = svgRef.current;
    if (!svg) return { x: 100, y: 100 };
    const rect = svg.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * mapConfig.viewBoxWidth;
    const y = ((clientY - rect.top) / rect.height) * mapConfig.viewBoxHeight;
    // 10px snap-to-grid
    return {
      x: Math.max(20, Math.min(mapConfig.viewBoxWidth - 20, Math.round(x / 10) * 10)),
      y: Math.max(90, Math.min(mapConfig.viewBoxHeight - 20, Math.round(y / 10) * 10)),
    };
  }

  function handlePointerMove(e: React.PointerEvent<SVGSVGElement>) {
    if (!draggingKey) return;
    const pt = clientToSvgPoint(e.clientX, e.clientY);
    setSeats((prev) =>
      prev.map((s) => (s.key === draggingKey ? { ...s, x: pt.x, y: pt.y } : s))
    );
  }

  function handleAddRow(e: React.FormEvent) {
    e.preventDefault();
    const maxY = seats.length > 0 ? Math.max(...seats.map((s) => s.y)) : 120;
    const baseY = Math.min(mapConfig.viewBoxHeight - 40, maxY + 36);
    const startX = Math.max(
      40,
      Math.round((mapConfig.viewBoxWidth - (rowCount - 1) * rowSpacing) / 2)
    );
    const added: DesignerSeat[] = [];
    for (let i = 1; i <= rowCount; i++) {
      const distCenter = Math.abs(i - (rowCount + 1) / 2);
      const curveY = Math.round(distCenter * rowCurve);
      added.push({
        key: `new-${Date.now()}-${i}`,
        section: rowSection,
        rowLabel,
        seatNumber: i,
        x: Math.round((startX + (i - 1) * rowSpacing) / 10) * 10,
        y: Math.round((baseY + curveY) / 10) * 10,
        defaultTier: rowTier,
        isWheelchair: false,
        isCompanion: false,
        isRestrictedView: false,
        hasHearingLoop: false,
      });
    }
    setSeats((prev) => [...prev, ...added]);
    setStatusMsg(`Lisätty rivi ${rowLabel} (${rowCount} paikkaa). Muista tallentaa.`);
  }

  async function handleSave() {
    if (!activeVenue) return;
    setSaving(true);
    setStatusMsg(null);
    const res = await fetch(`/api/crm/venues/${encodeURIComponent(activeVenue.id)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: activeVenue.name,
        seatMapJson: mapConfig,
        seats: seats.map((s) => ({
          id: s.id,
          section: s.section,
          rowLabel: s.rowLabel,
          seatNumber: s.seatNumber,
          x: s.x,
          y: s.y,
          defaultTier: s.defaultTier,
          isWheelchair: s.isWheelchair,
          isCompanion: s.isCompanion,
          isRestrictedView: s.isRestrictedView,
          hasHearingLoop: s.hasHearingLoop,
        })),
      }),
    });
    setSaving(false);
    if (res.ok) {
      setStatusMsg("Salin paikkakartta tallennettu tietokantaan.");
      router.refresh();
    } else {
      const err = await res.json().catch(() => ({}));
      setStatusMsg(err.error ?? "Tallennus epäonnistui.");
    }
  }

  async function handleCreateVenue(e: React.FormEvent) {
    e.preventDefault();
    if (!newVenueName.trim()) return;
    const res = await fetch("/api/crm/venues", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: newVenueName,
        seatingType: "reserved",
        capacity: 60,
      }),
    });
    if (res.ok) {
      setNewVenueName("");
      setStatusMsg("Uusi näyttämö luotu.");
      router.refresh();
    }
  }

  const selectedSeat = seats.find((s) => s.key === selectedKey) ?? null;

  return (
    <div className="space-y-6">
      {statusMsg && (
        <p role="status" className="border border-seat-available bg-ivory p-3 text-sm text-seat-available">
          {statusMsg}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4 border border-rule bg-ivory p-4">
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="designer-venue" className="text-xs font-semibold uppercase text-graphite">
            Sali:
          </label>
          <select
            id="designer-venue"
            value={activeVenueId}
            onChange={(e) => handleSelectVenue(e.target.value)}
            className="border border-rule bg-paper px-3 py-2 text-sm"
          >
            {venuesList.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name} ({v.seats.length} paikkaa)
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-3">
          <form onSubmit={handleCreateVenue} className="flex gap-2">
            <input
              type="text"
              placeholder="Uusi näyttämö..."
              value={newVenueName}
              onChange={(e) => setNewVenueName(e.target.value)}
              className="border border-rule bg-paper px-2.5 py-1.5 text-xs"
            />
            <button
              type="submit"
              className="border border-ink px-3 py-1.5 text-xs hover:bg-linen cursor-pointer"
            >
              + Luo sali
            </button>
          </form>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="bg-burgundy hover:bg-burgundy-hover text-ivory px-4 py-2 text-xs font-medium cursor-pointer"
          >
            {saving ? "Tallennetaan..." : "Tallenna kartta"}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Interactive Drag-and-Drop SVG Canvas */}
        <div className="xl:col-span-8 border border-rule bg-ivory p-3 space-y-2">
          <p className="text-xs text-graphite">
            Vedä istumapaikkoja hiirellä (10 px ruudukkokohdistus) tai klikkaa paikkaa muokataksesi sen ominaisuuksia.
          </p>
          <svg
            ref={svgRef}
            viewBox={`0 0 ${mapConfig.viewBoxWidth} ${mapConfig.viewBoxHeight}`}
            onPointerMove={handlePointerMove}
            onPointerUp={() => setDraggingKey(null)}
            onPointerLeave={() => setDraggingKey(null)}
            className="w-full h-auto border border-rule bg-paper select-none touch-none"
          >
            {/* Subtle 20px architectural grid */}
            <defs>
              <pattern id="skene-grid" width="20" height="20" patternUnits="userSpaceOnUse">
                <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#DDD8CE" strokeWidth="0.5" />
              </pattern>
            </defs>
            <rect width={mapConfig.viewBoxWidth} height={mapConfig.viewBoxHeight} fill="url(#skene-grid)" />

            <rect
              x={mapConfig.stageRect.x}
              y={mapConfig.stageRect.y}
              width={mapConfig.stageRect.width}
              height={mapConfig.stageRect.height}
              fill="#151412"
            />
            <text
              x={mapConfig.stageRect.x + mapConfig.stageRect.width / 2}
              y={mapConfig.stageRect.y + mapConfig.stageRect.height / 2 + 4}
              textAnchor="middle"
              fill="#F7F5F0"
              fontSize={12}
            >
              {mapConfig.stageRect.label}
            </text>

            {seats.map((s) => {
              const isSelected = s.key === selectedKey;
              return (
                <g
                  key={s.key}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    setSelectedKey(s.key);
                    setDraggingKey(s.key);
                  }}
                  style={{ cursor: "grab" }}
                >
                  <circle
                    cx={s.x}
                    cy={s.y}
                    r={11}
                    fill={
                      isSelected
                        ? "#7D1D2B"
                        : s.isWheelchair || s.isCompanion
                          ? "#1D4A5E"
                          : "#2D6A4F"
                    }
                    stroke={isSelected ? "#151412" : "#FFFFFF"}
                    strokeWidth={isSelected ? 2.5 : 1}
                  />
                  <text
                    x={s.x}
                    y={s.y + 3.5}
                    textAnchor="middle"
                    fill="#FFFFFF"
                    fontSize={8.5}
                    fontFamily="var(--font-jetbrains), monospace"
                    pointerEvents="none"
                  >
                    {s.seatNumber}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Right Side Inspector & Batch Add Row */}
        <div className="xl:col-span-4 space-y-5">
          <div className="border border-rule bg-ivory p-5 space-y-3">
            <h2 className="font-serif text-xl text-ink border-b border-rule pb-2">
              Paikan ominaisuudet
            </h2>
            {selectedSeat ? (
              <div className="space-y-3 text-xs">
                <div className="font-mono text-sm font-semibold">
                  {selectedSeat.section} · Rivi {selectedSeat.rowLabel} · #{selectedSeat.seatNumber}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-graphite">Hintaluokka</label>
                    <select
                      value={selectedSeat.defaultTier}
                      onChange={(e) =>
                        setSeats((prev) =>
                          prev.map((s) =>
                            s.key === selectedSeat.key
                              ? { ...s, defaultTier: e.target.value as "A" | "B" | "C" }
                              : s
                          )
                        )
                      }
                      className="w-full border border-rule bg-paper px-2 py-1.5"
                    >
                      <option value="A">A</option>
                      <option value="B">B</option>
                      <option value="C">C</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-graphite">Sijainti (X, Y)</label>
                    <div className="font-mono py-1.5">
                      {selectedSeat.x}, {selectedSeat.y}
                    </div>
                  </div>
                </div>

                {(
                  [
                    ["isWheelchair", "Pyörätuolipaikka"],
                    ["isCompanion", "Saattajapaikka"],
                    ["isRestrictedView", "Näkörajoite"],
                    ["hasHearingLoop", "Induktiosilmukka"],
                  ] as const
                ).map(([field, label]) => (
                  <label key={field} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedSeat[field]}
                      onChange={(e) =>
                        setSeats((prev) =>
                          prev.map((s) =>
                            s.key === selectedSeat.key
                              ? { ...s, [field]: e.target.checked }
                              : s
                          )
                        )
                      }
                      className="accent-burgundy"
                    />
                    {label}
                  </label>
                ))}

                <button
                  type="button"
                  onClick={() => {
                    setSeats((prev) => prev.filter((s) => s.key !== selectedSeat.key));
                    setSelectedKey(null);
                  }}
                  className="text-burgundy underline cursor-pointer pt-1"
                >
                  Poista paikka kartalta
                </button>
              </div>
            ) : (
              <p className="text-xs text-graphite">
                Valitse paikka kartalta muokataksesi sen tietoja.
              </p>
            )}
          </div>

          <form
            onSubmit={handleAddRow}
            className="border border-rule bg-ivory p-5 space-y-3 text-xs"
          >
            <h2 className="font-serif text-xl text-ink border-b border-rule pb-2">
              Lisää rivi sarjana
            </h2>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-graphite">Katsomonosa</label>
                <input
                  value={rowSection}
                  onChange={(e) => setRowSection(e.target.value)}
                  className="w-full border border-rule bg-paper px-2 py-1.5"
                />
              </div>
              <div>
                <label className="block text-graphite">Rivitunnus</label>
                <input
                  value={rowLabel}
                  onChange={(e) => setRowLabel(e.target.value)}
                  className="w-full border border-rule bg-paper px-2 py-1.5"
                />
              </div>
              <div>
                <label className="block text-graphite">Paikkamäärä</label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={rowCount}
                  onChange={(e) => setRowCount(Number(e.target.value))}
                  className="w-full border border-rule bg-paper px-2 py-1.5 font-mono"
                />
              </div>
              <div>
                <label className="block text-graphite">Väli (px)</label>
                <input
                  type="number"
                  min={24}
                  max={60}
                  value={rowSpacing}
                  onChange={(e) => setRowSpacing(Number(e.target.value))}
                  className="w-full border border-rule bg-paper px-2 py-1.5 font-mono"
                />
              </div>
              <div>
                <label className="block text-graphite">Kaarevuus</label>
                <input
                  type="number"
                  min={0}
                  max={12}
                  value={rowCurve}
                  onChange={(e) => setRowCurve(Number(e.target.value))}
                  className="w-full border border-rule bg-paper px-2 py-1.5 font-mono"
                />
              </div>
              <div>
                <label className="block text-graphite">Hintaluokka</label>
                <select
                  value={rowTier}
                  onChange={(e) => setRowTier(e.target.value as "A" | "B" | "C")}
                  className="w-full border border-rule bg-paper px-2 py-1.5"
                >
                  <option value="A">A</option>
                  <option value="B">B</option>
                  <option value="C">C</option>
                </select>
              </div>
            </div>
            <button
              type="submit"
              className="w-full bg-ink hover:bg-burgundy text-ivory py-2 font-medium cursor-pointer"
            >
              + Lisää rivi kartalle
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
