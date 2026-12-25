import crypto from "node:crypto";

/**
 * Pluggable rate limiter for Vercel serverless functions.
 *
 * 1. Shared store (recommended for production):
 *    Configure UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN to enforce
 *    atomic fixed-window limits across all serverless instances.
 *
 * 2. Fallback store (single-instance memory):
 *    When Upstash credentials are not set, uses a bounded per-instance Map.
 *    This is NOT globally shared across concurrent Vercel isolates, so
 *    configuring Upstash Redis is strongly recommended for production.
 */

const memoryStore = new Map();
const MAX_MEMORY_KEYS = 5000;

export function clearMemoryRateLimits() {
  memoryStore.clear();
}

export function hashIdentifier(value) {
  return crypto
    .createHash("sha256")
    .update(String(value || "unknown"))
    .digest("hex")
    .slice(0, 16);
}

function pruneMemoryStore(nowMs) {
  if (memoryStore.size < MAX_MEMORY_KEYS) return;
  for (const [key, entry] of memoryStore.entries()) {
    if (entry.resetAt <= nowMs) {
      memoryStore.delete(key);
    }
  }
  if (memoryStore.size >= MAX_MEMORY_KEYS) {
    const oldestKey = memoryStore.keys().next().value;
    if (oldestKey !== undefined) {
      memoryStore.delete(oldestKey);
    }
  }
}

function checkMemoryRateLimit(key, limit, windowMs, nowMs) {
  pruneMemoryStore(nowMs);
  const existing = memoryStore.get(key);

  if (!existing || existing.resetAt <= nowMs) {
    const resetAt = nowMs + windowMs;
    memoryStore.set(key, { count: 1, resetAt });
    return {
      allowed: true,
      limit,
      remaining: Math.max(0, limit - 1),
      resetAt,
      retryAfterSec: 0,
      store: "memory",
    };
  }

  existing.count += 1;
  const allowed = existing.count <= limit;
  const retryAfterSec = allowed
    ? 0
    : Math.max(1, Math.ceil((existing.resetAt - nowMs) / 1000));

  return {
    allowed,
    limit,
    remaining: Math.max(0, limit - existing.count),
    resetAt: existing.resetAt,
    retryAfterSec,
    store: "memory",
  };
}

async function checkUpstashRateLimit(
  key,
  limit,
  windowMs,
  { url, token, fetchImpl = fetch, nowMs = Date.now() }
) {
  const endpoint = `${url.replace(/\/$/, "")}/pipeline`;
  const response = await fetchImpl(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify([
      ["INCR", key],
      ["PTTL", key],
    ]),
    signal: AbortSignal.timeout(3000),
  });

  if (!response.ok) {
    throw new Error(`Rate limit store error (${response.status})`);
  }

  const data = await response.json();
  const count = Number(data?.[0]?.result ?? 0);
  let pttl = Number(data?.[1]?.result ?? -1);

  if (count === 1 || pttl < 0) {
    await fetchImpl(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify([["PEXPIRE", key, String(windowMs)]]),
      signal: AbortSignal.timeout(3000),
    });
    pttl = windowMs;
  }

  const allowed = count <= limit;
  const resetAt = nowMs + Math.max(0, pttl);
  const retryAfterSec = allowed ? 0 : Math.max(1, Math.ceil(pttl / 1000));

  return {
    allowed,
    limit,
    remaining: Math.max(0, limit - count),
    resetAt,
    retryAfterSec,
    store: "upstash-redis",
  };
}

export function setRateLimitHeaders(res, result) {
  res.setHeader("X-RateLimit-Limit", String(result.limit));
  res.setHeader("X-RateLimit-Remaining", String(result.remaining));
  res.setHeader("X-RateLimit-Reset", String(Math.ceil(result.resetAt / 1000)));
  if (!result.allowed && result.retryAfterSec > 0) {
    res.setHeader("Retry-After", String(result.retryAfterSec));
  }
}

export async function enforceRateLimit({
  namespace,
  identifier,
  limit,
  windowMs,
  env = process.env,
  fetchImpl = fetch,
  nowMs = Date.now(),
}) {
  const safeKey = `rl:${namespace}:${hashIdentifier(identifier)}`;
  const upstashUrl = env.UPSTASH_REDIS_REST_URL;
  const upstashToken = env.UPSTASH_REDIS_REST_TOKEN;

  if (upstashUrl && upstashToken) {
    try {
      return await checkUpstashRateLimit(safeKey, limit, windowMs, {
        url: upstashUrl,
        token: upstashToken,
        fetchImpl,
        nowMs,
      });
    } catch {
      // Fail open to bounded memory limiter if Redis is momentarily unreachable
      return checkMemoryRateLimit(safeKey, limit, windowMs, nowMs);
    }
  }

  return checkMemoryRateLimit(safeKey, limit, windowMs, nowMs);
}
