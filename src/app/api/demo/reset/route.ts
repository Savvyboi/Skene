import { NextResponse } from "next/server";
import { isDemoModeEnabled } from "@/lib/demo-guard";
import { seedDatabase } from "@/db/seed";

export async function POST() {
  if (!isDemoModeEnabled()) {
    return NextResponse.json({ error: "Demo mode disabled" }, { status: 403 });
  }

  const result = await seedDatabase();
  return NextResponse.json({ ok: true, summary: result.summary });
}
