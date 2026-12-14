import { NextRequest, NextResponse } from "next/server";
import { requireTheatreRole, AuthorizationError } from "@/lib/auth";
import { exportPatronGdprData } from "@/lib/gdpr";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireTheatreRole(["coop_admin", "theatre_admin"]);
    const { id } = await context.params;

    const payload = await exportPatronGdprData(ctx.activeTheatre.theatreId, id, {
      userId: ctx.user.id,
      role: ctx.activeTheatre.role,
      ip: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
    });

    if (!payload) {
      return NextResponse.json({ error: "Patron not found" }, { status: 404 });
    }

    return new NextResponse(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="gdpr-export-${id.slice(0, 8)}.json"`,
      },
    });
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: "Export failed" }, { status: 400 });
  }
}
