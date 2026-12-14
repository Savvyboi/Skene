import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { requireTheatreRole, AuthorizationError } from "@/lib/auth";
import { withTenantDb } from "@/db/client";
import { orders, orderItems } from "@/db/schema";
import { buildCsv } from "@/lib/csv";
import { recordAuditLog } from "@/lib/audit";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireTheatreRole(["coop_admin", "theatre_admin"]);
    const theatreId = ctx.activeTheatre.theatreId;

    const rows = await withTenantDb(theatreId, async (tx) => {
      return tx
        .select({
          orderNumber: orders.orderNumber,
          channel: orders.channel,
          status: orders.status,
          paidAt: orders.paidAt,
          itemType: orderItems.itemType,
          description: orderItems.description,
          quantity: orderItems.quantity,
          unitPriceCents: orderItems.unitPriceCents,
          vatRateBps: orderItems.vatRateBps,
          merchantId: orderItems.paytrailTargetMerchantId,
        })
        .from(orderItems)
        .innerJoin(orders, eq(orders.id, orderItems.orderId))
        .orderBy(desc(orders.createdAt));
    });

    const csv = buildCsv(
      [
        "Tilausnumero",
        "Kanava",
        "Tila",
        "Maksettu",
        "Laji",
        "Kuvaus",
        "Määrä",
        "Yksikköhinta EUR",
        "ALV %",
        "Paytrail Sub-merchant",
      ],
      rows.map((r) => [
        r.orderNumber,
        r.channel,
        r.status,
        r.paidAt ? r.paidAt.toISOString() : "",
        r.itemType,
        r.description,
        r.quantity,
        (r.unitPriceCents / 100).toFixed(2),
        (r.vatRateBps / 100).toFixed(1),
        r.merchantId,
      ])
    );

    await recordAuditLog({
      theatreId,
      actorUserId: ctx.user.id,
      actorRole: ctx.activeTheatre.role,
      action: "FINANCE_REPORT_CSV_EXPORTED",
      targetType: "report",
      targetId: theatreId,
      ip: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
    });

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="skene-alv-tilitys-${ctx.activeTheatre.theatreSlug}.csv"`,
      },
    });
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: "Export error" }, { status: 400 });
  }
}
