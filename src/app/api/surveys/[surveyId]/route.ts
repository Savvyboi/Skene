import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { postShowSurveys, surveyResponses } from "@/db/schema";

const schema = z.object({
  npsScore: z.number().int().min(0).max(10),
  comment: z.string().max(2000).optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ surveyId: string }> }
) {
  const { surveyId } = await context.params;
  if (!z.uuid().safeParse(surveyId).success) {
    return NextResponse.json({ error: "Invalid survey ID" }, { status: 400 });
  }

  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid input", issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const [survey] = await db
    .select()
    .from(postShowSurveys)
    .where(eq(postShowSurveys.id, surveyId));
  if (!survey) {
    return NextResponse.json({ error: "Survey not found" }, { status: 404 });
  }

  const [created] = await db
    .insert(surveyResponses)
    .values({
      theatreId: survey.theatreId,
      surveyId: survey.id,
      npsScore: parsed.data.npsScore,
      comment: parsed.data.comment?.trim() || null,
    })
    .returning();

  return NextResponse.json({ response: created }, { status: 201 });
}
