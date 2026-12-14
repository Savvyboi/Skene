import crypto from "node:crypto";
import { db } from "@/db/client";
import { auditLogs } from "@/db/schema";

export function hashIp(ip: string | null | undefined): string | null {
  if (!ip) return null;
  const secret = process.env.BETTER_AUTH_SECRET ?? "skene-audit-salt";
  return crypto.createHmac("sha256", secret).update(ip).digest("hex").slice(0, 16);
}

/**
 * Writes an immutable audit log entry with zero raw PII.
 */
export async function recordAuditLog(opts: {
  theatreId?: string | null;
  actorUserId?: string | null;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  metadata?: Record<string, unknown>;
  ip?: string | null;
}): Promise<void> {
  await db.insert(auditLogs).values({
    theatreId: opts.theatreId ?? null,
    actorUserId: opts.actorUserId ?? null,
    actorRole: opts.actorRole,
    action: opts.action,
    targetType: opts.targetType,
    targetId: opts.targetId,
    metadataJson: opts.metadata ?? {},
    ipHash: hashIp(opts.ip),
  });
}
