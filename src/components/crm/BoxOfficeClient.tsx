"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { PerformanceInventoryResponse, SeatInventoryNode } from "@/lib/seats/lock-service";
import { formatEur } from "@/lib/vat";
import type { SupportedLocale } from "@/config/brand";

interface BoxOfficeClientProps {
  locale: SupportedLocale;
  performances: Array<{
    id: string;
    productionTitle: string;
    venueName: string;
    startsAtIso: string;
    seatingType: string;
  }>;
  groups: Array<{
    id: string;
    organizationName: string;
    contactName: string;
    contactEmail: string;
    invoiceReference: string;
    seatCount: number;
    totalCents: number;
    dueAtIso: string;
    status: string;
  }>;
}

export function BoxOfficeClient({
  locale,
  performances,
  groups,
}: BoxOfficeClientProps) {
  const router = useRouter();
  const [selectedPerfId, setSelectedPerfId] = useState(
    performances.find((p) => p.seatingType === "reserved")?.id ??
      performances[0]?.id ??
      ""
  );
  const [inventory, setInventory] = useState<PerformanceInventoryResponse | null>(
    null
  );
  const [selectedSeatIds, setSelectedSeatIds] = useState<string[]>([]);
  const [mode, setMode] = useState<"sale" | "group">("sale");
  const [paymentType, setPaymentType] = useState<
    "box_office_card" | "box_office_cash" | "comp"
  >("box_office_card");
  const [patronName, setPatronName] = useState("");
  const [patronEmail, setPatronEmail] = useState("");

  // Group reservation fields
  const [orgName, setOrgName] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [invoiceRef, setInvoiceRef] = useState("RYHMA-2027-01");
  const [dueDays, setDueDays] = useState(14);

  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedPerfId) return;
    setSelectedSeatIds([]);
    fetch(`/api/performances/${encodeURIComponent(selectedPerfId)}/seats`)
      .then((r) => r.json())
      .then((d: PerformanceInventoryResponse) => setInventory(d))
      .catch(() => {});
  }, [selectedPerfId]);

  function toggleSeat(seat: SeatInventoryNode) {
    if (seat.status !== "available") return;
    setSelectedSeatIds((prev) =>
      prev.includes(seat.id) ? prev.filter((id) => id !== seat.id) : [...prev, seat.id]
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (selectedSeatIds.length === 0) return;
    setStatusMsg(null);

    if (mode === "sale") {
      const res = await fetch("/api/crm/box-office/sale", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          performanceId: selectedPerfId,
          seatIds: selectedSeatIds,
          paymentType,
          patronName,
          patronEmail,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusMsg(data.error ?? "Myynti epäonnistui");
        return;
      }
      setStatusMsg(
        `Myynti valmis (${data.orderNumber}). Lippuportaali: /${locale}/liput/${data.rawToken}`
      );
      setSelectedSeatIds([]);
      router.refresh();
    } else {
      const res = await fetch("/api/crm/groups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          performanceId: selectedPerfId,
          seatIds: selectedSeatIds,
          organizationName: orgName,
          contactName,
          contactEmail,
          invoiceReference: invoiceRef,
          dueDays,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusMsg(data.error ?? "Ryhmävaraus epäonnistui");
        return;
      }
      setStatusMsg(`Ryhmävaraus luotu (${data.group.organizationName}, ${data.group.seatCount} paikkaa).`);
      setSelectedSeatIds([]);
      router.refresh();
    }
  }

  async function handleGroupAction(groupId: string, action: "mark_paid" | "release") {
    const res = await fetch(`/api/crm/groups/${encodeURIComponent(groupId)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const data = await res.json();
    if (res.ok) {
      setStatusMsg(
        action === "mark_paid"
          ? `Ryhmävaraus merkitty maksetuksi (${data.orderNumber}).`
          : "Ryhmävarauksen paikat vapautettu myyntiin."
      );
      router.refresh();
    }
  }

  return (
    <div className="space-y-8">
      {statusMsg && (
        <p role="status" className="border border-seat-available bg-ivory p-4 text-sm text-seat-available font-medium">
          {statusMsg}
        </p>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 border border-rule bg-ivory p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule pb-3">
            <h2 className="font-serif text-2xl text-ink">Paikkavalinta kassalla</h2>
            <select
              aria-label="Valitse näytös"
              value={selectedPerfId}
              onChange={(e) => setSelectedPerfId(e.target.value)}
              className="border border-rule bg-paper px-3 py-1.5 text-xs"
            >
              {performances.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.productionTitle} ·{" "}
                  {new Intl.DateTimeFormat("fi-FI", {
                    dateStyle: "short",
                    timeStyle: "short",
                    timeZone: "Europe/Helsinki",
                  }).format(new Date(p.startsAtIso))}
                </option>
              ))}
            </select>
          </div>

          {inventory && inventory.seatingType === "reserved" ? (
            <svg
              viewBox={`0 0 ${inventory.seatMapConfig.viewBoxWidth} ${inventory.seatMapConfig.viewBoxHeight}`}
              className="w-full max-h-[420px] h-auto border border-rule bg-paper"
            >
              <rect
                x={inventory.seatMapConfig.stageRect.x}
                y={inventory.seatMapConfig.stageRect.y}
                width={inventory.seatMapConfig.stageRect.width}
                height={inventory.seatMapConfig.stageRect.height}
                fill="#151412"
              />
              {inventory.seats.map((seat) => {
                const isSel = selectedSeatIds.includes(seat.id);
                let fill = "#2D6A4F";
                if (isSel) fill = "#7D1D2B";
                else if (seat.status === "sold" || seat.status === "house_hold") fill = "#D4CFC7";
                else if (seat.status === "locked") fill = "#B07D2B";

                return (
                  <g
                    key={seat.id}
                    onClick={() => toggleSeat(seat)}
                    style={{ cursor: seat.status === "available" ? "pointer" : "not-allowed" }}
                  >
                    <circle cx={seat.x} cy={seat.y} r={11} fill={fill} />
                    <text
                      x={seat.x}
                      y={seat.y + 3.5}
                      textAnchor="middle"
                      fill={seat.status === "available" || isSel ? "#FFFFFF" : "#5C5852"}
                      fontSize={8}
                      fontFamily="var(--font-jetbrains), monospace"
                    >
                      {seat.seatNumber}
                    </text>
                  </g>
                );
              })}
            </svg>
          ) : (
            <p className="text-sm text-graphite">
              Valitse numeroitu näytös paikkamyyntiä varten.
            </p>
          )}
        </div>

        {/* Right Side: POS Sale vs Group Reservation Hold */}
        <form
          onSubmit={handleSubmit}
          className="xl:col-span-5 border border-rule bg-ivory p-5 space-y-4"
        >
          <div className="flex border border-rule">
            <button
              type="button"
              onClick={() => setMode("sale")}
              className={`flex-1 py-2 text-xs font-medium cursor-pointer ${
                mode === "sale" ? "bg-ink text-ivory" : "bg-paper text-ink"
              }`}
            >
              Välitön kassamyynti
            </button>
            <button
              type="button"
              onClick={() => setMode("group")}
              className={`flex-1 py-2 text-xs font-medium cursor-pointer ${
                mode === "group" ? "bg-ink text-ivory" : "bg-paper text-ink"
              }`}
            >
              Ryhmävaraus (Lasku)
            </button>
          </div>

          <div className="text-xs font-mono bg-linen border border-rule p-3">
            Valittu: <strong>{selectedSeatIds.length}</strong> paikkaa
          </div>

          {mode === "sale" ? (
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold uppercase text-graphite mb-1">
                  Maksutapa kassalla
                </label>
                <select
                  value={paymentType}
                  onChange={(e) =>
                    setPaymentType(e.target.value as "box_office_card" | "box_office_cash" | "comp")
                  }
                  className="w-full border border-rule bg-paper px-3 py-2 text-sm"
                >
                  <option value="box_office_card">Maksupääte (Kortti)</option>
                  <option value="box_office_cash">Käteinen</option>
                  <option value="comp">Vapaalippu / Kutsuvieras (0 €)</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold uppercase text-graphite mb-1">
                  Asiakkaan nimi
                </label>
                <input
                  required
                  value={patronName}
                  onChange={(e) => setPatronName(e.target.value)}
                  className="w-full border border-rule bg-paper px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block font-semibold uppercase text-graphite mb-1">
                  Sähköposti
                </label>
                <input
                  type="email"
                  required
                  value={patronEmail}
                  onChange={(e) => setPatronEmail(e.target.value)}
                  className="w-full border border-rule bg-paper px-3 py-2 text-sm"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold uppercase text-graphite mb-1">
                  Ryhmä / Koulu / Yritys
                </label>
                <input
                  required
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  className="w-full border border-rule bg-paper px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block font-semibold uppercase text-graphite mb-1">
                  Yhteyshenkilö
                </label>
                <input
                  required
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  className="w-full border border-rule bg-paper px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block font-semibold uppercase text-graphite mb-1">
                  Yhteyshenkilön sähköposti
                </label>
                <input
                  type="email"
                  required
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  className="w-full border border-rule bg-paper px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold uppercase text-graphite mb-1">
                    Laskuviite
                  </label>
                  <input
                    required
                    value={invoiceRef}
                    onChange={(e) => setInvoiceRef(e.target.value)}
                    className="w-full border border-rule bg-paper px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold uppercase text-graphite mb-1">
                    Eräpäivä (vrk)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={dueDays}
                    onChange={(e) => setDueDays(Number(e.target.value))}
                    className="w-full border border-rule bg-paper px-3 py-2 text-sm font-mono"
                  />
                </div>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={selectedSeatIds.length === 0}
            className="w-full bg-burgundy hover:bg-burgundy-hover text-ivory py-3 text-sm font-medium cursor-pointer disabled:opacity-50"
          >
            {mode === "sale" ? "Myy liput & tulosta QR" : "Luo ryhmävaraus"}
          </button>
        </form>
      </div>

      {/* Group Reservations Table */}
      <section className="space-y-3">
        <h2 className="font-serif text-2xl text-ink border-b border-rule pb-2">
          Ryhmävaraukset
        </h2>
        <div className="skene-table-wrap">
          <table className="skene-table skene-table-stack">
            <thead>
              <tr>
                <th scope="col">Organisaatio</th>
                <th scope="col">Viite</th>
                <th scope="col">Paikat</th>
                <th scope="col">Summa</th>
                <th scope="col">Eräpäivä</th>
                <th scope="col">Tila / Toiminnot</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => (
                <tr key={g.id}>
                  <th scope="row">
                    <div className="font-medium text-ink">{g.organizationName}</div>
                    <div className="text-xs text-graphite font-normal">
                      {g.contactName}
                    </div>
                  </th>
                  <td data-label="Viite" className="font-mono text-xs">
                    {g.invoiceReference}
                  </td>
                  <td data-label="Paikat" className="font-mono tabular-nums">
                    {g.seatCount}
                  </td>
                  <td data-label="Summa" className="font-mono tabular-nums">
                    {formatEur(g.totalCents, locale)}
                  </td>
                  <td data-label="Eräpäivä" className="font-mono text-xs">
                    {g.dueAtIso.slice(0, 10)}
                  </td>
                  <td data-label="Tila">
                    {g.status === "active_hold" ? (
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => handleGroupAction(g.id, "mark_paid")}
                          className="bg-seat-available text-ivory px-2.5 py-1 text-xs cursor-pointer"
                        >
                          Merkitse maksetuksi
                        </button>
                        <button
                          type="button"
                          onClick={() => handleGroupAction(g.id, "release")}
                          className="border border-burgundy text-burgundy px-2.5 py-1 text-xs cursor-pointer"
                        >
                          Vapauta
                        </button>
                      </div>
                    ) : (
                      <span className="font-mono text-xs uppercase text-graphite">
                        {g.status}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
