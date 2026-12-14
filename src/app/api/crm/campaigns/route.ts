import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { and, eq, isNull } from "drizzle-orm";
import { requireTheatreRole, AuthorizationError } from "@/lib/auth";
import { db, withTenantDb } from "@/db/client";
import { emailCampaigns, patrons, mockMessages } from "@/db/schema";
import { recordAuditLog } from "@/lib/audit";

const schema = z.object({
  subject: z.string().min(2).max(160),
  bodyMarkdown: z.string().min(5).max(8000),
  segmentTag: z.string().max(50).nullable().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireTheatreRole(["coop_admin", "theatre_admin"]);
    const body = await req.json().catch(() => null);
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Tarkista kampanjan tiedot" }, { status: 400 });
    }

    const theatreId = ctx.activeTheatre.theatreId;
    const tag = parsed.data.segmentTag?.trim() || null;

    const { campaign, recipients } = await withTenantDb(theatreId, async (tx) => {
      // Strictly send ONLY to patrons with explicit marketingTheatreOptIn = true and non-anonymized
      const optedInPatrons = await tx
        .select()
        .from(patrons)
        .where(
          and(
            eq(patrons.marketingTheatreOptIn, true),
            isNull(patrons.anonymizedAt)
          )
        );

      const filtered = tag
        ? optedInPatrons.filter((p) => p.tags.includes(tag))
        : optedInPatrons;

      const [c] = await tx
        .insert(emailCampaigns)
        .values({
          theatreId,
          subject: parsed.data.subject.trim(),
          bodyMarkdown: parsed.data.bodyMarkdown.trim(),
          segmentTag: tag,
          recipientCount: filtered.length,
          status: "sent",
          sentAt: new Date(),
          createdBy: ctx.user.id,
        })
        .returning();

      return { campaign: c, recipients: filtered };
    });

    // Write simulated campaign emails into mockMessages (visible in /demo-inbox)
    if (recipients.length > 0) {
      const htmlBody = `<p>${parsed.data.bodyMarkdown
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/\n\n/g, "</p><p>")
        .replace(/\n/g, "<br/>")}</p><p><em>Lähettäjä: ${ctx.activeTheatre.theatreName} (segmentti: ${tag ?? "kaikki luvan antaneet"})</em></p>`;

      await db.insert(mockMessages).values(
        recipients.map((r) => ({
          channel: "email" as const,
          recipient: r.email,
          subject: parsed.data.subject.trim(),
          htmlBody,
          attachmentsMetaJson: [],
        }))
      );
    }

    await recordAuditLog({
      theatreId,
      actorUserId: ctx.user.id,
      actorRole: ctx.activeTheatre.role,
      action: "EMAIL_CAMPAIGN_SENT",
      targetType: "email_campaign",
      targetId: campaign.id,
      metadata: { recipientCount: recipients.length, segmentTag: tag },
    });

    return NextResponse.json({ campaign }, { status: 201 });
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: "Error" }, { status: 400 });
  }
}
