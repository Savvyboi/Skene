import crypto from "node:crypto";

export interface TicketQrPayload {
  tid: string;
  pid: string;
  v: number;
  nonce: string;
}

function getSigningSecret(): string {
  return (
    process.env.TICKET_SIGNING_SECRET ??
    "dev-ticket-signing-secret-change-in-production"
  );
}

function signData(data: string): string {
  return crypto
    .createHmac("sha256", getSigningSecret())
    .update(data, "utf8")
    .digest("base64url");
}

export function createSignedTicketQr(payload: TicketQrPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const sig = signData(encoded);
  return `SKN1.${encoded}.${sig}`;
}

export function verifySignedTicketQr(
  token: string
): { valid: true; payload: TicketQrPayload } | { valid: false; reason: string } {
  const parts = token.trim().split(".");
  if (parts.length !== 3 || parts[0] !== "SKN1") {
    return { valid: false, reason: "INVALID_FORMAT" };
  }

  const [, encoded, sig] = parts;
  if (!encoded || !sig) {
    return { valid: false, reason: "INVALID_FORMAT" };
  }

  const expectedSig = signData(encoded);
  const a = Buffer.from(expectedSig, "utf8");
  const b = Buffer.from(sig, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false, reason: "INVALID_SIGNATURE" };
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as Partial<TicketQrPayload>;
    if (
      typeof parsed.tid !== "string" ||
      typeof parsed.pid !== "string" ||
      typeof parsed.v !== "number" ||
      typeof parsed.nonce !== "string"
    ) {
      return { valid: false, reason: "INVALID_PAYLOAD" };
    }
    return {
      valid: true,
      payload: {
        tid: parsed.tid,
        pid: parsed.pid,
        v: parsed.v,
        nonce: parsed.nonce,
      },
    };
  } catch {
    return { valid: false, reason: "INVALID_PAYLOAD" };
  }
}

export function hashKaikukorttiNumber(cardNumber: string): string {
  const normalized = cardNumber.trim().toUpperCase();
  return crypto
    .createHmac("sha256", getSigningSecret())
    .update(`kaiku:${normalized}`, "utf8")
    .digest("hex");
}

export function maskKaikukorttiNumber(cardNumber: string): string {
  const clean = cardNumber.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  const tail = clean.slice(-4).padStart(4, "*");
  return `KK-****-${tail}`;
}
