"use client";

import { useMemo, useRef, useState } from "react";
import { TransformWrapper, TransformComponent } from "react-zoom-pan-pinch";
import { useTranslations } from "next-intl";
import type { SeatInventoryNode } from "@/lib/seats/lock-service";
import type { PerformancePricingTiers, VenueSeatMapConfig } from "@/db/schema";
import type { SupportedLocale } from "@/config/brand";
import { formatEur } from "@/lib/vat";

interface AuditoriumSeatMapProps {
  locale: SupportedLocale;
  seatMapConfig: VenueSeatMapConfig;
  seats: SeatInventoryNode[];
  selectedSeatIds: string[];
  pricingTiers: PerformancePricingTiers;
  onToggleSeat: (seat: SeatInventoryNode) => void;
  onAddCompanionSeat?: (companionSeat: SeatInventoryNode) => void;
}

export function AuditoriumSeatMap({
  locale,
  seatMapConfig,
  seats,
  selectedSeatIds,
  pricingTiers,
  onToggleSeat,
  onAddCompanionSeat,
}: AuditoriumSeatMapProps) {
  const t = useTranslations("seatMap");
  const [showHearingLoop, setShowHearingLoop] = useState(false);
  const [focusedSeatId, setFocusedSeatId] = useState<string | null>(
    () => seats.find((s) => s.status === "available")?.id ?? seats[0]?.id ?? null
  );
  const [liveAnnouncement, setLiveAnnouncement] = useState("");
  const seatRefs = useRef<Record<string, SVGGElement | null>>({});

  const selectedSet = useMemo(() => new Set(selectedSeatIds), [selectedSeatIds]);

  // Detect if a selected wheelchair seat has an available adjacent companion seat not yet selected
  const companionOfferSeat = useMemo(() => {
    const selectedWheelchairs = seats.filter(
      (s) => selectedSet.has(s.id) && s.isWheelchair
    );
    for (const wc of selectedWheelchairs) {
      const candidate = seats.find(
        (s) =>
          s.isCompanion &&
          s.status === "available" &&
          !selectedSet.has(s.id) &&
          s.section === wc.section &&
          s.rowLabel === wc.rowLabel &&
          Math.abs(s.seatNumber - wc.seatNumber) <= 2
      );
      if (candidate) return candidate;
    }
    return null;
  }, [seats, selectedSet]);

  function getSeatPriceCents(seat: SeatInventoryNode): number {
    return pricingTiers.tiers[seat.priceTier] ?? pricingTiers.tiers.A;
  }

  function handleActivateSeat(seat: SeatInventoryNode) {
    const selectable =
      seat.status === "available" || seat.isLockedByMe || selectedSet.has(seat.id);
    if (!selectable) {
      setLiveAnnouncement(
        `${seat.section} ${seat.rowLabel} ${seat.seatNumber}: ${
          seat.status === "locked" ? t("locked") : t("sold")
        }`
      );
      return;
    }
    const willSelect = !selectedSet.has(seat.id);
    onToggleSeat(seat);
    setLiveAnnouncement(
      `${seat.section} rivi ${seat.rowLabel} paikka ${seat.seatNumber} (${formatEur(
        getSeatPriceCents(seat),
        locale
      )}) ${willSelect ? t("selected") : t("available")}`
    );
  }

  function handleSeatKeyDown(
    e: React.KeyboardEvent<SVGGElement>,
    current: SeatInventoryNode
  ) {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      handleActivateSeat(current);
      return;
    }

    const dirMap: Record<string, { dx: number; dy: number }> = {
      ArrowRight: { dx: 1, dy: 0 },
      ArrowLeft: { dx: -1, dy: 0 },
      ArrowDown: { dx: 0, dy: 1 },
      ArrowUp: { dx: 0, dy: -1 },
    };
    const dir = dirMap[e.key];
    if (!dir) return;

    e.preventDefault();

    let best: SeatInventoryNode | null = null;
    let bestScore = Infinity;

    for (const candidate of seats) {
      if (candidate.id === current.id) continue;
      const vx = candidate.x - current.x;
      const vy = candidate.y - current.y;
      const proj = vx * dir.dx + vy * dir.dy;
      if (proj <= 4) continue;
      const ortho = Math.abs(vx * dir.dy - vy * dir.dx);
      const score = proj + ortho * 2.5;
      if (score < bestScore) {
        bestScore = score;
        best = candidate;
      }
    }

    if (best) {
      setFocusedSeatId(best.id);
      seatRefs.current[best.id]?.focus();
    }
  }

  return (
    <div className="space-y-4">
      {/* Legend & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 border border-rule bg-linen px-4 py-3 text-xs">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-full bg-seat-available inline-block" aria-hidden="true" />
            {t("available")}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-full bg-burgundy inline-block" aria-hidden="true" />
            {t("selected")}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 bg-seat-locked inline-block" aria-hidden="true" />
            {t("locked")}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 bg-seat-sold inline-block" aria-hidden="true" />
            {t("sold")}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 border-2 border-[#1D4A5E] inline-block" aria-hidden="true" />
            {t("wheelchair")}
          </span>
        </div>

        <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-ink">
          <input
            type="checkbox"
            checked={showHearingLoop}
            onChange={(e) => setShowHearingLoop(e.target.checked)}
            className="accent-burgundy w-4 h-4"
          />
          {t("hearingLoopToggle")}
        </label>
      </div>

      {/* Wheelchair + Companion 0€ Offer */}
      {companionOfferSeat && onAddCompanionSeat && (
        <div
          role="status"
          className="border border-[#1D4A5E] bg-ivory p-4 flex flex-wrap items-center justify-between gap-3"
        >
          <p className="text-sm text-ink">{t("companionOffer")}</p>
          <button
            type="button"
            onClick={() => onAddCompanionSeat(companionOfferSeat)}
            className="bg-[#1D4A5E] text-ivory px-4 py-2 text-xs font-medium cursor-pointer hover:opacity-90"
          >
            {t("addCompanion")} ({companionOfferSeat.rowLabel}-{companionOfferSeat.seatNumber})
          </button>
        </div>
      )}

      {/* Interactive Zoomable SVG Map */}
      <div className="border border-rule bg-ivory relative overflow-hidden">
        <TransformWrapper
          initialScale={1}
          minScale={0.75}
          maxScale={2.6}
          wheel={{ step: 0.12 }}
        >
          {({ zoomIn, zoomOut, resetTransform }) => (
            <>
              <div className="absolute top-3 right-3 z-10 flex items-center gap-1 bg-ivory border border-rule p-1">
                <button
                  type="button"
                  onClick={() => zoomIn()}
                  aria-label="Zoom in"
                  className="w-8 h-8 text-sm font-mono hover:bg-linen cursor-pointer"
                >
                  +
                </button>
                <button
                  type="button"
                  onClick={() => zoomOut()}
                  aria-label="Zoom out"
                  className="w-8 h-8 text-sm font-mono hover:bg-linen cursor-pointer"
                >
                  −
                </button>
                <button
                  type="button"
                  onClick={() => resetTransform()}
                  aria-label="Reset zoom"
                  className="px-2 h-8 text-xs font-mono hover:bg-linen cursor-pointer"
                >
                  100%
                </button>
              </div>

              <TransformComponent wrapperStyle={{ width: "100%" }}>
                <svg
                  viewBox={`0 0 ${seatMapConfig.viewBoxWidth} ${seatMapConfig.viewBoxHeight}`}
                  className="w-full max-h-[540px] h-auto select-none"
                  role="application"
                  aria-label={t("mapMode")}
                >
                  {/* Stage */}
                  <rect
                    x={seatMapConfig.stageRect.x}
                    y={seatMapConfig.stageRect.y}
                    width={seatMapConfig.stageRect.width}
                    height={seatMapConfig.stageRect.height}
                    fill="#151412"
                  />
                  <text
                    x={
                      seatMapConfig.stageRect.x +
                      seatMapConfig.stageRect.width / 2
                    }
                    y={
                      seatMapConfig.stageRect.y +
                      seatMapConfig.stageRect.height / 2 +
                      5
                    }
                    textAnchor="middle"
                    fill="#F7F5F0"
                    fontSize={12}
                    letterSpacing="3"
                    fontFamily="var(--font-jetbrains), monospace"
                  >
                    {seatMapConfig.stageRect.label || t("stage")}
                  </text>

                  {/* Hearing Loop Polygon */}
                  {showHearingLoop && seatMapConfig.hearingLoopPolygon && (
                    <polygon
                      points={seatMapConfig.hearingLoopPolygon}
                      fill="#1D4A5E"
                      fillOpacity={0.12}
                      stroke="#1D4A5E"
                      strokeWidth={1.5}
                      strokeDasharray="6 4"
                    />
                  )}

                  {/* Section Labels */}
                  {seatMapConfig.sectionLabels.map((lbl) => (
                    <text
                      key={`${lbl.name}-${lbl.x}-${lbl.y}`}
                      x={lbl.x}
                      y={lbl.y}
                      textAnchor="middle"
                      fill="#5C5852"
                      fontSize={12}
                      letterSpacing="1.6"
                      fontFamily="var(--font-jakarta), sans-serif"
                    >
                      {lbl.name.toUpperCase()}
                    </text>
                  ))}

                  {/* Individual Seats */}
                  {seats.map((seat) => {
                    const isSelected = selectedSet.has(seat.id);
                    const isAvailable = seat.status === "available" || seat.isLockedByMe;
                    const isLocked = seat.status === "locked" && !seat.isLockedByMe;
                    const isSold = seat.status === "sold" || seat.status === "house_hold";

                    let fill = "#2D6A4F";
                    if (isSelected) fill = "#7D1D2B";
                    else if (isLocked) fill = "#B07D2B";
                    else if (isSold) fill = "#D4CFC7";
                    else if (seat.isWheelchair || seat.isCompanion) fill = "#1D4A5E";

                    const priceLabel = formatEur(getSeatPriceCents(seat), locale);
                    const statusLabel = isSelected
                      ? t("selected")
                      : isLocked
                        ? t("locked")
                        : isSold
                          ? t("sold")
                          : t("available");

                    const accessibleName = `${seat.section}, rivi ${seat.rowLabel}, paikka ${seat.seatNumber}, hintaluokka ${seat.priceTier} (${priceLabel}), ${statusLabel}${seat.isWheelchair ? `, ${t("wheelchair")}` : ""}${seat.isRestrictedView ? `, ${t("restricted")}` : ""}`;

                    return (
                      <g
                        key={seat.id}
                        ref={(el) => {
                          seatRefs.current[seat.id] = el;
                        }}
                        role="button"
                        tabIndex={focusedSeatId === seat.id ? 0 : -1}
                        aria-label={accessibleName}
                        aria-pressed={isSelected}
                        aria-disabled={!isAvailable && !isSelected}
                        onClick={() => {
                          setFocusedSeatId(seat.id);
                          handleActivateSeat(seat);
                        }}
                        onKeyDown={(e) => handleSeatKeyDown(e, seat)}
                        style={{ cursor: isAvailable || isSelected ? "pointer" : "not-allowed" }}
                        className="outline-none focus-visible:outline-2"
                      >
                        {seat.isWheelchair || seat.isCompanion ? (
                          <rect
                            x={seat.x - 12}
                            y={seat.y - 12}
                            width={24}
                            height={24}
                            rx={3}
                            fill={isSelected ? "#7D1D2B" : fill}
                            stroke={isSelected ? "#151412" : "#FFFFFF"}
                            strokeWidth={isSelected ? 2.5 : 1}
                          />
                        ) : isLocked ? (
                          <rect
                            x={seat.x - 11}
                            y={seat.y - 11}
                            width={22}
                            height={22}
                            rx={2}
                            fill={fill}
                          />
                        ) : (
                          <circle
                            cx={seat.x}
                            cy={seat.y}
                            r={12}
                            fill={fill}
                            stroke={
                              isSelected
                                ? "#151412"
                                : seat.isRestrictedView
                                  ? "#151412"
                                  : "none"
                            }
                            strokeWidth={isSelected ? 2.5 : 1}
                            strokeDasharray={seat.isRestrictedView ? "3 2" : undefined}
                          />
                        )}

                        <text
                          x={seat.x}
                          y={seat.y + 4}
                          textAnchor="middle"
                          fill={isSold ? "#5C5852" : "#FFFFFF"}
                          fontSize={9}
                          fontWeight={600}
                          fontFamily="var(--font-jetbrains), monospace"
                          pointerEvents="none"
                        >
                          {isSold
                            ? "×"
                            : seat.isWheelchair
                              ? "PT"
                              : seat.isCompanion
                                ? "S"
                                : seat.seatNumber}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </TransformComponent>
            </>
          )}
        </TransformWrapper>
      </div>

      {/* Screen reader live announcement */}
      <div className="visually-hidden" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>
    </div>
  );
}
