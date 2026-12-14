import { NextRequest, NextResponse } from "next/server";
import { requireTheatreRole, AuthorizationError } from "@/lib/auth";
import { anonymizePatronRecord } from "@/lib/gdpr";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireTheatreRole(["coop_admin", "theatre_admin"]);
    const { id } = await context.params;

    const res = await anonymizePatronRecord(ctx.activeTheatre.theatreId, id, {
      userId: ctx.user.id,
      role: ctx.activeTheatre.role,
      ip: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
    });

    if (!res.ok) {
      return NextResponse.json({ error: "Patron not found" }, { status: 404 });
    }

    return NextResponse.json(res);
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: "Anonymization failed" }, { status: 400 });
  }
}
