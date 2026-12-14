import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { twoFactor } from "better-auth/plugins";
import { nextCookies } from "better-auth/next-js";
import { cookies, headers } from "next/headers";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import * as schema from "@/db/schema";
import { theatres, theatreMemberships, type TheatreRole } from "@/db/schema";
import { getAppBaseUrl, getTrustedOrigins } from "@/lib/url";

export const ACTIVE_THEATRE_COOKIE = "skene_active_theatre";

export const auth = betterAuth({
  appName: "Skene",
  secret:
    process.env.BETTER_AUTH_SECRET ??
    "dev-only-secret-change-in-production-32bytes",
  baseURL: getAppBaseUrl(),
  trustedOrigins: getTrustedOrigins(),
  database: drizzleAdapter(db, {
    provider: "pg",
    schema,
  }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
  },
  session: {
    expiresIn: 60 * 60 * 12, // 12 hours for CRM staff safety
    updateAge: 60 * 60,
    cookieCache: {
      enabled: true,
      maxAge: 60 * 5,
    },
  },
  plugins: [
    twoFactor({
      issuer: "Skene Osuuskunta",
    }),
    nextCookies(),
  ],
});

export interface StaffMembershipContext {
  user: {
    id: string;
    name: string;
    email: string;
    twoFactorEnabled?: boolean | null;
  };
  memberships: Array<{
    theatreId: string;
    theatreSlug: string;
    theatreName: string;
    accentColor: string;
    role: TheatreRole;
  }>;
  activeTheatre: {
    theatreId: string;
    theatreSlug: string;
    theatreName: string;
    accentColor: string;
    role: TheatreRole;
  };
  isCoopAdmin: boolean;
}

export async function getServerSession() {
  const hdrs = await headers();
  return auth.api.getSession({ headers: hdrs });
}

export async function getStaffContext(
  requestedTheatreId?: string | null
): Promise<StaffMembershipContext | null> {
  const session = await getServerSession();
  if (!session?.user) return null;

  const rows = await db
    .select({
      theatreId: theatreMemberships.theatreId,
      role: theatreMemberships.role,
      theatreSlug: theatres.slug,
      theatreName: theatres.name,
      accentColor: theatres.accentColor,
    })
    .from(theatreMemberships)
    .innerJoin(theatres, eq(theatres.id, theatreMemberships.theatreId))
    .where(eq(theatreMemberships.userId, session.user.id));

  if (rows.length === 0) return null;

  const isCoopAdmin = rows.some((r) => r.role === "coop_admin");

  let memberships = rows;
  if (isCoopAdmin) {
    const allTheatres = await db
      .select({
        theatreId: theatres.id,
        theatreSlug: theatres.slug,
        theatreName: theatres.name,
        accentColor: theatres.accentColor,
      })
      .from(theatres);
    memberships = allTheatres.map((t) => ({
      ...t,
      role:
        rows.find((r) => r.theatreId === t.theatreId)?.role ??
        ("coop_admin" as TheatreRole),
    }));
  }

  const cookieStore = await cookies();
  const cookieTheatreId = cookieStore.get(ACTIVE_THEATRE_COOKIE)?.value;
  const candidateId = requestedTheatreId ?? cookieTheatreId;

  const activeTheatre =
    (candidateId
      ? memberships.find((m) => m.theatreId === candidateId)
      : undefined) ?? memberships[0];

  return {
    user: {
      id: session.user.id,
      name: session.user.name,
      email: session.user.email,
      twoFactorEnabled: (session.user as { twoFactorEnabled?: boolean | null })
        .twoFactorEnabled,
    },
    memberships,
    activeTheatre,
    isCoopAdmin,
  };
}

export class AuthorizationError extends Error {
  status: number;
  constructor(message: string, status = 403) {
    super(message);
    this.status = status;
  }
}

/**
 * Verifies authenticated staff session + theatre RBAC role.
 * If requestedTheatreId is passed (e.g. from API route param or query), it MUST
 * match a theatre the user actually belongs to (or all theatres if coop_admin).
 */
export async function requireTheatreRole(
  allowedRoles: TheatreRole[],
  requestedTheatreId?: string | null
): Promise<StaffMembershipContext> {
  const ctx = await getStaffContext(requestedTheatreId);
  if (!ctx) {
    throw new AuthorizationError("Authentication required", 401);
  }
  if (
    requestedTheatreId &&
    ctx.activeTheatre.theatreId !== requestedTheatreId
  ) {
    throw new AuthorizationError(
      "Forbidden: no access to requested theatre",
      403
    );
  }
  if (!allowedRoles.includes(ctx.activeTheatre.role)) {
    throw new AuthorizationError(
      `Forbidden: role ${ctx.activeTheatre.role} cannot perform this action`,
      403
    );
  }
  return ctx;
}

export async function requireCrmPageContext(
  locale: string,
  allowedRoles: TheatreRole[]
): Promise<StaffMembershipContext> {
  const { redirect } = await import("next/navigation");
  const ctx = await getStaffContext();
  if (!ctx) {
    return redirect(`/${locale}/crm/login`);
  }
  if (!allowedRoles.includes(ctx.activeTheatre.role)) {
    if (ctx.activeTheatre.role === "door_scanner") {
      return redirect(`/${locale}/crm/ovivalvonta`);
    }
    return redirect(`/${locale}/crm`);
  }
  return ctx;
}
