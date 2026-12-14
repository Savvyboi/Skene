import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireTheatreRole, AuthorizationError } from "@/lib/auth";
import { verifyAndCheckInTicket } from "@/lib/tickets/checkin";

const schema = z.object({
  performanceId: z.uuid(),
  qrOrTicketInput: z.string().min(4).max(1000),
});

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireTheatreRole([
      "coop_admin",
      "theatre_admin",
      "box_office",
      "door_scanner",
    ]);
    const body = await req.json().catch(() => null);
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Anna kelvollinen QR-koodi tai lipputunnus." },
        { status: 400 }
      );
    }

    const result = await verifyAndCheckInTicket({
      theatreId: ctx.activeTheatre.theatreId,
      performanceId: parsed.data.performanceId,
      qrOrTicketInput: parsed.data.qrOrTicketInput,
      staffUserId: ctx.user.id,
      staffRole: ctx.activeTheatre.role,
    });

    const httpStatus = result.status === "CHECKED_IN" ? 200 : 409;
    return NextResponse.json(result, { status: httpStatus });
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Check-in failed" },
      { status: 400 }
    );
  }
}
