interface BucketEntry {
  timestamps: number[];
}

const store = new Map<string, BucketEntry>();

/**
 * In-memory sliding-window rate limiter (suitable for single-instance demo;
 * replace with Redis/Upstash in multi-replica production).
 */
export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number
): { allowed: boolean; remaining: number; resetAtMs: number } {
  const now = Date.now();
  const cutoff = now - windowMs;
  const existing = store.get(key) ?? { timestamps: [] };
  const recent = existing.timestamps.filter((t) => t > cutoff);

  if (recent.length >= limit) {
    store.set(key, { timestamps: recent });
    return {
      allowed: false,
      remaining: 0,
      resetAtMs: (recent[0] ?? now) + windowMs,
    };
  }

  recent.push(now);
  store.set(key, { timestamps: recent });
  return {
    allowed: true,
    remaining: Math.max(0, limit - recent.length),
    resetAtMs: now + windowMs,
  };
}
