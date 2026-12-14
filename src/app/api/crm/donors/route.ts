import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireTheatreRole, AuthorizationError } from "@/lib/auth";
import { withTenantDb } from "@/db/client";
import { donorOpportunities } from "@/db/schema";

const schema = z.object({
  title: z.string().min(2).max(160),
  supporterName: z.string().min(2).max(140),
  askAmountCents: z.number().int().min(0).max(50000000),
  notes: z.string().max(1000).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireTheatreRole(["coop_admin", "theatre_admin"]);
    const body = await req.json().catch(() => null);
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid donor input" }, { status: 400 });
    }
    const theatreId = ctx.activeTheatre.theatreId;
    const created = await withTenantDb(theatreId, async (tx) => {
      const [row] = await tx
        .insert(donorOpportunities)
        .values({
          theatreId,
          title: parsed.data.title.trim(),
          supporterName: parsed.data.supporterName.trim(),
          stage: "prospect",
          askAmountCents: parsed.data.askAmountCents,
          pledgedAmountCents: 0,
          notes: parsed.data.notes?.trim() || null,
        })
        .returning();
      return row;
    });

    return NextResponse.json({ opportunity: created }, { status: 201 });
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: "Error" }, { status: 400 });
  }
}
