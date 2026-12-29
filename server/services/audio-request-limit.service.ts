export interface RateLimitVerdict {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

export class AudioRequestLimitService {
  private readonly buckets = new Map<string, number[]>();
  private readonly maxRequests: number;
  private readonly windowMs: number;

  constructor(maxRequests = 40, windowMs = 60_000) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
  }

  check(key: string, now = Date.now()): RateLimitVerdict {
    const cutoff = now - this.windowMs;
    const recent = (this.buckets.get(key) || []).filter(ts => ts > cutoff);
    if (recent.length >= this.maxRequests) {
      const oldest = recent[0] || now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + this.windowMs - now) / 1000));
      this.buckets.set(key, recent);
      return { allowed: false, remaining: 0, retryAfterSec };
    }
    recent.push(now);
    this.buckets.set(key, recent);
    // Periodic bound to prevent unbounded key growth
    if (this.buckets.size > 2000) {
      const firstKey = this.buckets.keys().next().value;
      if (firstKey) this.buckets.delete(firstKey);
    }
    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - recent.length),
      retryAfterSec: 0,
    };
  }
}
