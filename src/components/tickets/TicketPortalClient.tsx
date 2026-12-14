"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import QRCode from "qrcode";
import { formatEur } from "@/lib/vat";
import type { SupportedLocale } from "@/config/brand";
import type { OrderVatBreakdownItem } from "@/db/schema";

interface HydratedTicket {
  id: string;
  productionTitle: string;
  venueName: string;
  startsAtIso: string;
  seatLabel: string;
  ticketType: string;
  attendeeName: string;
  isPersonalBenefit: boolean;
  kaikukorttiMasked: string | null;
  qrVersion: number;
  status: string;
  qrToken: string;
  qrSvg: string;
}

export function TicketPortalClient({
  locale,
  rawToken,
  order,
  theatre,
  items,
  tickets: initialTickets,
  seasonPasses,
}: {
  locale: SupportedLocale;
  rawToken: string;
  order: {
    id: string;
    orderNumber: string;
    status: string;
    totalCents: number;
    foyerTableNumber: string | null;
    vatBreakdown: OrderVatBreakdownItem[];
  };
  theatre: { name: string; businessId: string; address: string };
  items: Array<{
    id: string;
    itemType: string;
    description: string;
    quantity: number;
    unitPriceCents: number;
  }>;
  tickets: HydratedTicket[];
  seasonPasses: Array<{ code: string; remainingCredits: number }>;
}) {
  const t = useTranslations("tickets");
  const [ticketList, setTicketList] = useState(initialTickets);
  const [transferInputs, setTransferInputs] = useState<Record<string, string>>({});
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  async function handleTransfer(ticketId: string) {
    const nextName = transferInputs[ticketId]?.trim();
    if (!nextName) return;

    const res = await fetch(`/api/tickets/${encodeURIComponent(ticketId)}/transfer`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: rawToken, attendeeName: nextName }),
    });
    const data = await res.json();
    if (!res.ok) {
      setStatusMsg(data.error ?? "Siirto epäonnistui");
      return;
    }

    const newSvg = await QRCode.toString(data.qrToken, {
      type: "svg",
      margin: 1,
      width: 160,
      color: { dark: "#151412", light: "#FFFFFF" },
    });

    setTicketList((prev) =>
      prev.map((tk) =>
        tk.id === ticketId
          ? {
              ...tk,
              attendeeName: data.attendeeName,
              qrVersion: data.qrVersion,
              qrToken: data.qrToken,
              qrSvg: newSvg,
            }
          : tk
      )
    );
    setTransferInputs((prev) => ({ ...prev, [ticketId]: "" }));
    setStatusMsg(
      `Lippu siirretty henkilölle ${data.attendeeName}. Vanha QR-koodi on mitätöity (versio ${data.qrVersion}).`
    );
  }

  const firstTicketId = ticketList[0]?.id;

  return (
    <main className="mx-auto max-w-4xl px-4 sm:px-6 py-10 space-y-8">
      <div className="border-b border-rule pb-4 flex flex-wrap items-baseline justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.14em] text-graphite">
            {theatre.name} · {t("orderNumber")}:{" "}
            <span className="font-mono text-ink">{order.orderNumber}</span>
          </p>
          <h1 className="font-serif text-4xl font-normal text-ink mt-1">
            {t("portalTitle")}
          </h1>
        </div>

        {firstTicketId && (
          <a
            href={`/api/tickets/${encodeURIComponent(firstTicketId)}/pdf?token=${encodeURIComponent(rawToken)}`}
            className="bg-burgundy hover:bg-burgundy-hover text-ivory px-4 py-2.5 text-sm font-medium"
          >
            {t("downloadPdf")} ↓
          </a>
        )}
      </div>

      {statusMsg && (
        <p
          role="status"
          className="border border-seat-available bg-ivory p-4 text-sm text-seat-available font-medium"
        >
          {statusMsg}
        </p>
      )}

      {order.foyerTableNumber && (
        <div className="border border-rule bg-linen p-4 text-sm">
          <strong>{t("foyerTable")}:</strong>{" "}
          <span className="font-mono">{order.foyerTableNumber}</span>
        </div>
      )}

      {seasonPasses.length > 0 && (
        <div className="border border-rule bg-ivory p-5 space-y-2">
          <h2 className="font-serif text-2xl text-ink">Sarjalippukoodisi</h2>
          {seasonPasses.map((sp) => (
            <div key={sp.code} className="flex items-center justify-between text-sm">
              <code className="font-mono text-base font-semibold bg-linen px-3 py-1 border border-rule">
                {sp.code}
              </code>
              <span className="font-mono">{sp.remainingCredits} lippua jäljellä</span>
            </div>
          ))}
        </div>
      )}

      {/* Tickets */}
      <div className="space-y-4">
        {ticketList.map((tk) => (
          <article
            key={tk.id}
            className="border border-rule bg-ivory p-5 sm:p-6 grid grid-cols-1 md:grid-cols-12 gap-6 items-center"
          >
            <div className="md:col-span-8 space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-graphite uppercase">
                <span>{tk.venueName}</span>
                <span>·</span>
                <span>QR v{tk.qrVersion}</span>
                {tk.status === "checked_in" && (
                  <span className="px-2 py-0.5 bg-linen text-seat-available border border-seat-available/30">
                    Skannattu ovella
                  </span>
                )}
              </div>
              <h2 className="font-serif text-2xl text-ink">
                {tk.productionTitle}
              </h2>
              <p className="text-sm font-mono text-ink">{tk.seatLabel}</p>
              <p className="text-sm text-graphite">
                {new Intl.DateTimeFormat("fi-FI", {
                  dateStyle: "full",
                  timeStyle: "short",
                  timeZone: "Europe/Helsinki",
                }).format(new Date(tk.startsAtIso))}
              </p>
              <p className="text-xs text-graphite">
                Lipputyyppi: <strong className="text-ink">{tk.ticketType}</strong> ·
                Haltija: <strong className="text-ink">{tk.attendeeName}</strong>
                {tk.kaikukorttiMasked && ` · ${tk.kaikukorttiMasked}`}
              </p>

              {/* Self-Service Transfer (blocked for Epassi personal benefit & Kaikukortti) */}
              <div className="pt-3 border-t border-rule mt-3">
                {tk.isPersonalBenefit || tk.ticketType === "kaikukortti" ? (
                  <p className="text-xs text-graphite">{t("transferBlocked")}</p>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <label htmlFor={`tr-${tk.id}`} className="visually-hidden">
                      {t("newAttendee")}
                    </label>
                    <input
                      id={`tr-${tk.id}`}
                      type="text"
                      placeholder={t("newAttendee")}
                      value={transferInputs[tk.id] ?? ""}
                      onChange={(e) =>
                        setTransferInputs((prev) => ({
                          ...prev,
                          [tk.id]: e.target.value,
                        }))
                      }
                      className="border border-rule bg-paper px-3 py-1.5 text-xs min-h-9"
                    />
                    <button
                      type="button"
                      onClick={() => handleTransfer(tk.id)}
                      className="border border-ink px-3 py-1.5 text-xs font-medium hover:bg-ink hover:text-ivory cursor-pointer"
                    >
                      {t("transferBtn")}
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="md:col-span-4 flex flex-col items-center gap-2 border-t md:border-t-0 md:border-l border-rule pt-4 md:pt-0 md:pl-4">
              <div
                aria-label={`QR-lippu ${tk.seatLabel}`}
                dangerouslySetInnerHTML={{ __html: tk.qrSvg }}
              />
              <code className="text-[10px] font-mono text-graphite break-all text-center max-w-[180px]">
                {tk.qrToken.slice(0, 28)}…
              </code>
            </div>
          </article>
        ))}
      </div>

      {/* Finnish Accounting Receipt */}
      <section className="border border-rule bg-ivory p-6 space-y-4">
        <div className="flex flex-wrap justify-between gap-2 border-b border-rule pb-3">
          <h2 className="font-serif text-2xl text-ink">{t("receiptTitle")}</h2>
          <span className="font-mono text-xs text-graphite">
            {t("businessId")}: {theatre.businessId} · {theatre.address}
          </span>
        </div>

        <ul className="divide-y divide-rule text-sm">
          {items.map((i) => (
            <li key={i.id} className="py-2 flex justify-between tabular-nums">
              <span>
                {i.quantity}× {i.description}
              </span>
              <span className="font-mono">
                {formatEur(i.quantity * i.unitPriceCents, locale)}
              </span>
            </li>
          ))}
        </ul>

        <div className="border-t border-rule pt-3 space-y-1 text-xs text-graphite tabular-nums">
          {order.vatBreakdown.map((v) => (
            <div key={v.vatRateBps} className="flex justify-between">
              <span>ALV {v.vatPercentLabel}</span>
              <span className="font-mono">
                Veroton {formatEur(v.netCents, locale)} · ALV{" "}
                {formatEur(v.vatCents, locale)} · Brutto{" "}
                {formatEur(v.grossCents, locale)}
              </span>
            </div>
          ))}
        </div>

        <div className="border-t border-ink pt-3 flex justify-between items-baseline tabular-nums">
          <span className="font-serif text-xl">Maksettu yhteensä</span>
          <span className="font-mono text-2xl font-semibold">
            {formatEur(order.totalCents, locale)}
          </span>
        </div>
      </section>
    </main>
  );
}
