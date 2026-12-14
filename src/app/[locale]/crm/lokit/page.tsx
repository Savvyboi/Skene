import { desc, eq } from "drizzle-orm";
import { setRequestLocale } from "next-intl/server";
import { requireCrmPageContext } from "@/lib/auth";
import { db } from "@/db/client";
import { auditLogs } from "@/db/schema";

export const dynamic = "force-dynamic";

export default async function CrmAuditLogsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const ctx = await requireCrmPageContext(locale, ["coop_admin", "theatre_admin"]);

  const logs =
    ctx.activeTheatre.role === "coop_admin"
      ? await db
          .select()
          .from(auditLogs)
          .orderBy(desc(auditLogs.createdAt))
          .limit(60)
      : await db
          .select()
          .from(auditLogs)
          .where(eq(auditLogs.theatreId, ctx.activeTheatre.theatreId))
          .orderBy(desc(auditLogs.createdAt))
          .limit(60);

  return (
    <main className="space-y-6">
      <div className="border-b border-rule pb-4">
        <p className="text-xs uppercase tracking-[0.14em] text-graphite">
          {ctx.activeTheatre.theatreName} · Muuttumaton tarkastusjälki (ei raakaa PII-dataa)
        </p>
        <h1 className="font-serif text-3xl text-ink mt-1">
          Tietoturva- &amp; GDPR-auditointiloki
        </h1>
      </div>

      <div className="skene-table-wrap">
        <table className="skene-table skene-table-stack">
          <thead>
            <tr>
              <th scope="col">Aikaleima</th>
              <th scope="col">Rooli</th>
              <th scope="col">Toiminto</th>
              <th scope="col">Kohde</th>
              <th scope="col">Metatiedot</th>
            </tr>
          </thead>
          <tbody>
            {logs.map((l) => (
              <tr key={l.id}>
                <th scope="row" className="font-mono text-xs font-normal">
                  {l.createdAt.toISOString().slice(0, 19).replace("T", " ")}
                </th>
                <td data-label="Rooli" className="font-mono text-xs">
                  {l.actorRole}
                </td>
                <td data-label="Toiminto" className="font-mono text-xs font-semibold">
                  {l.action}
                </td>
                <td data-label="Kohde" className="font-mono text-xs">
                  {l.targetType}:{l.targetId.slice(0, 8)}
                </td>
                <td data-label="Metatiedot" className="font-mono text-xs text-graphite">
                  {JSON.stringify(l.metadataJson)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
