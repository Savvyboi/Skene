"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { AuditoriumSeatMap } from "./AuditoriumSeatMap";
import { AccessibleListPicker } from "./AccessibleListPicker";
import { GeneralAdmissionPicker } from "./GeneralAdmissionPicker";
import {
  IntermissionCateringStep,
  type CateringCatalogItem,
} from "./IntermissionCateringStep";
import type {
  PerformanceInventoryResponse,
  SeatInventoryNode,
} from "@/lib/seats/lock-service";
import type { TicketType } from "@/db/schema";
import type { SupportedLocale } from "@/config/brand";
import { formatEur } from "@/lib/vat";
import { computeTierPriceCents } from "@/lib/pricing";

export interface ShowtimeSummary {
  id: string;
  startsAt: string;
  doorsOpenAt: string;
  venueName: string;
  seatingType: "reserved" | "general_admission";
  status: "on_sale" | "sold_out" | "cancelled";
  availableSeats: number;
  kaikukorttiQuota: number;
  kaikukorttiUsed: number;
}

interface ProductionBookingFlowProps {
  locale: SupportedLocale;
  productionSlug: string;
  productionTitle: string;
  theatreId: string;
  theatreName: string;
  showtimes: ShowtimeSummary[];
  initialPerformanceId: string | null;
  cateringItems: CateringCatalogItem[];
}

export function ProductionBookingFlow({
  locale,
  productionSlug,
  productionTitle,
  theatreId,
  theatreName,
  showtimes,
  initialPerformanceId,
  cateringItems,
}: ProductionBookingFlowProps) {
  const tProd = useTranslations("production");
  const tSeat = useTranslations("seatMap");
  const tHome = useTranslations("home");
  const router = useRouter();

  const [selectedPerfId, setSelectedPerfId] = useState<string>(() => {
    if (
      initialPerformanceId &&
      showtimes.some((s) => s.id === initialPerformanceId)
    ) {
      return initialPerformanceId;
    }
    return (
      showtimes.find((s) => s.status !== "sold_out" && s.availableSeats > 0)?.id ??
      showtimes[0]?.id ??
      ""
    );
  });

  const [inventory, setInventory] =
    useState<PerformanceInventoryResponse | null>(null);
  const [loadingInv, setLoadingInv] = useState(false);
  const [viewMode, setViewMode] = useState<"map" | "list">("map");
  const [selectedSeatIds, setSelectedSeatIds] = useState<string[]>([]);
  const [seatTicketTypes, setSeatTicketTypes] = useState<
    Record<string, TicketType>
  >({});
  const [gaQuantity, setGaQuantity] = useState<number>(2);
  const [gaTicketType, setGaTicketType] = useState<TicketType>("standard");
  const [cateringQty, setCateringQty] = useState<Record<string, number>>({});
  const [lockError, setLockError] = useState<string | null>(null);
  const [locking, setLocking] = useState(false);

  useEffect(() => {
    if (!selectedPerfId) return;
    let cancelled = false;
    setLoadingInv(true);
    setSelectedSeatIds([]);
    setSeatTicketTypes({});
    setLockError(null);

    fetch(`/api/performances/${encodeURIComponent(selectedPerfId)}/seats`)
      .then((r) => r.json())
      .then((data: PerformanceInventoryResponse) => {
        if (!cancelled) {
          setInventory(data);
          setLoadingInv(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoadingInv(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedPerfId]);

  const seatById = useMemo(() => {
    const map = new Map<string, SeatInventoryNode>();
    for (const s of inventory?.seats ?? []) map.set(s.id, s);
    return map;
  }, [inventory]);

  function toggleSeat(seat: SeatInventoryNode) {
    setLockError(null);
    setSelectedSeatIds((prev) => {
      if (prev.includes(seat.id)) {
        return prev.filter((id) => id !== seat.id);
      }
      if (prev.length >= 10) {
        setLockError("Enintään 10 paikkaa kerrallaan.");
        return prev;
      }
      setSeatTicketTypes((types) => ({
        ...types,
        [seat.id]: seat.isCompanion ? "companion" : types[seat.id] ?? "standard",
      }));
      return [...prev, seat.id];
    });
  }

  function addCompanionSeat(companion: SeatInventoryNode) {
    setSelectedSeatIds((prev) =>
      prev.includes(companion.id) ? prev : [...prev, companion.id]
    );
    setSeatTicketTypes((prev) => ({
      ...prev,
      [companion.id]: "companion",
    }));
  }

  function applyBestAvailable(ids: string[]) {
    setSelectedSeatIds(ids);
    setSeatTicketTypes((prev) => {
      const next = { ...prev };
      for (const id of ids) {
        if (!next[id]) next[id] = "standard";
      }
      return next;
    });
  }

  const kaikuSelectedCount = useMemo(() => {
    if (inventory?.seatingType === "general_admission") {
      return gaTicketType === "kaikukortti" ? gaQuantity : 0;
    }
    return selectedSeatIds.filter((id) => seatTicketTypes[id] === "kaikukortti")
      .length;
  }, [inventory, gaTicketType, gaQuantity, selectedSeatIds, seatTicketTypes]);

  const estimatedTotalCents = useMemo(() => {
    if (!inventory) return 0;
    let total = 0;

    if (inventory.seatingType === "general_admission") {
      const unit = computeTierPriceCents(
        inventory.pricingTiers.tiers.A,
        gaTicketType,
        inventory.pricingTiers.concessions
      );
      total += unit * gaQuantity;
    } else {
      for (const id of selectedSeatIds) {
        const s = seatById.get(id);
        if (!s) continue;
        const base = inventory.pricingTiers.tiers[s.priceTier];
        const tier = seatTicketTypes[id] ?? "standard";
        total += computeTierPriceCents(
          base,
          tier,
          inventory.pricingTiers.concessions
        );
      }
    }

    for (const item of cateringItems) {
      total += (cateringQty[item.id] ?? 0) * item.priceCents;
    }
    return total;
  }, [
    inventory,
    gaTicketType,
    gaQuantity,
    selectedSeatIds,
    seatById,
    seatTicketTypes,
    cateringItems,
    cateringQty,
  ]);

  async function handleProceedCheckout() {
    if (!inventory) return;
    const isGA = inventory.seatingType === "general_admission";
    if (!isGA && selectedSeatIds.length === 0) return;
    if (isGA && gaQuantity <= 0) return;

    if (kaikuSelectedCount > inventory.kaikukorttiRemaining) {
      setLockError(
        `Kaikukortti-kiintiöstä on jäljellä enää ${inventory.kaikukorttiRemaining} paikkaa.`
      );
      return;
    }

    setLocking(true);
    setLockError(null);

    try {
      const res = await fetch("/api/seats/lock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "lock",
          performanceId: inventory.performanceId,
          seatIds: isGA ? [] : selectedSeatIds,
          gaQuantity: isGA ? gaQuantity : 0,
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        setLockError(
          data.error ??
            "Valitut paikat ehdittiin varata. Päivitämme katsomokartan."
        );
        // Refresh seat inventory so conflicting seat turns amber/sold
        const refreshed = await fetch(
          `/api/performances/${encodeURIComponent(inventory.performanceId)}/seats`
        ).then((r) => r.json());
        setInventory(refreshed);
        if (Array.isArray(data.conflictingSeatIds)) {
          const conflictSet = new Set(data.conflictingSeatIds as string[]);
          setSelectedSeatIds((prev) => prev.filter((id) => !conflictSet.has(id)));
        }
        setLocking(false);
        return;
      }

      const cartPayload = {
        performanceId: inventory.performanceId,
        theatreId,
        theatreName,
        productionSlug,
        productionTitle,
        startsAt: inventory.startsAt,
        venueName: inventory.venueName,
        seatingType: inventory.seatingType,
        lockToken: data.lockToken,
        lockExpiresAt: data.lockExpiresAt,
        seats: isGA
          ? []
          : selectedSeatIds.map((id) => {
              const s = seatById.get(id)!;
              return {
                performanceSeatId: id,
                section: s.section,
                rowLabel: s.rowLabel,
                seatNumber: s.seatNumber,
                priceTier: s.priceTier,
                ticketType: seatTicketTypes[id] ?? "standard",
              };
            }),
        gaQuantity: isGA ? gaQuantity : 0,
        gaTicketType: isGA ? gaTicketType : "standard",
        catering: Object.entries(cateringQty)
          .filter(([, qty]) => qty > 0)
          .map(([cateringItemId, quantity]) => ({ cateringItemId, quantity })),
      };

      sessionStorage.setItem(
        `skene_checkout_${data.lockToken}`,
        JSON.stringify(cartPayload)
      );

      router.push(
        `/${locale}/kassa?lock=${encodeURIComponent(data.lockToken)}`
      );
    } catch {
      setLockError("Paikkavaraus epäonnistui verkkovirheen vuoksi.");
      setLocking(false);
    }
  }

  const intlLoc = locale === "sv" ? "sv-FI" : locale === "en" ? "en-GB" : "fi-FI";

  return (
    <section aria-labelledby="showtimes-heading" className="space-y-8">
      <div className="border-b border-rule pb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="showtimes-heading" className="font-serif text-3xl text-ink">
          {tProd("showtimes")}
        </h2>
        {inventory && (
          <span className="text-xs font-mono text-graphite">
            {tProd("kaikuRemaining", { count: inventory.kaikukorttiRemaining })}
          </span>
        )}
      </div>

      {/* Showtime Picker */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {showtimes.map((st) => {
          const active = st.id === selectedPerfId;
          const soldOut = st.status === "sold_out" || st.availableSeats === 0;
          const dateStr = new Intl.DateTimeFormat(intlLoc, {
            weekday: "short",
            day: "numeric",
            month: "numeric",
            hour: "2-digit",
            minute: "2-digit",
            timeZone: "Europe/Helsinki",
          }).format(new Date(st.startsAt));

          return (
            <button
              key={st.id}
              type="button"
              disabled={soldOut}
              onClick={() => setSelectedPerfId(st.id)}
              aria-pressed={active}
              className={`border p-4 text-left transition-colors cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed ${
                active
                  ? "border-burgundy bg-ivory ring-1 ring-burgundy"
                  : "border-rule bg-ivory hover:border-ink"
              }`}
            >
              <div className="font-mono text-sm font-medium text-ink tabular-nums">
                {dateStr}
              </div>
              <div className="text-xs text-graphite mt-1">{st.venueName}</div>
              <div className="text-xs mt-2 font-medium tabular-nums">
                {soldOut ? (
                  <span className="text-graphite">{tHome("soldOut")}</span>
                ) : (
                  <span className="text-seat-available">
                    {tHome("seatsLeft", { count: st.availableSeats })}
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {loadingInv && (
        <p className="text-sm text-graphite">Ladataan katsomokarttaa...</p>
      )}

      {inventory && !loadingInv && (
        <div className="space-y-6">
          {inventory.seatingType === "general_admission" ? (
            <div className="space-y-4">
              <GeneralAdmissionPicker
                locale={locale}
                capacity={inventory.gaCapacity}
                remaining={inventory.gaRemaining}
                basePriceCents={inventory.pricingTiers.tiers.A}
                quantity={gaQuantity}
                onChangeQuantity={setGaQuantity}
              />
              <div className="border border-rule bg-ivory p-4 flex flex-wrap items-center justify-between gap-3">
                <label
                  htmlFor="ga-tier"
                  className="text-xs font-semibold uppercase tracking-wider text-graphite"
                >
                  {tSeat("ticketType")}
                </label>
                <select
                  id="ga-tier"
                  value={gaTicketType}
                  onChange={(e) => setGaTicketType(e.target.value as TicketType)}
                  className="border border-rule bg-paper px-3 py-2 text-sm min-h-10"
                >
                  <option value="standard">{tSeat("tiers.standard")}</option>
                  <option value="senior">{tSeat("tiers.senior")}</option>
                  <option value="student">{tSeat("tiers.student")}</option>
                  <option value="child">{tSeat("tiers.child")}</option>
                  <option value="professional">{tSeat("tiers.professional")}</option>
                  {inventory.kaikukorttiRemaining > 0 && (
                    <option value="kaikukortti">{tSeat("tiers.kaikukortti")}</option>
                  )}
                </select>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Toggle Map vs Accessible List Mode */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex border border-rule bg-ivory">
                  <button
                    type="button"
                    onClick={() => setViewMode("map")}
                    aria-pressed={viewMode === "map"}
                    className={`px-4 py-2 text-xs font-medium cursor-pointer ${
                      viewMode === "map"
                        ? "bg-ink text-ivory"
                        : "text-ink hover:bg-linen"
                    }`}
                  >
                    {tSeat("mapMode")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode("list")}
                    aria-pressed={viewMode === "list"}
                    className={`px-4 py-2 text-xs font-medium cursor-pointer ${
                      viewMode === "list"
                        ? "bg-ink text-ivory"
                        : "text-ink hover:bg-linen"
                    }`}
                  >
                    {tSeat("listMode")}
                  </button>
                </div>

                <div className="text-xs font-mono text-graphite tabular-nums flex flex-wrap gap-3">
                  <span>A: {formatEur(inventory.pricingTiers.tiers.A, locale)}</span>
                  <span>B: {formatEur(inventory.pricingTiers.tiers.B, locale)}</span>
                  <span>C: {formatEur(inventory.pricingTiers.tiers.C, locale)}</span>
                </div>
              </div>

              {viewMode === "map" ? (
                <AuditoriumSeatMap
                  locale={locale}
                  seatMapConfig={inventory.seatMapConfig}
                  seats={inventory.seats}
                  selectedSeatIds={selectedSeatIds}
                  pricingTiers={inventory.pricingTiers}
                  onToggleSeat={toggleSeat}
                  onAddCompanionSeat={addCompanionSeat}
                />
              ) : (
                <AccessibleListPicker
                  locale={locale}
                  seats={inventory.seats}
                  pricingTiers={inventory.pricingTiers}
                  onApplySelection={applyBestAvailable}
                />
              )}

              {/* Selected Seats & Per-Seat Ticket Tier Selector */}
              {selectedSeatIds.length > 0 && (
                <div className="border border-rule bg-ivory p-5 space-y-3">
                  <h3 className="font-serif text-xl text-ink border-b border-rule pb-2">
                    {tSeat("selectedSummary", { count: selectedSeatIds.length })}
                  </h3>
                  <ul className="divide-y divide-rule">
                    {selectedSeatIds.map((id) => {
                      const s = seatById.get(id);
                      if (!s) return null;
                      const tier = seatTicketTypes[id] ?? "standard";
                      const price = computeTierPriceCents(
                        inventory.pricingTiers.tiers[s.priceTier],
                        tier,
                        inventory.pricingTiers.concessions
                      );
                      return (
                        <li
                          key={id}
                          className="py-2.5 flex flex-wrap items-center justify-between gap-3 text-sm"
                        >
                          <div>
                            <span className="font-mono font-medium">
                              {s.section} · Rivi {s.rowLabel} · Paikka {s.seatNumber}
                            </span>
                            {s.isWheelchair && (
                              <span className="ml-2 text-xs text-[#1D4A5E] font-medium">
                                ({tSeat("wheelchair")})
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-3">
                            <label htmlFor={`tier-${id}`} className="visually-hidden">
                              {tSeat("ticketType")}
                            </label>
                            <select
                              id={`tier-${id}`}
                              value={tier}
                              onChange={(e) =>
                                setSeatTicketTypes((prev) => ({
                                  ...prev,
                                  [id]: e.target.value as TicketType,
                                }))
                              }
                              className="border border-rule bg-paper px-2.5 py-1.5 text-xs min-h-9"
                            >
                              <option value="standard">{tSeat("tiers.standard")}</option>
                              <option value="senior">{tSeat("tiers.senior")}</option>
                              <option value="student">{tSeat("tiers.student")}</option>
                              <option value="child">{tSeat("tiers.child")}</option>
                              <option value="professional">{tSeat("tiers.professional")}</option>
                              {s.isCompanion && (
                                <option value="companion">{tSeat("tiers.companion")}</option>
                              )}
                              {inventory.kaikukorttiRemaining > 0 && (
                                <option value="kaikukortti">{tSeat("tiers.kaikukortti")}</option>
                              )}
                            </select>
                            <span className="font-mono tabular-nums w-20 text-right">
                              {formatEur(price, locale)}
                            </span>
                            <button
                              type="button"
                              onClick={() => toggleSeat(s)}
                              aria-label={`Poista paikka ${s.rowLabel}-${s.seatNumber}`}
                              className="text-xs text-graphite hover:text-burgundy underline cursor-pointer"
                            >
                              ×
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Intermission Catering Pre-order */}
          <IntermissionCateringStep
            locale={locale}
            items={cateringItems}
            quantities={cateringQty}
            onChangeQuantity={(id, qty) =>
              setCateringQty((prev) => ({ ...prev, [id]: qty }))
            }
          />

          {lockError && (
            <div
              role="alert"
              className="border border-burgundy bg-ivory p-4 text-sm text-burgundy font-medium"
            >
              {lockError}
            </div>
          )}

          {/* Sticky Summary & Lock CTA */}
          <div className="border border-rule bg-linen p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-0.5 tabular-nums">
              <div className="text-xs uppercase tracking-wider text-graphite">
                {inventory.seatingType === "general_admission"
                  ? `${gaQuantity} lippua`
                  : tSeat("selectedSummary", { count: selectedSeatIds.length })}
              </div>
              <div className="font-mono text-2xl font-medium text-ink">
                {formatEur(estimatedTotalCents, locale)}
              </div>
            </div>

            <button
              type="button"
              disabled={
                locking ||
                (inventory.seatingType === "reserved" &&
                  selectedSeatIds.length === 0) ||
                (inventory.seatingType === "general_admission" && gaQuantity <= 0)
              }
              onClick={handleProceedCheckout}
              className="bg-burgundy hover:bg-burgundy-hover text-ivory px-6 py-3.5 text-sm font-medium transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {locking ? tSeat("locking") : `${tSeat("proceedCheckout")} →`}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
