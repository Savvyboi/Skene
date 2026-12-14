import { eq } from "drizzle-orm";
import { setRequestLocale } from "next-intl/server";
import { requireCrmPageContext } from "@/lib/auth";
import { withTenantDb } from "@/db/client";
import { performances, productions, tickets } from "@/db/schema";
import { createSignedTicketQr } from "@/lib/tickets/signer";
import { DoorScannerClient } from "@/components/crm/DoorScannerClient";
import type { SupportedLocale } from "@/config/brand";

export const dynamic = "force-dynamic";

export default async function CrmDoorScannerPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const loc = locale as SupportedLocale;
  const ctx = await requireCrmPageContext(locale, [
    "coop_admin",
    "theatre_admin",
    "box_office",
    "door_scanner",
  ]);
  const theatreId = ctx.activeTheatre.theatreId;

  const { perfRows, ticketRows } = await withTenantDb(theatreId, async (tx) => {
    const perfRows = await tx
      .select({
        perf: performances,
        prodTitle: productions.titleI18n,
      })
      .from(performances)
      .innerJoin(productions, eq(productions.id, performances.productionId))
      .orderBy(performances.startsAt);

    const ticketRows = await tx.select().from(tickets);
    return { perfRows, ticketRows };
  });

  return (
    <main className="space-y-6">
      <div className="border-b border-rule pb-4">
        <p className="text-xs uppercase tracking-[0.14em] text-graphite">
          {ctx.activeTheatre.theatreName} · Ovivalvonta
        </p>
        <h1 className="font-serif text-3xl text-ink mt-1">
          Lippujen ovivalvonta &amp; QR-skanneri
        </h1>
      </div>

      <DoorScannerClient
        performances={perfRows.map((r) => {
          const pTickets = ticketRows.filter((t) => t.performanceId === r.perf.id);
          return {
            id: r.perf.id,
            productionTitle: r.prodTitle[loc] || r.prodTitle.fi,
            startsAtIso: r.perf.startsAt.toISOString(),
            totalValid: pTickets.filter((t) => t.status === "valid").length,
            checkedInCount: pTickets.filter((t) => t.status === "checked_in").length,
          };
        })}
        sampleTickets={ticketRows.slice(0, 20).map((t) => ({
          id: t.id,
          performanceId: t.performanceId,
          attendeeName: t.attendeeName,
          ticketType: t.ticketType,
          status: t.status,
          qrToken: createSignedTicketQr({
            tid: t.id,
            pid: t.performanceId,
            v: t.qrVersion,
            nonce: t.qrNonce,
          }),
        }))}
      />
    </main>
  );
}
