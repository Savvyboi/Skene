import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { and, eq, isNull, sql } from "drizzle-orm";
import { requireTheatreRole, AuthorizationError } from "@/lib/auth";
import { db, withTenantDb } from "@/db/client";
import { postShowSurveys, patrons, mockMessages } from "@/db/schema";

const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create"),
    productionId: z.uuid(),
    title: z.string().min(3).max(160),
    questionPrompt: z.string().min(5).max(300),
  }),
  z.object({
    action: z.literal("send_trigger"),
    surveyId: z.uuid(),
    locale: z.enum(["fi", "sv", "en"]).default("fi"),
  }),
]);

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireTheatreRole(["coop_admin", "theatre_admin"]);
    const body = await req.json().catch(() => null);
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    }

    const theatreId = ctx.activeTheatre.theatreId;
    const data = parsed.data;

    if (data.action === "create") {
      const created = await withTenantDb(theatreId, async (tx) => {
        const [s] = await tx
          .insert(postShowSurveys)
          .values({
            theatreId,
            productionId: data.productionId,
            title: data.title.trim(),
            questionPrompt: data.questionPrompt.trim(),
          })
          .returning();
        return s;
      });
      return NextResponse.json({ survey: created }, { status: 201 });
    }

    // Trigger post-show survey email simulation
    const { survey, recipients } = await withTenantDb(theatreId, async (tx) => {
      const [survey] = await tx
        .select()
        .from(postShowSurveys)
        .where(eq(postShowSurveys.id, data.surveyId));
      if (!survey) return { survey: null, recipients: [] };

      const recipients = await tx
        .select()
        .from(patrons)
        .where(and(eq(patrons.theatreId, theatreId), isNull(patrons.anonymizedAt)))
        .limit(5);

      await tx
        .update(postShowSurveys)
        .set({ sentCount: sql`${postShowSurveys.sentCount} + ${recipients.length}` })
        .where(eq(postShowSurveys.id, survey.id));

      return { survey, recipients };
    });

    if (!survey) {
      return NextResponse.json({ error: "Survey not found" }, { status: 404 });
    }

    if (recipients.length > 0) {
      const surveyUrl = `/${data.locale}/kysely/${survey.id}`;
      await db.insert(mockMessages).values(
        recipients.map((r) => ({
          channel: "email" as const,
          recipient: r.email,
          subject: `${survey.title} — Kiitos käynnistä!`,
          htmlBody: `<p>Hei ${r.fullName},</p><p>${survey.questionPrompt}</p><p><a href="${surveyUrl}">Vastaa 30 sekunnin katsojakyselyyn →</a></p>`,
          attachmentsMetaJson: [],
        }))
      );
    }

    return NextResponse.json({ sent: recipients.length });
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: "Error" }, { status: 400 });
  }
}
