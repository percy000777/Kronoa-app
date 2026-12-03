import type express from 'express';

interface BucketEntry {
  timestamps: number[];
  lastTouchedMs: number;
}

const buckets = new Map<string, BucketEntry>();
let lastPruneMs = 0;

function pruneStaleBuckets(nowMs: number, maxAgeMs = 15 * 60 * 1000) {
  if (nowMs - lastPruneMs < 60 * 1000) return;
  lastPruneMs = nowMs;
  for (const [key, entry] of buckets.entries()) {
    if (nowMs - entry.lastTouchedMs > maxAgeMs) {
      buckets.delete(key);
    }
  }
}

export function extractClientIp(req: express.Request): string {
  const xff = String(req.headers['x-forwarded-for'] || '').trim();
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first.slice(0, 80);
  }
  const realIp = String(req.headers['x-real-ip'] || '').trim();
  if (realIp) return realIp.slice(0, 80);
  const raw = String(req.ip || req.socket?.remoteAddress || 'unknown').trim();
  return (raw || 'unknown').slice(0, 80);
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export function consumeRateLimit(
  bucketKey: string,
  maxRequests: number,
  windowMs: number,
  nowMs = Date.now()
): RateLimitResult {
  pruneStaleBuckets(nowMs);
  const entry = buckets.get(bucketKey) || {timestamps: [], lastTouchedMs: nowMs};
  const cutoff = nowMs - windowMs;
  const active = entry.timestamps.filter((ts) => ts > cutoff);

  if (active.length >= maxRequests) {
    const oldest = active[0] || nowMs;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1000));
    buckets.set(bucketKey, {timestamps: active, lastTouchedMs: nowMs});
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
    };
  }

  active.push(nowMs);
  buckets.set(bucketKey, {timestamps: active, lastTouchedMs: nowMs});
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - active.length),
    retryAfterSeconds: 0,
  };
}
