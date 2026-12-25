/**
 * Shared HTTP security, validation, and safe logging helpers for Vercel
 * serverless functions. Zero external dependencies.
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

export function getAllowedOrigins(env = process.env) {
  const configured = (env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((o) => o.trim())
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
 * Validates the Origin header as defense-in-depth (NOT authentication).
 * - If no Origin header is present, allows the request to proceed to
 *   mandatory Firebase ID token verification.
 * - If an Origin header is present and matches either the allowed list
 *   or the request's own Host header, sets CORS headers and allows it.
 * - Otherwise rejects with 403 Forbidden.
 */
export function applyOriginGuard(req, res, env = process.env) {
  const origin = req.headers?.origin;
  if (!origin) {
    return { allowed: true };
  }

  const allowedOrigins = getAllowedOrigins(env);
  let originHost = null;
  try {
    originHost = new URL(origin).host;
  } catch {
    return { allowed: false };
  }

  const reqHost = req.headers?.host;
  const isSameHost = Boolean(reqHost && originHost === reqHost);
  const isListed = allowedOrigins.includes(origin);

  if (!isSameHost && !isListed) {
    return { allowed: false };
  }

  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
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
 * Supports pre-parsed req.body (as provided by Vercel) and raw Node streams.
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

export function getClientIp(req) {
  const xff = req.headers?.["x-forwarded-for"];
  if (typeof xff === "string" && xff.trim()) {
    return xff.split(",")[0].trim();
  }
  const realIp = req.headers?.["x-real-ip"];
  if (typeof realIp === "string" && realIp.trim()) {
    return realIp.trim();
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
