import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { and, desc, eq } from "drizzle-orm";
import { requireTheatreRole, AuthorizationError } from "@/lib/auth";
import { withTenantDb } from "@/db/client";
import { patrons, orders } from "@/db/schema";
import { recordAuditLog } from "@/lib/audit";

const patchSchema = z.object({
  tags: z.array(z.string().max(40)).max(20).optional(),
  accessibilityNotes: z.string().max(1000).nullable().optional(),
  staffNotes: z.string().max(2000).nullable().optional(),
});

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireTheatreRole([
      "coop_admin",
      "theatre_admin",
      "box_office",
    ]);
    const { id } = await context.params;
    const theatreId = ctx.activeTheatre.theatreId;
    const hideStaffNotes = ctx.activeTheatre.role === "coop_admin";

    const data = await withTenantDb(theatreId, async (tx) => {
      const [patron] = await tx
        .select()
        .from(patrons)
        .where(and(eq(patrons.id, id), eq(patrons.theatreId, theatreId)));
      if (!patron) return null;

      const patronOrders = await tx
        .select()
        .from(orders)
        .where(eq(orders.patronId, patron.id))
        .orderBy(desc(orders.createdAt));

      return {
        patron: {
          ...patron,
          staffNotes: hideStaffNotes ? null : patron.staffNotes,
        },
        orders: patronOrders,
      };
    });

    if (!data) {
      return NextResponse.json({ error: "Patron not found" }, { status: 404 });
    }

    await recordAuditLog({
      theatreId,
      actorUserId: ctx.user.id,
      actorRole: ctx.activeTheatre.role,
      action: "PATRON_PROFILE_VIEWED",
      targetType: "patron",
      targetId: id,
      ip: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
    });

    return NextResponse.json(data);
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: "Error" }, { status: 400 });
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireTheatreRole(["theatre_admin", "box_office"]);
    const { id } = await context.params;
    const body = await req.json().catch(() => null);
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid input" }, { status: 400 });
    }

    const theatreId = ctx.activeTheatre.theatreId;
    const updated = await withTenantDb(theatreId, async (tx) => {
      const [row] = await tx
        .update(patrons)
        .set({
          ...(parsed.data.tags !== undefined ? { tags: parsed.data.tags } : {}),
          ...(parsed.data.accessibilityNotes !== undefined
            ? { accessibilityNotes: parsed.data.accessibilityNotes }
            : {}),
          ...(parsed.data.staffNotes !== undefined
            ? { staffNotes: parsed.data.staffNotes }
            : {}),
        })
        .where(and(eq(patrons.id, id), eq(patrons.theatreId, theatreId)))
        .returning();
      return row ?? null;
    });

    if (!updated) {
      return NextResponse.json({ error: "Patron not found" }, { status: 404 });
    }

    await recordAuditLog({
      theatreId,
      actorUserId: ctx.user.id,
      actorRole: ctx.activeTheatre.role,
      action: "PATRON_NOTES_UPDATED",
      targetType: "patron",
      targetId: id,
    });

    return NextResponse.json({ patron: updated });
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: "Error" }, { status: 400 });
  }
}
