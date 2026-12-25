import crypto from "node:crypto";

/**
 * Pluggable rate limiter for Vercel serverless functions.
 *
 * 1. Shared store (required for production):
 *    Configure UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN.
 *    Uses an atomic Lua EVAL script so INCR + PEXPIRE execute in a single
 *    Redis operation with no race condition under concurrent requests.
 *    When Redis IS configured but unavailable/malformed, the limiter
 *    FAILS CLOSED (returns allowed: false, unavailable: true, statusCode: 503).
 *
 * 2. Local development fallback (single-instance memory):
 *    When Redis is NOT configured, uses a bounded per-instance Map.
 *    NOT production-grade protection across multiple serverless isolates.
 *    If REQUIRE_SHARED_RATE_LIMIT="true" is set, missing Redis fails closed.
 */

const memoryStore = new Map();
const MAX_MEMORY_KEYS = 5000;
let warnedMemoryFallback = false;

const ATOMIC_FIXED_WINDOW_LUA = `
local current = redis.call('INCR', KEYS[1])
local pttl = redis.call('PTTL', KEYS[1])
if current == 1 or pttl < 0 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
  pttl = tonumber(ARGV[1])
end
return {current, pttl}
`.trim();

export function clearMemoryRateLimits() {
  memoryStore.clear();
  warnedMemoryFallback = false;
}

export function hashIdentifier(value) {
  return crypto
    .createHash("sha256")
    .update(String(value || "unknown"))
    .digest("hex")
    .slice(0, 16);
}

function createRateLimitConfigError(message) {
  const err = new Error(message);
  err.statusCode = 503;
  err.code = "INVALID_RATE_LIMIT_CONFIG";
  return err;
}

export function parsePositiveIntConfig(rawValue, fallback, name) {
  if (rawValue === undefined || rawValue === null || String(rawValue).trim() === "") {
    return fallback;
  }
  const str = String(rawValue).trim();
  if (!/^\d+$/.test(str)) {
    throw createRateLimitConfigError(
      `Invalid rate-limit configuration for ${name}.`
    );
  }
  const parsed = Number(str);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw createRateLimitConfigError(
      `Invalid rate-limit configuration for ${name}.`
    );
  }
  return parsed;
}

export function validateRateLimitParams({ limit, windowMs }) {
  if (!Number.isSafeInteger(limit) || limit <= 0) {
    throw createRateLimitConfigError("Rate limit quota must be a positive integer.");
  }
  if (!Number.isSafeInteger(windowMs) || windowMs < 1000) {
    throw createRateLimitConfigError(
      "Rate limit window must be an integer of at least 1000ms."
    );
  }
}

function isValidRedisUrl(url) {
  if (typeof url !== "string" || !url.trim()) return false;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== "https:") return false;
    if (parsed.username || parsed.password) return false;
    return true;
  } catch {
    return false;
  }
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
      unavailable: false,
      store: "memory-dev-only",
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
    unavailable: false,
    store: "memory-dev-only",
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
      ["EVAL", ATOMIC_FIXED_WINDOW_LUA, "1", key, String(windowMs)],
    ]),
    signal: AbortSignal.timeout(3000),
  });

  if (!response.ok) {
    throw new Error(`Rate limit store error (${response.status})`);
  }

  const data = await response.json();
  const evalResult = data?.[0]?.result;
  if (!Array.isArray(evalResult) || evalResult.length < 2) {
    throw new Error("Invalid response from rate limit store.");
  }

  const count = Number(evalResult[0]);
  const pttl = Number(evalResult[1]);
  if (!Number.isFinite(count) || count < 1 || !Number.isFinite(pttl)) {
    throw new Error("Invalid counter values from rate limit store.");
  }

  const effectivePttl = pttl > 0 ? pttl : windowMs;
  const allowed = count <= limit;
  const resetAt = nowMs + effectivePttl;
  const retryAfterSec = allowed
    ? 0
    : Math.max(1, Math.ceil(effectivePttl / 1000));

  return {
    allowed,
    limit,
    remaining: Math.max(0, limit - count),
    resetAt,
    retryAfterSec,
    unavailable: false,
    store: "upstash-redis",
  };
}

export function setRateLimitHeaders(res, result) {
  if (!result || result.unavailable) {
    if (result?.retryAfterSec > 0) {
      res.setHeader("Retry-After", String(result.retryAfterSec));
    }
    return;
  }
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
  validateRateLimitParams({ limit, windowMs });

  const safeKey = `rl:${namespace}:${hashIdentifier(identifier)}`;
  const upstashUrl =
    typeof env.UPSTASH_REDIS_REST_URL === "string"
      ? env.UPSTASH_REDIS_REST_URL.trim()
      : "";
  const upstashToken =
    typeof env.UPSTASH_REDIS_REST_TOKEN === "string"
      ? env.UPSTASH_REDIS_REST_TOKEN.trim()
      : "";
  const hasAnyRedisConfig = Boolean(
    env.UPSTASH_REDIS_REST_URL || env.UPSTASH_REDIS_REST_TOKEN
  );
  const requireShared = env.REQUIRE_SHARED_RATE_LIMIT === "true";
  const isProd =
    env.VERCEL_ENV === "production" || env.NODE_ENV === "production";

  if (hasAnyRedisConfig) {
    if (!isValidRedisUrl(upstashUrl) || !upstashToken || !String(upstashToken).trim()) {
      return {
        allowed: false,
        unavailable: true,
        statusCode: 503,
        retryAfterSec: 30,
        limit,
        remaining: 0,
        resetAt: nowMs + 30000,
        store: "upstash-redis",
      };
    }

    try {
      return await checkUpstashRateLimit(safeKey, limit, windowMs, {
        url: upstashUrl,
        token: upstashToken,
        fetchImpl,
        nowMs,
      });
    } catch {
      // Fail closed when shared Redis store is configured but unavailable
      return {
        allowed: false,
        unavailable: true,
        statusCode: 503,
        retryAfterSec: 30,
        limit,
        remaining: 0,
        resetAt: nowMs + 30000,
        store: "upstash-redis",
      };
    }
  }

  if (requireShared || isProd) {
    return {
      allowed: false,
      unavailable: true,
      statusCode: 503,
      retryAfterSec: 30,
      limit,
      remaining: 0,
      resetAt: nowMs + 30000,
      store: "unconfigured",
    };
  }

  if (!warnedMemoryFallback) {
    warnedMemoryFallback = true;
    console.warn(
      JSON.stringify({
        level: "warn",
        event: "rate_limit_memory_fallback",
        message:
          "Shared Redis rate-limit store not configured; using local-development in-memory fallback (NOT production-grade).",
      })
    );
  }

  return checkMemoryRateLimit(safeKey, limit, windowMs, nowMs);
}

/**
 * Enforces both per-IP and per-user rate limits.
 * Returns the first failing result (429 or 503), or the per-user result if both pass.
 */
export async function enforceDualRateLimit({
  namespace,
  userId,
  clientIp,
  userLimit,
  ipLimit,
  windowMs,
  env = process.env,
  fetchImpl = fetch,
  nowMs = Date.now(),
}) {
  const ipResult = await enforceRateLimit({
    namespace: `${namespace}:ip`,
    identifier: clientIp || "unknown",
    limit: ipLimit,
    windowMs,
    env,
    fetchImpl,
    nowMs,
  });

  if (!ipResult.allowed) {
    return { ...ipResult, scope: "ip" };
  }

  const userResult = await enforceRateLimit({
    namespace: `${namespace}:user`,
    identifier: userId || "anonymous",
    limit: userLimit,
    windowMs,
    env,
    fetchImpl,
    nowMs,
  });

  return { ...userResult, scope: "user" };
}
