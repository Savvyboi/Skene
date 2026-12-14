import { NextRequest, NextResponse } from "next/server";
import { computeServerQuote, quoteSchema } from "@/lib/checkout/quote";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = quoteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid quote request", issues: parsed.error.issues },
      { status: 400 }
    );
  }

  try {
    const quote = await computeServerQuote(parsed.data);
    return NextResponse.json({
      ticketLines: quote.ticketLines,
      cateringLines: quote.cateringLines,
      subtotalCents: quote.subtotalCents,
      coopFeeCents: quote.coopFeeCents,
      discountCents: quote.discountCents,
      totalCents: quote.totalCents,
      vatBreakdown: quote.vatBreakdown,
      epassiSplit: quote.epassiSplit,
      codeMessage: quote.codeMessage,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Quote error" },
      { status: 400 }
    );
  }
}
