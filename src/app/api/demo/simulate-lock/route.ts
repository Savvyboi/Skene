import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { isDemoModeEnabled } from "@/lib/demo-guard";
import { db } from "@/db/client";
import {
  performances,
  performanceSeats,
  productions,
  venueSeats,
} from "@/db/schema";
import { lockSeatsAtomically } from "@/lib/seats/lock-service";

export async function POST() {
  if (!isDemoModeEnabled()) {
    return NextResponse.json({ error: "Demo mode disabled" }, { status: 403 });
  }

  const [prod] = await db
    .select()
    .from(productions)
    .where(eq(productions.slug, "pohjan-tahti"));
  if (!prod) {
    return NextResponse.json({ error: "Demo production missing" }, { status: 404 });
  }

  const [perf] = await db
    .select()
    .from(performances)
    .where(eq(performances.productionId, prod.id))
    .orderBy(asc(performances.startsAt));
  if (!perf) {
    return NextResponse.json({ error: "Performance missing" }, { status: 404 });
  }

  const avail = await db
    .select({ ps: performanceSeats, vs: venueSeats })
    .from(performanceSeats)
    .innerJoin(venueSeats, eq(venueSeats.id, performanceSeats.venueSeatId))
    .where(
      and(
        eq(performanceSeats.performanceId, perf.id),
        eq(performanceSeats.status, "available")
      )
    )
    .orderBy(asc(venueSeats.y), asc(venueSeats.seatNumber))
    .limit(2);

  if (avail.length === 0) {
    return NextResponse.json({ error: "No available seats to lock" }, { status: 409 });
  }

  const rivalToken = crypto.randomUUID();
  const lockRes = await lockSeatsAtomically({
    performanceId: perf.id,
    seatIds: avail.map((a) => a.ps.id),
    lockToken: rivalToken,
  });

  return NextResponse.json({
    ok: lockRes.ok,
    performanceId: perf.id,
    seats: avail.map((a) => `${a.vs.section} ${a.vs.rowLabel}-${a.vs.seatNumber}`),
  });
}
