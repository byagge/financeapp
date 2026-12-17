type Bucket = { count: number; resetAt: number; lockedUntil: number };

const buckets = new Map<string, Bucket>();

function now() {
  return Date.now();
}

function get(key: string, windowMs: number): Bucket {
  const t = now();
  const cur = buckets.get(key);
  if (!cur || cur.resetAt <= t) {
    const next = { count: 0, resetAt: t + windowMs, lockedUntil: 0 };
    buckets.set(key, next);
    return next;
  }
  return cur;
}

export function clientIp(req: Request): string {
  const xf = req.headers.get("x-forwarded-for");
  if (xf) return xf.split(",")[0]!.trim().slice(0, 64);
  return (req.headers.get("x-real-ip") || "unknown").slice(0, 64);
}

export function hitLimit(
  key: string,
  limit: number,
  windowMs: number
): { ok: boolean; retryAfter: number } {
  const b = get(key, windowMs);
  const t = now();
  if (b.lockedUntil > t) {
    return { ok: false, retryAfter: Math.ceil((b.lockedUntil - t) / 1000) };
  }
  b.count += 1;
  if (b.count > limit) {
    b.lockedUntil = t + windowMs;
    return { ok: false, retryAfter: Math.ceil(windowMs / 1000) };
  }
  return { ok: true, retryAfter: 0 };
}

export function failLogin(ip: string, email: string) {
  hitLimit(`login-ip:${ip}`, 8, 15 * 60_000);
  hitLimit(`login-email:${email}`, 6, 15 * 60_000);
}

export function loginBlocked(ip: string, email: string) {
  const ipB = get(`login-ip:${ip}`, 15 * 60_000);
  const emB = get(`login-email:${email}`, 15 * 60_000);
  const t = now();
  return ipB.lockedUntil > t || emB.lockedUntil > t || ipB.count >= 8 || emB.count >= 6;
}

export function clearLoginFails(ip: string, email: string) {
  buckets.delete(`login-ip:${ip}`);
  buckets.delete(`login-email:${email}`);
}
