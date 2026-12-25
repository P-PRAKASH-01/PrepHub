import crypto from "node:crypto";

/**
 * Shared HTTP security, validation, resilience, and safe logging helpers for
 * Vercel serverless functions. Zero external dependencies.
 */

const DEFAULT_ALLOWED_ORIGINS = [
  "https://preparationtool.vercel.app",
];

const DEV_ALLOWED_ORIGINS = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:4173",
  "http://127.0.0.1:4173",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
];

const SENSITIVE_KEY_PATTERN =
  /token|secret|key|password|authorization|cookie|credential/i;

const SAFE_REQUEST_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

export function getAllowedOrigins(env = process.env) {
  const configured = (env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((o) => o.trim().replace(/\/+$/, ""))
    .filter(Boolean);

  if (configured.length > 0) {
    return configured;
  }

  const isProd =
    env.VERCEL_ENV === "production" || env.NODE_ENV === "production";

  return isProd
    ? [...DEFAULT_ALLOWED_ORIGINS]
    : [...DEFAULT_ALLOWED_ORIGINS, ...DEV_ALLOWED_ORIGINS];
}

export function setSecurityHeaders(res) {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
}

/**
 * Returns a validated request ID from the incoming X-Request-Id header or
 * generates a new UUIDv4. Always sets X-Request-Id on the response.
 */
export function getOrCreateRequestId(req, res) {
  const incoming = req.headers?.["x-request-id"];
  const requestId =
    typeof incoming === "string" && SAFE_REQUEST_ID_PATTERN.test(incoming.trim())
      ? incoming.trim()
      : crypto.randomUUID();

  if (res && typeof res.setHeader === "function") {
    res.setHeader("X-Request-Id", requestId);
  }
  return requestId;
}

/**
 * Validates the Origin header as defense-in-depth (NOT authentication).
 */
export function applyOriginGuard(req, res, env = process.env) {
  const origin = req.headers?.origin;
  if (!origin) {
    return { allowed: true };
  }

  const allowedOrigins = getAllowedOrigins(env);
  let originUrl = null;
  try {
    originUrl = new URL(origin);
  } catch {
    return { allowed: false };
  }

  const isProd =
    env.VERCEL_ENV === "production" || env.NODE_ENV === "production";
  if (isProd && originUrl.protocol !== "https:") {
    return { allowed: false };
  }

  const normalizedOrigin = origin.replace(/\/+$/, "");
  const reqHost = req.headers?.host;
  const isSameHost = Boolean(reqHost && originUrl.host === reqHost);
  const isListed = allowedOrigins.includes(normalizedOrigin);

  if (!isSameHost && !isListed) {
    return { allowed: false };
  }

  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Authorization, Content-Type, X-Request-Id"
  );
  res.setHeader("Access-Control-Expose-Headers", "X-Request-Id, Retry-After");
  res.setHeader("Access-Control-Max-Age", "600");
  return { allowed: true };
}

export function sendJson(res, statusCode, payload) {
  setSecurityHeaders(res);
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(payload));
}

export function sendError(res, statusCode, code, message, extra = {}) {
  return sendJson(res, statusCode, {
    error: {
      code,
      message,
      ...extra,
    },
  });
}

export function isJsonContentType(req) {
  const ct = (req.headers?.["content-type"] || "").toLowerCase();
  return ct === "application/json" || ct.startsWith("application/json;");
}

/**
 * Reads and parses a JSON request body while enforcing a strict raw byte limit.
 */
export async function readJsonBody(req, maxBytes = 32 * 1024) {
  const contentLengthHeader = req.headers?.["content-length"];
  if (contentLengthHeader) {
    const contentLength = Number(contentLengthHeader);
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      const err = new Error("Payload too large.");
      err.statusCode = 413;
      err.code = "PAYLOAD_TOO_LARGE";
      throw err;
    }
  }

  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === "string" || Buffer.isBuffer(req.body)) {
      const rawBytes = Buffer.byteLength(req.body, "utf8");
      if (rawBytes > maxBytes) {
        const err = new Error("Payload too large.");
        err.statusCode = 413;
        err.code = "PAYLOAD_TOO_LARGE";
        throw err;
      }
      try {
        return JSON.parse(req.body.toString("utf8"));
      } catch {
        const err = new Error("Malformed JSON body.");
        err.statusCode = 400;
        err.code = "INVALID_JSON";
        throw err;
      }
    }

    if (typeof req.body === "object") {
      const serializedBytes = Buffer.byteLength(JSON.stringify(req.body), "utf8");
      if (serializedBytes > maxBytes) {
        const err = new Error("Payload too large.");
        err.statusCode = 413;
        err.code = "PAYLOAD_TOO_LARGE";
        throw err;
      }
      return req.body;
    }
  }

  const chunks = [];
  let totalBytes = 0;

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > maxBytes) {
      const err = new Error("Payload too large.");
      err.statusCode = 413;
      err.code = "PAYLOAD_TOO_LARGE";
      throw err;
    }
    chunks.push(buf);
  }

  if (totalBytes === 0) {
    return null;
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    const err = new Error("Malformed JSON body.");
    err.statusCode = 400;
    err.code = "INVALID_JSON";
    throw err;
  }
}

function createResponseTooLargeError() {
  const err = new Error("Upstream response exceeded maximum allowed size.");
  err.name = "ResponseTooLargeError";
  err.code = "UPSTREAM_RESPONSE_TOO_LARGE";
  err.statusCode = 502;
  return err;
}

/**
 * Incrementally reads a streamed upstream JSON response while enforcing a
 * strict maximum decoded byte size. Cancels the stream immediately when the
 * limit is exceeded without buffering the full body.
 */
export async function readUpstreamJsonWithLimit(response, maxBytes = 256 * 1024) {
  const cl = response.headers?.get?.("content-length");
  if (cl) {
    const contentLength = Number(cl);
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      if (response.body?.cancel) {
        await response.body.cancel().catch(() => {});
      }
      throw createResponseTooLargeError();
    }
  }

  // Preferred path: incremental Web ReadableStream reading with immediate cancel
  if (response.body && typeof response.body.getReader === "function") {
    const reader = response.body.getReader();
    const chunks = [];
    let totalBytes = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk =
          value instanceof Uint8Array ? value : Buffer.from(value || []);
        totalBytes += chunk.byteLength;
        if (totalBytes > maxBytes) {
          await reader.cancel().catch(() => {});
          throw createResponseTooLargeError();
        }
        chunks.push(chunk);
      }
    } finally {
      reader.releaseLock?.();
    }

    const combined = Buffer.concat(
      chunks.map((c) => (Buffer.isBuffer(c) ? c : Buffer.from(c)))
    );
    return JSON.parse(combined.toString("utf8"));
  }

  // Fallback for test doubles that expose only text() or json()
  if (typeof response.text === "function") {
    const text = await response.text();
    if (Buffer.byteLength(text, "utf8") > maxBytes) {
      throw createResponseTooLargeError();
    }
    return JSON.parse(text);
  }

  if (typeof response.json === "function") {
    const data = await response.json();
    const serializedBytes = Buffer.byteLength(JSON.stringify(data), "utf8");
    if (serializedBytes > maxBytes) {
      throw createResponseTooLargeError();
    }
    return data;
  }

  throw new Error("Unsupported upstream response body.");
}

const SAFE_RETRY_METHODS = new Set(["GET", "HEAD"]);
const MAX_ALLOWED_RETRIES = 3;
const MAX_ALLOWED_RETRY_DELAY_MS = 5000;

/**
 * Performs a bounded retry ONLY for safe/idempotent HTTP methods (GET, HEAD)
 * unless allowUnsafeMethod is explicitly set to true. Rejects invalid retry
 * configurations.
 */
export async function fetchWithBoundedRetry(
  url,
  init = {},
  {
    fetchImpl = fetch,
    maxRetries = 1,
    baseDelayMs = 200,
    retryableStatuses = [502, 503, 504],
    allowUnsafeMethod = false,
  } = {}
) {
  if (
    !Number.isInteger(maxRetries) ||
    maxRetries < 0 ||
    maxRetries > MAX_ALLOWED_RETRIES
  ) {
    throw new RangeError(
      `maxRetries must be an integer between 0 and ${MAX_ALLOWED_RETRIES}.`
    );
  }
  if (
    typeof baseDelayMs !== "number" ||
    !Number.isFinite(baseDelayMs) ||
    baseDelayMs < 0 ||
    baseDelayMs > MAX_ALLOWED_RETRY_DELAY_MS
  ) {
    throw new RangeError(
      `baseDelayMs must be a finite number between 0 and ${MAX_ALLOWED_RETRY_DELAY_MS}.`
    );
  }

  const method = String(init.method || "GET").toUpperCase();
  if (maxRetries > 0 && !SAFE_RETRY_METHODS.has(method) && !allowUnsafeMethod) {
    throw new Error(
      `Automatic retries are disallowed for unsafe HTTP method '${method}'.`
    );
  }

  let attempt = 0;

  while (true) {
    try {
      const response = await fetchImpl(url, init);
      if (
        attempt < maxRetries &&
        retryableStatuses.includes(response.status)
      ) {
        attempt++;
        if (baseDelayMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, baseDelayMs * attempt));
        }
        continue;
      }
      return response;
    } catch (err) {
      const isTimeout =
        err?.name === "TimeoutError" || err?.name === "AbortError";
      if (attempt < maxRetries && !isTimeout) {
        attempt++;
        if (baseDelayMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, baseDelayMs * attempt));
        }
        continue;
      }
      throw err;
    }
  }
}

/**
 * Extracts client IP with Vercel edge-proxy precedence:
 * 1. x-vercel-forwarded-for (set by Vercel Edge Network)
 * 2. x-real-ip
 * 3. x-forwarded-for (first hop)
 * 4. socket remoteAddress
 */
export function getClientIp(req) {
  const headers = req.headers || {};
  const candidates = [
    headers["x-vercel-forwarded-for"],
    headers["x-real-ip"],
    headers["x-forwarded-for"],
  ];

  for (const raw of candidates) {
    if (typeof raw === "string" && raw.trim()) {
      const first = raw.split(",")[0].trim();
      if (first && first.length <= 64) {
        return first;
      }
    }
  }

  return req.socket?.remoteAddress || "unknown";
}

function redactValue(value) {
  if (value === null || value === undefined) return value;
  if (typeof value === "string") {
    return value
      .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]")
      .replace(/hf_[A-Za-z0-9]+/g, "hf_[REDACTED]")
      .replace(/(app_key=)[^&\s]+/gi, "$1[REDACTED]")
      .replace(/(app_id=)[^&\s]+/gi, "$1[REDACTED]");
  }
  if (Array.isArray(value)) {
    return value.map(redactValue);
  }
  if (typeof value === "object") {
    const sanitized = {};
    for (const [k, v] of Object.entries(value)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        sanitized[k] = "[REDACTED]";
      } else {
        sanitized[k] = redactValue(v);
      }
    }
    return sanitized;
  }
  return value;
}

export function safeLog(level, event, meta = {}) {
  const record = {
    level,
    event,
    ts: new Date().toISOString(),
    ...redactValue(meta),
  };
  const line = JSON.stringify(record);
  if (level === "error") {
    console.error(line);
  } else if (level === "warn") {
    console.warn(line);
  } else {
    console.info(line);
  }
}
