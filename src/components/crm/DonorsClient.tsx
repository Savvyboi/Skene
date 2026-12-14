"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { formatEur } from "@/lib/vat";
import type { SupportedLocale } from "@/config/brand";
import type { DonorStage } from "@/db/schema";

const STAGES: Array<{ key: DonorStage; label: string }> = [
  { key: "prospect", label: "Prospekti" },
  { key: "conversation", label: "Keskustelu" },
  { key: "ask", label: "Pyyntö" },
  { key: "pledged", label: "Sitoumus" },
  { key: "thanked", label: "Kiitetty" },
];

export interface DonorCard {
  id: string;
  title: string;
  supporterName: string;
  stage: DonorStage;
  askAmountCents: number;
  pledgedAmountCents: number;
  notes: string | null;
}

export function DonorsClient({
  locale,
  opportunities,
}: {
  locale: SupportedLocale;
  opportunities: DonorCard[];
}) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [supporterName, setSupporterName] = useState("");
  const [askEur, setAskEur] = useState("1000");

  const totalAsk = opportunities.reduce((a, b) => a + b.askAmountCents, 0);
  const totalPledged = opportunities.reduce((a, b) => a + b.pledgedAmountCents, 0);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/crm/donors", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title,
        supporterName,
        askAmountCents: Math.round(Number(askEur) * 100),
      }),
    });
    if (res.ok) {
      setTitle("");
      setSupporterName("");
      router.refresh();
    }
  }

  async function moveStage(card: DonorCard, stage: DonorStage) {
    const pledgedAmountCents =
      stage === "pledged" || stage === "thanked"
        ? Math.max(card.pledgedAmountCents, card.askAmountCents)
        : card.pledgedAmountCents;

    await fetch(`/api/crm/donors/${encodeURIComponent(card.id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stage, pledgedAmountCents }),
    });
    router.refresh();
  }

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="border border-rule bg-ivory p-4">
          <div className="text-xs uppercase text-graphite">Haussa yhteensä</div>
          <div className="font-mono text-2xl font-medium tabular-nums">
            {formatEur(totalAsk, locale)}
          </div>
        </div>
        <div className="border border-rule bg-ivory p-4">
          <div className="text-xs uppercase text-graphite">Sitoumukset</div>
          <div className="font-mono text-2xl font-medium text-seat-available tabular-nums">
            {formatEur(totalPledged, locale)}
          </div>
        </div>
      </div>

      {/* 5-Column Kanban */}
      <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-5 gap-3">
        {STAGES.map((st) => {
          const cards = opportunities.filter((o) => o.stage === st.key);
          return (
            <section
              key={st.key}
              className="border border-rule bg-linen p-3 space-y-3 min-h-[240px]"
            >
              <header className="flex justify-between items-center border-b border-rule pb-2">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-ink">
                  {st.label}
                </h2>
                <span className="font-mono text-xs text-graphite">
                  {cards.length}
                </span>
              </header>

              <div className="space-y-2.5">
                {cards.map((c) => {
                  const idx = STAGES.findIndex((s) => s.key === c.stage);
                  const nextStage = STAGES[idx + 1]?.key;
                  const prevStage = STAGES[idx - 1]?.key;
                  return (
                    <article
                      key={c.id}
                      className="border border-rule bg-ivory p-3 space-y-1.5 text-xs"
                    >
                      <div className="font-medium text-ink">{c.title}</div>
                      <div className="text-graphite">{c.supporterName}</div>
                      <div className="font-mono tabular-nums text-ink">
                        {formatEur(c.askAmountCents, locale)}
                      </div>
                      <div className="flex justify-between pt-2 border-t border-rule/60">
                        {prevStage ? (
                          <button
                            type="button"
                            onClick={() => moveStage(c, prevStage)}
                            className="underline text-graphite hover:text-ink cursor-pointer"
                          >
                            ← Takaisin
                          </button>
                        ) : (
                          <span />
                        )}
                        {nextStage && (
                          <button
                            type="button"
                            onClick={() => moveStage(c, nextStage)}
                            className="underline text-burgundy font-medium cursor-pointer"
                          >
                            Seuraava →
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>

      <form onSubmit={handleCreate} className="border border-rule bg-ivory p-5 space-y-3">
        <h2 className="font-serif text-xl text-ink">Lisää tukija- tai apurahamahdollisuus</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <input
            required
            placeholder="Hankkeen nimi"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="border border-rule bg-paper px-3 py-2 text-sm"
          />
          <input
            required
            placeholder="Tukija / säätiö"
            value={supporterName}
            onChange={(e) => setSupporterName(e.target.value)}
            className="border border-rule bg-paper px-3 py-2 text-sm"
          />
          <div className="flex gap-2">
            <input
              type="number"
              required
              value={askEur}
              onChange={(e) => setAskEur(e.target.value)}
              className="w-28 border border-rule bg-paper px-3 py-2 text-sm font-mono"
            />
            <button
              type="submit"
              className="flex-1 bg-ink text-ivory px-4 py-2 font-medium cursor-pointer hover:bg-burgundy"
            >
              + Lisää
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
