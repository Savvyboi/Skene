import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { auth, ACTIVE_THEATRE_COOKIE } from "@/lib/auth";
import { isDemoModeEnabled } from "@/lib/demo-guard";
import { db } from "@/db/client";
import { theatres, theatreMemberships } from "@/db/schema";

const PERSONA_MAP = {
  guest: null,
  kp_admin: "admin.kansallispaja@esimerkki.example",
  ss_box: "kassa.svenska@esimerkki.example",
  door_scanner: "ovi.kansallispaja@esimerkki.example",
  coop_admin: "osuuskunta@esimerkki.example",
} as const;

const schema = z.object({
  persona: z.enum(["guest", "kp_admin", "ss_box", "door_scanner", "coop_admin"]),
});

export async function POST(req: NextRequest) {
  if (!isDemoModeEnabled()) {
    return NextResponse.json({ error: "Demo mode disabled" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid persona" }, { status: 400 });
  }

  const hdrs = await headers();
  const email = PERSONA_MAP[parsed.data.persona];

  if (!email) {
    const signOutRes = await auth.api.signOut({
      headers: hdrs,
      asResponse: true,
    });
    const res = NextResponse.json({ ok: true, persona: "guest" });
    const setCookie = signOutRes.headers.get("set-cookie");
    if (setCookie) res.headers.set("set-cookie", setCookie);
    res.cookies.delete(ACTIVE_THEATRE_COOKIE);
    return res;
  }

  const signInRes = await auth.api.signInEmail({
    body: {
      email,
      password: "SkeneDemo2027!",
    },
    headers: hdrs,
    asResponse: true,
  });

  if (!signInRes.ok) {
    return NextResponse.json(
      { error: "Demo user not seeded yet — run pnpm db:seed" },
      { status: 500 }
    );
  }

  const res = NextResponse.json({ ok: true, persona: parsed.data.persona, email });
  // Forward Better Auth session Set-Cookie headers
  const rawSetCookie = signInRes.headers.getSetCookie
    ? signInRes.headers.getSetCookie()
    : [signInRes.headers.get("set-cookie")].filter(Boolean);
  for (const cookie of rawSetCookie) {
    if (cookie) res.headers.append("set-cookie", cookie);
  }

  // Align active theatre cookie with persona's primary theatre
  const [membership] = await db
    .select({ theatreId: theatreMemberships.theatreId })
    .from(theatreMemberships)
    .innerJoin(theatres, eq(theatres.id, theatreMemberships.theatreId))
    .where(
      eq(
        theatreMemberships.userId,
        parsed.data.persona === "coop_admin"
          ? "demo-user-coop-admin"
          : parsed.data.persona === "kp_admin"
            ? "demo-user-kp-admin"
            : parsed.data.persona === "ss_box"
              ? "demo-user-ss-box"
              : "demo-user-door"
      )
    );
  if (membership) {
    res.cookies.set(ACTIVE_THEATRE_COOKIE, membership.theatreId, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
    });
  }

  return res;
}
