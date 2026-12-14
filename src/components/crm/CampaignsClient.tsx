"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

interface CampaignsClientProps {
  locale: string;
  optedInCountByTag: Record<string, number>;
  totalOptedIn: number;
  campaigns: Array<{
    id: string;
    subject: string;
    segmentTag: string | null;
    recipientCount: number;
    sentAtIso: string | null;
  }>;
}

export function CampaignsClient({
  locale,
  optedInCountByTag,
  totalOptedIn,
  campaigns,
}: CampaignsClientProps) {
  const router = useRouter();
  const [segmentTag, setSegmentTag] = useState<string>("");
  const [subject, setSubject] = useState("");
  const [bodyMarkdown, setBodyMarkdown] = useState("");
  const [sending, setSending] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const previewCount = segmentTag
    ? optedInCountByTag[segmentTag] ?? 0
    : totalOptedIn;

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    setSending(true);
    setStatusMsg(null);
    const res = await fetch("/api/crm/campaigns", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        subject,
        bodyMarkdown,
        segmentTag: segmentTag || null,
      }),
    });
    const data = await res.json();
    setSending(false);
    if (res.ok) {
      setSubject("");
      setBodyMarkdown("");
      setStatusMsg(
        `Kampanja lähetetty ${data.campaign.recipientCount} luvan antaneelle vastaanottajalle (Demo-postiin).`
      );
      router.refresh();
    } else {
      setStatusMsg(data.error ?? "Lähetys epäonnistui");
    }
  }

  return (
    <div className="space-y-8">
      {statusMsg && (
        <div role="status" className="border border-seat-available bg-ivory p-4 text-sm text-seat-available flex justify-between items-center gap-3">
          <span>{statusMsg}</span>
          <Link href={`/${locale}/demo-inbox`} className="underline font-medium">
            Avaa Demo-posti →
          </Link>
        </div>
      )}

      <form onSubmit={handleSend} className="border border-rule bg-ivory p-6 space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-rule pb-2">
          <h2 className="font-serif text-2xl text-ink">Uusi uutiskirjekampanja</h2>
          <span className="font-mono text-xs bg-linen border border-rule px-3 py-1">
            Vastaanottajia (markkinointilupa = Kyllä): <strong>{previewCount}</strong>
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="flex flex-col gap-1">
            <label htmlFor="cmp-seg" className="text-xs font-semibold uppercase text-graphite">
              Segmentti
            </label>
            <select
              id="cmp-seg"
              value={segmentTag}
              onChange={(e) => setSegmentTag(e.target.value)}
              className="border border-rule bg-paper px-3 py-2 text-sm"
            >
              <option value="">Kaikki markkinointiluvan antaneet ({totalOptedIn})</option>
              {Object.entries(optedInCountByTag).map(([tag, count]) => (
                <option key={tag} value={tag}>
                  {tag} ({count})
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="cmp-sub" className="text-xs font-semibold uppercase text-graphite">
              Aihe (Subject)
            </label>
            <input
              id="cmp-sub"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="border border-rule bg-paper px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="cmp-body" className="text-xs font-semibold uppercase text-graphite">
            Viestin sisältö
          </label>
          <textarea
            id="cmp-body"
            rows={5}
            required
            value={bodyMarkdown}
            onChange={(e) => setBodyMarkdown(e.target.value)}
            className="border border-rule bg-paper px-3 py-2 text-sm"
          />
        </div>

        <button
          type="submit"
          disabled={sending}
          className="bg-burgundy hover:bg-burgundy-hover text-ivory px-5 py-2.5 text-sm font-medium cursor-pointer"
        >
          {sending ? "Lähetetään..." : `Lähetä kampanja (${previewCount} vastaanottajaa)`}
        </button>
      </form>

      <section className="space-y-3">
        <h2 className="font-serif text-2xl text-ink">Lähetetyt kampanjat</h2>
        <div className="skene-table-wrap">
          <table className="skene-table skene-table-stack">
            <thead>
              <tr>
                <th scope="col">Aihe</th>
                <th scope="col">Segmentti</th>
                <th scope="col">Vastaanottajat</th>
                <th scope="col">Lähetetty</th>
              </tr>
            </thead>
            <tbody>
              {campaigns.map((c) => (
                <tr key={c.id}>
                  <th scope="row" className="font-medium text-ink">
                    {c.subject}
                  </th>
                  <td data-label="Segmentti">{c.segmentTag ?? "Kaikki"}</td>
                  <td data-label="Vastaanottajat" className="font-mono tabular-nums">
                    {c.recipientCount}
                  </td>
                  <td data-label="Lähetetty" className="font-mono text-xs">
                    {c.sentAtIso ? c.sentAtIso.slice(0, 10) : "—"}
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
