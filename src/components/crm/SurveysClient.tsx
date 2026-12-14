"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

interface SurveysClientProps {
  locale: string;
  productions: Array<{ id: string; title: string }>;
  surveys: Array<{
    id: string;
    title: string;
    productionTitle: string;
    questionPrompt: string;
    sentCount: number;
    avgNps: number | null;
    responses: Array<{ id: string; npsScore: number; comment: string | null }>;
  }>;
}

export function SurveysClient({
  locale,
  productions,
  surveys,
}: SurveysClientProps) {
  const router = useRouter();
  const [prodId, setProdId] = useState(productions[0]?.id ?? "");
  const [title, setTitle] = useState("");
  const [prompt, setPrompt] = useState(
    "Kuinka todennäköisesti suosittelisit esitystä ystävälle? (0–10)"
  );
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/crm/surveys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create",
        productionId: prodId,
        title,
        questionPrompt: prompt,
      }),
    });
    if (res.ok) {
      setTitle("");
      setStatusMsg("Kysely luotu.");
      router.refresh();
    }
  }

  async function triggerSend(surveyId: string) {
    const res = await fetch("/api/crm/surveys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "send_trigger", surveyId, locale }),
    });
    const data = await res.json();
    if (res.ok) {
      setStatusMsg(
        `Lähetetty ${data.sent} automatisoitua esityksen jälkeistä kyselyä Demo-postiin.`
      );
      router.refresh();
    }
  }

  return (
    <div className="space-y-8">
      {statusMsg && (
        <p role="status" className="border border-seat-available bg-ivory p-4 text-sm text-seat-available">
          {statusMsg}
        </p>
      )}

      <div className="space-y-4">
        {surveys.map((s) => (
          <article key={s.id} className="border border-rule bg-ivory p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-rule pb-3">
              <div>
                <p className="text-xs uppercase tracking-wider text-graphite">
                  {s.productionTitle}
                </p>
                <h2 className="font-serif text-2xl text-ink">{s.title}</h2>
                <p className="text-xs text-graphite mt-1">{s.questionPrompt}</p>
              </div>
              <div className="flex items-center gap-3">
                <div className="text-right tabular-nums">
                  <div className="text-[11px] uppercase text-graphite">Keskiarvo</div>
                  <div className="font-mono text-2xl font-semibold text-ink">
                    {s.avgNps !== null ? `${s.avgNps.toFixed(1)} / 10` : "—"}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => triggerSend(s.id)}
                  className="bg-ink hover:bg-burgundy text-ivory px-3 py-2 text-xs font-medium cursor-pointer"
                >
                  Lähetä katsojille ({s.sentCount})
                </button>
                <Link
                  href={`/${locale}/kysely/${s.id}`}
                  className="border border-rule px-3 py-2 text-xs hover:bg-linen"
                >
                  Avaa lomake →
                </Link>
              </div>
            </div>

            {s.responses.length > 0 && (
              <ul className="divide-y divide-rule text-xs">
                {s.responses.map((r) => (
                  <li key={r.id} className="py-2 flex justify-between gap-4">
                    <span className="text-ink">{r.comment ?? "(Ei kommenttia)"}</span>
                    <span className="font-mono font-semibold tabular-nums shrink-0">
                      {r.npsScore} / 10
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </article>
        ))}
      </div>

      <form onSubmit={handleCreate} className="border border-rule bg-ivory p-6 space-y-3">
        <h2 className="font-serif text-2xl text-ink border-b border-rule pb-2">
          Luo uusi katsojakysely
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="sv-prod" className="text-xs font-semibold uppercase text-graphite block mb-1">
              Tuotanto
            </label>
            <select
              id="sv-prod"
              value={prodId}
              onChange={(e) => setProdId(e.target.value)}
              className="w-full border border-rule bg-paper px-3 py-2 text-sm"
            >
              {productions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="sv-title" className="text-xs font-semibold uppercase text-graphite block mb-1">
              Kyselyn otsikko
            </label>
            <input
              id="sv-title"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full border border-rule bg-paper px-3 py-2 text-sm"
            />
          </div>
        </div>
        <div>
          <label htmlFor="sv-prompt" className="text-xs font-semibold uppercase text-graphite block mb-1">
            Kysymys
          </label>
          <input
            id="sv-prompt"
            required
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            className="w-full border border-rule bg-paper px-3 py-2 text-sm"
          />
        </div>
        <button
          type="submit"
          className="bg-burgundy hover:bg-burgundy-hover text-ivory px-4 py-2 text-xs font-medium cursor-pointer"
        >
          Tallenna kysely
        </button>
      </form>
    </div>
  );
}
