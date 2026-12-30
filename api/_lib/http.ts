export interface ServerError extends Error {
  statusCode: number;
}

export function httpError(statusCode: number, message: string): ServerError {
  const err = new Error(message) as ServerError;
  err.statusCode = statusCode;
  return err;
}

export function statusOf(err: unknown): number {
  const code = (err as ServerError)?.statusCode;
  return typeof code === 'number' ? code : 500;
}

// Best-effort in-memory rate limit (per warm instance). Real protection is
// App Check + rules; this just blunts naive loops.
const buckets = new Map<string, number[]>();

export function rateLimit(key: string, limit: number, windowMs = 60_000): void {
  const now = Date.now();
  const hits = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (hits.length >= limit) {
    throw httpError(429, 'Too many requests. Please wait a minute and try again.');
  }
  hits.push(now);
  buckets.set(key, hits);
  if (buckets.size > 5000) buckets.clear();
}

export function clientIp(headers: Record<string, string | string[] | undefined>): string {
  const fwd = headers['x-forwarded-for'];
  const raw = Array.isArray(fwd) ? fwd[0] : fwd;
  return (raw?.split(',')[0] || 'unknown').trim();
}
