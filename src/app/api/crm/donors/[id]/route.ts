import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { requireTheatreRole, AuthorizationError } from "@/lib/auth";
import { withTenantDb } from "@/db/client";
import { donorOpportunities } from "@/db/schema";

const patchSchema = z.object({
  stage: z.enum(["prospect", "conversation", "ask", "pledged", "thanked"]),
  pledgedAmountCents: z.number().int().min(0).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireTheatreRole(["coop_admin", "theatre_admin"]);
    const { id } = await context.params;
    const body = await req.json().catch(() => null);
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid update" }, { status: 400 });
    }

    const theatreId = ctx.activeTheatre.theatreId;
    const updated = await withTenantDb(theatreId, async (tx) => {
      const [row] = await tx
        .update(donorOpportunities)
        .set({
          stage: parsed.data.stage,
          ...(parsed.data.pledgedAmountCents !== undefined
            ? { pledgedAmountCents: parsed.data.pledgedAmountCents }
            : {}),
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(donorOpportunities.id, id),
            eq(donorOpportunities.theatreId, theatreId)
          )
        )
        .returning();
      return row ?? null;
    });

    if (!updated) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    return NextResponse.json({ opportunity: updated });
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: "Error" }, { status: 400 });
  }
}
