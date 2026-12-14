import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getPerformanceSeatInventory } from "@/lib/seats/lock-service";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!z.uuid().safeParse(id).success) {
    return NextResponse.json({ error: "Invalid performance ID" }, { status: 400 });
  }

  const lockToken = req.nextUrl.searchParams.get("lockToken");
  const inventory = await getPerformanceSeatInventory(id, lockToken);
  if (!inventory) {
    return NextResponse.json({ error: "Performance not found" }, { status: 404 });
  }

  return NextResponse.json(inventory);
}
