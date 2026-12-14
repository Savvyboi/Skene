"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { formatEur } from "@/lib/vat";
import type { SupportedLocale } from "@/config/brand";
import type { TheatreRole } from "@/db/schema";

export interface PatronRow {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  marketingTheatreOptIn: boolean;
  marketingCoopOptIn: boolean;
  consentUpdatedAt: string | null;
  consentPolicyVersion: string | null;
  accessibilityNotes: string | null;
  staffNotes: string | null;
  tags: string[];
  anonymizedAt: string | null;
  orderCount: number;
  lifetimeSpendCents: number;
}

export function PatronsClient({
  locale,
  role,
  patrons: initialPatrons,
}: {
  locale: SupportedLocale;
  role: TheatreRole;
  patrons: PatronRow[];
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [tagFilter, setTagFilter] = useState("all");
  const [selected, setSelected] = useState<PatronRow | null>(null);
  const [detailOrders, setDetailOrders] = useState<
    Array<{ id: string; orderNumber: string; totalCents: number; status: string; createdAt: string }>
  >([]);
  const [editTags, setEditTags] = useState("");
  const [editAccessNote, setEditAccessNote] = useState("");
  const [editStaffNote, setEditStaffNote] = useState("");
  const [confirmErase, setConfirmErase] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  const allTags = useMemo(() => {
    const s = new Set<string>();
    for (const p of initialPatrons) {
      for (const t of p.tags) s.add(t);
    }
    return Array.from(s);
  }, [initialPatrons]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return initialPatrons.filter((p) => {
      if (tagFilter !== "all" && !p.tags.includes(tagFilter)) return false;
      if (!q) return true;
      return (
        p.fullName.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q)
      );
    });
  }, [initialPatrons, query, tagFilter]);

  async function openPatron360(p: PatronRow) {
    setSelected(p);
    setEditTags(p.tags.join(", "));
    setEditAccessNote(p.accessibilityNotes ?? "");
    setEditStaffNote(p.staffNotes ?? "");
    setConfirmErase(false);
    setDetailOrders([]);
    dialogRef.current?.showModal();

    const res = await fetch(`/api/crm/patrons/${encodeURIComponent(p.id)}`);
    if (res.ok) {
      const data = await res.json();
      setDetailOrders(data.orders ?? []);
    }
  }

  async function handleSaveNotes(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) return;
    const tags = editTags
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const res = await fetch(`/api/crm/patrons/${encodeURIComponent(selected.id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tags,
        accessibilityNotes: editAccessNote || null,
        staffNotes: editStaffNote || null,
      }),
    });
    if (res.ok) {
      setStatusMsg("Asiakastiedot ja tunnisteet päivitetty.");
      dialogRef.current?.close();
      router.refresh();
    }
  }

  async function handleAnonymize() {
    if (!selected) return;
    const res = await fetch(
      `/api/crm/patrons/${encodeURIComponent(selected.id)}/anonymize`,
      { method: "POST" }
    );
    if (res.ok) {
      setStatusMsg(
        "Asiakkaan henkilötiedot anonymisoitiin (GDPR Art. 17). Kirjanpitotositteet säilytettiin (Kirjanpitolaki 6 v)."
      );
      dialogRef.current?.close();
      router.refresh();
    }
  }

  const canGdprAdmin = role === "theatre_admin" || role === "coop_admin";
  const canEditStaffNotes = role === "theatre_admin" || role === "box_office";

  return (
    <div className="space-y-6">
      {statusMsg && (
        <p role="status" className="border border-seat-available bg-ivory p-4 text-sm text-seat-available">
          {statusMsg}
        </p>
      )}

      <search className="flex flex-wrap gap-3 bg-linen border border-rule p-4">
        <div className="flex-1 min-w-[220px]">
          <label htmlFor="patron-search" className="visually-hidden">
            Hae asiakasta
          </label>
          <input
            id="patron-search"
            type="search"
            placeholder="Hae nimellä tai sähköpostilla..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full border border-rule bg-ivory px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label htmlFor="patron-tag" className="visually-hidden">
            Suodata tunnisteella
          </label>
          <select
            id="patron-tag"
            value={tagFilter}
            onChange={(e) => setTagFilter(e.target.value)}
            className="border border-rule bg-ivory px-3 py-2 text-sm"
          >
            <option value="all">Kaikki segmentit</option>
            {allTags.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
      </search>

      <div className="skene-table-wrap">
        <table className="skene-table skene-table-stack">
          <thead>
            <tr>
              <th scope="col">Asiakas</th>
              <th scope="col">Segmentit</th>
              <th scope="col">Markkinointilupa</th>
              <th scope="col">Tilaukset</th>
              <th scope="col">Elinkaarituotto</th>
              <th scope="col">Profiili</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((p) => (
              <tr key={p.id}>
                <th scope="row">
                  <div className="font-medium text-ink">{p.fullName}</div>
                  <div className="font-mono text-xs text-graphite font-normal">
                    {p.email}
                  </div>
                </th>
                <td data-label="Segmentit">
                  <div className="flex flex-wrap gap-1">
                    {p.anonymizedAt ? (
                      <span className="text-[11px] font-mono bg-linen border border-rule px-2 py-0.5 text-graphite">
                        GDPR-anonymisoitu
                      </span>
                    ) : (
                      p.tags.map((t) => (
                        <span
                          key={t}
                          className="text-[11px] bg-linen border border-rule px-2 py-0.5 text-ink"
                        >
                          {t}
                        </span>
                      ))
                    )}
                  </div>
                </td>
                <td data-label="Lupa" className="text-xs">
                  {p.marketingTheatreOptIn ? "Teatteri ✓" : "Ei lupaa"}
                </td>
                <td data-label="Tilaukset" className="font-mono tabular-nums">
                  {p.orderCount}
                </td>
                <td data-label="Tuotto" className="font-mono tabular-nums">
                  {formatEur(p.lifetimeSpendCents, locale)}
                </td>
                <td data-label="Profiili">
                  <button
                    type="button"
                    onClick={() => openPatron360(p)}
                    className="border border-ink px-3 py-1 text-xs font-medium hover:bg-ink hover:text-ivory cursor-pointer"
                  >
                    Avaa 360°
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Native <dialog> Patron 360 Drawer */}
      <dialog ref={dialogRef} aria-labelledby="patron-360-title">
        {selected && (
          <div className="p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 border-b border-rule pb-3">
              <div>
                <p className="text-xs font-mono uppercase text-graphite">
                  Asiakas 360° · {selected.anonymizedAt ? "ANONYMISOITU" : "AKTIIVINEN"}
                </p>
                <h1 id="patron-360-title" className="font-serif text-2xl text-ink">
                  {selected.fullName}
                </h1>
                <p className="font-mono text-xs text-graphite">{selected.email}</p>
              </div>
              <button
                type="button"
                onClick={() => dialogRef.current?.close()}
                className="border border-rule px-3 py-1 text-xs cursor-pointer"
              >
                Sulje
              </button>
            </div>

            {/* Consent Audit Trail */}
            <div className="bg-linen border border-rule p-3 text-xs space-y-1">
              <div>
                <strong>Teatterimarkkinointi:</strong>{" "}
                {selected.marketingTheatreOptIn ? "Kyllä" : "Ei"} ·{" "}
                <strong>Osuuskuntakalenteri:</strong>{" "}
                {selected.marketingCoopOptIn ? "Kyllä" : "Ei"}
              </div>
              <div className="font-mono text-graphite">
                Suostumusleima: {selected.consentUpdatedAt ?? "—"} ({selected.consentPolicyVersion ?? "—"})
              </div>
            </div>

            {/* Editable CRM Notes & Tags */}
            {canEditStaffNotes && !selected.anonymizedAt && (
              <form onSubmit={handleSaveNotes} className="space-y-3 text-xs">
                <div>
                  <label className="block font-semibold uppercase text-graphite mb-1">
                    Segmenttitunnisteet (pilkulla erotettuna)
                  </label>
                  <input
                    value={editTags}
                    onChange={(e) => setEditTags(e.target.value)}
                    className="w-full border border-rule bg-paper px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold uppercase text-graphite mb-1">
                    Esteettömyystoiveet
                  </label>
                  <input
                    value={editAccessNote}
                    onChange={(e) => setEditAccessNote(e.target.value)}
                    className="w-full border border-rule bg-paper px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold uppercase text-graphite mb-1">
                    Henkilökunnan sisäinen merkintä
                  </label>
                  <textarea
                    rows={2}
                    value={editStaffNote}
                    onChange={(e) => setEditStaffNote(e.target.value)}
                    className="w-full border border-rule bg-paper px-3 py-2 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  className="bg-ink text-ivory px-4 py-2 font-medium cursor-pointer"
                >
                  Tallenna CRM-tiedot
                </button>
              </form>
            )}

            {/* Order History */}
            <div className="space-y-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-graphite">
                Tilaushistoria ({detailOrders.length})
              </h2>
              <ul className="divide-y divide-rule border border-rule bg-paper text-xs">
                {detailOrders.map((o) => (
                  <li key={o.id} className="px-3 py-2 flex justify-between font-mono">
                    <span>
                      {o.orderNumber} ({o.status})
                    </span>
                    <span>{formatEur(o.totalCents, locale)}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* GDPR Export & Right-to-Erasure Controls */}
            {canGdprAdmin && (
              <div className="border-t border-rule pt-4 flex flex-wrap items-center justify-between gap-3">
                <a
                  href={`/api/crm/patrons/${encodeURIComponent(selected.id)}/export`}
                  className="border border-ink px-3 py-2 text-xs font-medium hover:bg-linen"
                >
                  Lataa GDPR-vienti (JSON) ↓
                </a>

                {!selected.anonymizedAt && (
                  <div>
                    {!confirmErase ? (
                      <button
                        type="button"
                        onClick={() => setConfirmErase(true)}
                        className="border border-burgundy text-burgundy px-3 py-2 text-xs font-medium cursor-pointer hover:bg-linen"
                      >
                        Anonymisoi henkilötiedot (GDPR Art. 17)
                      </button>
                    ) : (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmErase(false)}
                          autoFocus
                          className="border border-rule px-3 py-2 text-xs cursor-pointer"
                        >
                          Peruuta
                        </button>
                        <button
                          type="button"
                          onClick={handleAnonymize}
                          className="bg-burgundy text-ivory px-3 py-2 text-xs font-medium cursor-pointer"
                        >
                          Vahvista anonymisointi
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </dialog>
    </div>
  );
}
