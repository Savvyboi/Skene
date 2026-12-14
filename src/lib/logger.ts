const SENSITIVE_KEYS = new Set([
  "email",
  "phone",
  "fullname",
  "full_name",
  "kaikukortti",
  "kaikukorttiid",
  "password",
  "authorization",
  "cookie",
  "token",
  "accesstoken",
  "secret",
]);

function redactValue(value: unknown, depth = 0): unknown {
  if (depth > 5) return "[TRUNCATED]";
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item, depth + 1));
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEYS.has(k.toLowerCase())) {
        out[k] = "[REDACTED]";
      } else {
        out[k] = redactValue(v, depth + 1);
      }
    }
    return out;
  }
  if (typeof value === "string") {
    // Redact email-like substrings
    return value.replace(
      /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g,
      "[REDACTED_EMAIL]"
    );
  }
  return value;
}

export const logger = {
  info(message: string, meta?: Record<string, unknown>) {
    console.info(
      JSON.stringify({
        level: "info",
        ts: new Date().toISOString(),
        message,
        ...(meta ? { meta: redactValue(meta) } : {}),
      })
    );
  },
  warn(message: string, meta?: Record<string, unknown>) {
    console.warn(
      JSON.stringify({
        level: "warn",
        ts: new Date().toISOString(),
        message,
        ...(meta ? { meta: redactValue(meta) } : {}),
      })
    );
  },
  error(message: string, meta?: Record<string, unknown>) {
    console.error(
      JSON.stringify({
        level: "error",
        ts: new Date().toISOString(),
        message,
        ...(meta ? { meta: redactValue(meta) } : {}),
      })
    );
  },
};
