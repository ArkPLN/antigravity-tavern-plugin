import { createHash, timingSafeEqual } from 'node:crypto';

export const AUTH_FAILURE_THRESHOLD = 5;
export const AUTH_BACKOFF_TIERS_MS = [30_000, 120_000, 600_000] as const;
const DEFAULT_MAX_ENTRIES = 4096;

export interface AuthRateLimitStatus {
  allowed: boolean;
  retryAfterSec: number;
  failures: number;
  tier: number;
}

export interface AuthRateLimiterOptions {
  now?: () => number;
  maxEntries?: number;
  failureThreshold?: number;
  backoffTiersMs?: readonly number[];
}

interface AuthRateLimitRecord {
  failures: number;
  tier: number;
  blockedUntilMs: number;
  lastSeenMs: number;
}

export function computeSha256Hex(content: string | Buffer): string {
  return createHash('sha256').update(content).digest('hex');
}

export function extractBearerToken(
  authHeader: string | string[] | undefined,
): string | null {
  const raw = Array.isArray(authHeader) ? authHeader[0] : authHeader;
  if (typeof raw !== 'string') {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  const match = /^Bearer\s+(\S+)$/i.exec(trimmed);
  if (!match || !match[1]) {
    return null;
  }
  return match[1];
}

export function verifyBearerSecret(
  provided: string | null,
  expectedSecret: string,
): boolean {
  if (typeof provided !== 'string' || provided.length === 0) {
    return false;
  }
  if (typeof expectedSecret !== 'string' || expectedSecret.length === 0) {
    return false;
  }
  const providedDigest = createHash('sha256').update(provided, 'utf8').digest();
  const expectedDigest = createHash('sha256').update(expectedSecret, 'utf8').digest();
  return timingSafeEqual(providedDigest, expectedDigest);
}

export class AuthRateLimiter {
  private readonly now: () => number;
  private readonly maxEntries: number;
  private readonly failureThreshold: number;
  private readonly backoffTiersMs: readonly number[];
  private readonly records = new Map<string, AuthRateLimitRecord>();

  public constructor(options: AuthRateLimiterOptions = {}) {
    this.now = options.now ?? (() => Date.now());
    this.maxEntries =
      typeof options.maxEntries === 'number' &&
      Number.isInteger(options.maxEntries) &&
      options.maxEntries > 0
        ? options.maxEntries
        : DEFAULT_MAX_ENTRIES;
    this.failureThreshold =
      typeof options.failureThreshold === 'number' &&
      Number.isInteger(options.failureThreshold) &&
      options.failureThreshold > 0
        ? options.failureThreshold
        : AUTH_FAILURE_THRESHOLD;
    this.backoffTiersMs =
      options.backoffTiersMs && options.backoffTiersMs.length > 0
        ? [...options.backoffTiersMs]
        : AUTH_BACKOFF_TIERS_MS;
  }

  public check(ip: string): AuthRateLimitStatus {
    const key = this.normalizeIp(ip);
    const rec = this.records.get(key);
    if (!rec) {
      return { allowed: true, retryAfterSec: 0, failures: 0, tier: 0 };
    }
    const nowMs = this.now();
    rec.lastSeenMs = nowMs;
    this.touchLru(key, rec);
    if (rec.blockedUntilMs > nowMs) {
      const retryAfterSec = Math.max(1, Math.ceil((rec.blockedUntilMs - nowMs) / 1000));
      return {
        allowed: false,
        retryAfterSec,
        failures: rec.failures,
        tier: rec.tier,
      };
    }
    return {
      allowed: true,
      retryAfterSec: 0,
      failures: rec.failures,
      tier: rec.tier,
    };
  }

  public recordFailure(ip: string): AuthRateLimitStatus {
    const key = this.normalizeIp(ip);
    const nowMs = this.now();
    let rec = this.records.get(key);
    if (!rec) {
      this.evictIfNeeded(nowMs);
      rec = { failures: 0, tier: 0, blockedUntilMs: 0, lastSeenMs: nowMs };
      this.records.set(key, rec);
    }

    rec.lastSeenMs = nowMs;
    this.touchLru(key, rec);

    if (rec.blockedUntilMs > nowMs) {
      const retryAfterSec = Math.max(1, Math.ceil((rec.blockedUntilMs - nowMs) / 1000));
      return {
        allowed: false,
        retryAfterSec,
        failures: rec.failures,
        tier: rec.tier,
      };
    }

    rec.failures += 1;
    if (rec.failures % this.failureThreshold === 0) {
      const nextTier = Math.min(rec.tier + 1, this.backoffTiersMs.length);
      rec.tier = nextTier;
      const durationMs =
        this.backoffTiersMs[nextTier - 1] ??
        this.backoffTiersMs[this.backoffTiersMs.length - 1] ??
        30_000;
      rec.blockedUntilMs = nowMs + durationMs;
      return {
        allowed: false,
        retryAfterSec: Math.max(1, Math.ceil(durationMs / 1000)),
        failures: rec.failures,
        tier: rec.tier,
      };
    }

    return {
      allowed: true,
      retryAfterSec: 0,
      failures: rec.failures,
      tier: rec.tier,
    };
  }

  public recordSuccess(ip: string): void {
    const key = this.normalizeIp(ip);
    this.records.delete(key);
  }

  public size(): number {
    return this.records.size;
  }

  private normalizeIp(ip: string): string {
    const trimmed = ip.trim();
    if (!trimmed) {
      return 'unknown';
    }
    return trimmed.startsWith('::ffff:') ? trimmed.slice(7) : trimmed;
  }

  private touchLru(key: string, rec: AuthRateLimitRecord): void {
    this.records.delete(key);
    this.records.set(key, rec);
  }

  private evictIfNeeded(nowMs: number): void {
    if (this.records.size < this.maxEntries) {
      return;
    }
    // Pass 1: evict expired / unblocked stale entries first.
    for (const [k, v] of this.records.entries()) {
      if (v.blockedUntilMs <= nowMs) {
        this.records.delete(k);
        if (this.records.size < this.maxEntries) {
          return;
        }
      }
    }
    // Pass 2: evict oldest LRU entries.
    for (const k of this.records.keys()) {
      this.records.delete(k);
      if (this.records.size < this.maxEntries) {
        return;
      }
    }
  }
}
