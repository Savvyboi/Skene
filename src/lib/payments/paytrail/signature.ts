import crypto from "node:crypto";

/**
 * Official Paytrail HMAC-SHA256 signature algorithm.
 * Sorts all `checkout-*` keys alphabetically, formats `key:value` joined by `\n`,
 * and appends the raw JSON body (or empty string for GET callbacks).
 */
export function calculatePaytrailHmac(
  secret: string,
  params: Record<string, string | number | undefined | null>,
  body = ""
): string {
  const hmacPayload = Object.keys(params)
    .filter((key) => key.startsWith("checkout-") && params[key] !== undefined && params[key] !== null)
    .sort()
    .map((key) => `${key}:${String(params[key])}`)
    .concat(body)
    .join("\n");

  return crypto
    .createHmac("sha256", secret)
    .update(hmacPayload, "utf8")
    .digest("hex");
}

export function verifyPaytrailSignature(
  secret: string,
  params: Record<string, string | undefined | null>,
  providedSignature: string | undefined | null,
  body = ""
): boolean {
  if (!providedSignature || !/^[0-9a-f]{64}$/i.test(providedSignature)) {
    return false;
  }

  const expected = calculatePaytrailHmac(secret, params, body);
  const a = Buffer.from(expected, "hex");
  const b = Buffer.from(providedSignature.toLowerCase(), "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
