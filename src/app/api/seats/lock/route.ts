import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  lockSeatsAtomically,
  releaseSeatLocks,
} from "@/lib/seats/lock-service";

const lockSchema = z.object({
  action: z.enum(["lock", "release"]).default("lock"),
  performanceId: z.uuid(),
  seatIds: z.array(z.uuid()).max(12).default([]),
  gaQuantity: z.number().int().min(0).max(12).optional(),
  lockToken: z.uuid().nullable().optional(),
});

export async function POST(req: NextRequest) {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  const rl = checkRateLimit(`seat-lock:${ip}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Liian monta paikkavarauspyyntöä, odota hetki." },
      { status: 429 }
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = lockSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Virheellinen paikkavarauspyyntö", issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const { action, performanceId, seatIds, gaQuantity, lockToken } = parsed.data;

  if (action === "release") {
    if (!lockToken) {
      return NextResponse.json({ released: true });
    }
    await releaseSeatLocks({ performanceId, lockToken, gaQuantity });
    return NextResponse.json({ released: true });
  }

  const result = await lockSeatsAtomically({
    performanceId,
    seatIds,
    gaQuantity,
    lockToken,
  });

  if (!result.ok) {
    return NextResponse.json(
      {
        error: result.error,
        conflictingSeatIds: result.conflictingSeatIds,
      },
      { status: result.status }
    );
  }

  return NextResponse.json(result);
}
