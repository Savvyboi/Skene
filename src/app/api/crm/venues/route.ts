import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireTheatreRole, AuthorizationError } from "@/lib/auth";
import { withTenantDb } from "@/db/client";
import { venues, venueSeats } from "@/db/schema";

const createVenueSchema = z.object({
  name: z.string().min(2).max(100),
  seatingType: z.enum(["reserved", "general_admission"]).default("reserved"),
  capacity: z.number().int().min(10).max(2000).default(80),
});

export async function GET() {
  try {
    const ctx = await requireTheatreRole(["coop_admin", "theatre_admin"]);
    const theatreId = ctx.activeTheatre.theatreId;
    const rows = await withTenantDb(theatreId, async (tx) => {
      const vList = await tx.select().from(venues);
      const sList = await tx.select().from(venueSeats);
      return vList.map((v) => ({
        ...v,
        seats: sList.filter((s) => s.venueId === v.id),
      }));
    });
    return NextResponse.json({ venues: rows });
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: "Error" }, { status: 400 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireTheatreRole(["coop_admin", "theatre_admin"]);
    const body = await req.json().catch(() => null);
    const parsed = createVenueSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid venue" }, { status: 400 });
    }
    const theatreId = ctx.activeTheatre.theatreId;

    const created = await withTenantDb(theatreId, async (tx) => {
      const [v] = await tx
        .insert(venues)
        .values({
          theatreId,
          name: parsed.data.name.trim(),
          seatingType: parsed.data.seatingType,
          capacity: parsed.data.capacity,
          seatMapJson: {
            viewBoxWidth: 660,
            viewBoxHeight: 480,
            stageRect: { x: 130, y: 20, width: 400, height: 50, label: "NÄYTTÄMÖ" },
            sectionLabels: [{ name: "Permanto", x: 330, y: 95 }],
          },
        })
        .returning();
      return v;
    });

    return NextResponse.json({ venue: created }, { status: 201 });
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: "Error" }, { status: 400 });
  }
}
