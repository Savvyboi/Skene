import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ACTIVE_THEATRE_COOKIE, getStaffContext } from "@/lib/auth";

const schema = z.object({
  theatreId: z.uuid(),
});

export async function POST(req: NextRequest) {
  const ctx = await getStaffContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid theatreId" }, { status: 400 });
  }

  const allowed = ctx.memberships.find(
    (m) => m.theatreId === parsed.data.theatreId
  );
  if (!allowed) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const res = NextResponse.json({ ok: true, theatreId: allowed.theatreId });
  res.cookies.set(ACTIVE_THEATRE_COOKIE, allowed.theatreId, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
  });
  return res;
}
