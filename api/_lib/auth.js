import crypto from "node:crypto";

/**
 * Firebase ID token verifier using Node's built-in crypto module.
 * Implements Google's published verification specification for RS256 ID tokens
 * without requiring the heavy firebase-admin SDK.
 *
 * Validated per Firebase specification:
 * - Header: alg === "RS256", non-empty string kid matching Google x509 certs
 * - Signature: RS256 (RSA-SHA256) verified against the matching certificate
 * - exp: finite integer, strictly in the future (exp > nowSec)
 * - iat: finite integer, in the past (iat <= nowSec + CLOCK_SKEW_SEC)
 * - aud: exact match to Firebase project ID
 * - iss: exact match to "https://securetoken.google.com/<projectId>"
 * - sub: non-empty string, max 128 characters
 * - auth_time: REQUIRED finite integer, in the past (auth_time <= nowSec + CLOCK_SKEW_SEC)
 * - Consistency: exp > iat
 *
 * NOTE: Does not call Firebase Auth's backend for token revocation checks;
 * revoked tokens remain valid until exp (~1 hour). For revocation checking,
 * adopt firebase-admin verifyIdToken(token, true).
 */

const GOOGLE_CERTS_URL =
  "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";

const MAX_TOKEN_LENGTH = 4096;
const CERT_FALLBACK_TTL_MS = 60 * 60 * 1000;
const CLOCK_SKEW_SEC = 5;

let cachedCerts = null;
let cachedCertsExpiresAt = 0;

function base64UrlDecode(segment) {
  return Buffer.from(segment, "base64url");
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isFiniteInteger(value) {
  return typeof value === "number" && Number.isFinite(value) && Number.isInteger(value);
}

function createAuthError(statusCode, code, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  return err;
}

function parseMaxAgeMs(cacheControlHeader) {
  if (!cacheControlHeader) return CERT_FALLBACK_TTL_MS;
  const match = cacheControlHeader.match(/max-age=(\d+)/i);
  if (!match) return CERT_FALLBACK_TTL_MS;
  const seconds = Number(match[1]);
  if (!Number.isFinite(seconds) || seconds <= 0) return CERT_FALLBACK_TTL_MS;
  return Math.min(seconds * 1000, 6 * 60 * 60 * 1000);
}

export function clearCertCache() {
  cachedCerts = null;
  cachedCertsExpiresAt = 0;
}

async function fetchGooglePublicCerts(fetchImpl = fetch) {
  const now = Date.now();
  if (cachedCerts && now < cachedCertsExpiresAt) {
    return cachedCerts;
  }

  const response = await fetchImpl(GOOGLE_CERTS_URL, {
    signal: AbortSignal.timeout(5000),
  });

  if (!response.ok) {
    throw new Error(`Unable to fetch signing certificates (${response.status})`);
  }

  const certs = await response.json();
  if (!isPlainObject(certs)) {
    throw new Error("Invalid certificate payload.");
  }

  const ttlMs = parseMaxAgeMs(response.headers?.get("cache-control"));
  cachedCerts = certs;
  cachedCertsExpiresAt = now + ttlMs;
  return certs;
}

export function extractBearerToken(req) {
  const header = req.headers?.authorization;
  if (typeof header !== "string") return null;

  const parts = header.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0].toLowerCase() !== "bearer") {
    return null;
  }

  const token = parts[1];
  if (!token || token.length > MAX_TOKEN_LENGTH) {
    return null;
  }

  return token;
}

export async function verifyFirebaseIdToken(
  token,
  {
    projectId = process.env.FIREBASE_PROJECT_ID ||
      process.env.VITE_FIREBASE_PROJECT_ID,
    fetchImpl = fetch,
    certsOverride = null,
    nowSec = Math.floor(Date.now() / 1000),
  } = {}
) {
  if (!projectId || typeof projectId !== "string" || !projectId.trim()) {
    throw createAuthError(
      503,
      "AUTH_NOT_CONFIGURED",
      "Server authentication is not configured."
    );
  }

  if (!token || typeof token !== "string" || token.length > MAX_TOKEN_LENGTH) {
    throw createAuthError(
      401,
      "UNAUTHORIZED",
      "Missing or invalid authentication token."
    );
  }

  const segments = token.split(".");
  if (segments.length !== 3 || segments.some((s) => s.length === 0)) {
    throw createAuthError(401, "UNAUTHORIZED", "Invalid token format.");
  }

  const [headerB64, payloadB64, signatureB64] = segments;
  let header;
  let payload;
  let signature;

  try {
    header = JSON.parse(base64UrlDecode(headerB64).toString("utf8"));
    payload = JSON.parse(base64UrlDecode(payloadB64).toString("utf8"));
    signature = base64UrlDecode(signatureB64);
  } catch {
    throw createAuthError(401, "UNAUTHORIZED", "Invalid token encoding.");
  }

  if (
    !isPlainObject(header) ||
    !isPlainObject(payload) ||
    header.alg !== "RS256" ||
    typeof header.kid !== "string" ||
    !header.kid.trim()
  ) {
    throw createAuthError(401, "UNAUTHORIZED", "Unsupported token header.");
  }

  let certs;
  try {
    certs = certsOverride || (await fetchGooglePublicCerts(fetchImpl));
  } catch {
    throw createAuthError(
      503,
      "AUTH_UNAVAILABLE",
      "Authentication service temporarily unavailable."
    );
  }

  const cert = Object.prototype.hasOwnProperty.call(certs, header.kid)
    ? certs[header.kid]
    : null;
  if (typeof cert !== "string" || !cert) {
    throw createAuthError(
      401,
      "UNAUTHORIZED",
      "Token signing key not recognized."
    );
  }

  const signingInput = `${headerB64}.${payloadB64}`;
  const verifier = crypto.createVerify("RSA-SHA256");
  verifier.update(signingInput);
  verifier.end();

  let signatureValid = false;
  try {
    signatureValid = verifier.verify(cert, signature);
  } catch {
    signatureValid = false;
  }

  if (!signatureValid) {
    throw createAuthError(401, "UNAUTHORIZED", "Invalid token signature.");
  }

  const expectedIssuer = `https://securetoken.google.com/${projectId.trim()}`;

  // Required claim validation per Firebase ID token verification spec
  if (payload.aud !== projectId.trim()) {
    throw createAuthError(401, "UNAUTHORIZED", "Invalid token audience.");
  }

  if (payload.iss !== expectedIssuer) {
    throw createAuthError(401, "UNAUTHORIZED", "Invalid token issuer.");
  }

  if (
    typeof payload.sub !== "string" ||
    payload.sub.length === 0 ||
    payload.sub.length > 128
  ) {
    throw createAuthError(401, "UNAUTHORIZED", "Invalid token subject.");
  }

  if (!isFiniteInteger(payload.exp) || payload.exp <= nowSec) {
    throw createAuthError(401, "UNAUTHORIZED", "Token has expired or has invalid expiration.");
  }

  if (!isFiniteInteger(payload.iat) || payload.iat > nowSec + CLOCK_SKEW_SEC) {
    throw createAuthError(401, "UNAUTHORIZED", "Invalid token issued-at time.");
  }

  if (payload.exp <= payload.iat) {
    throw createAuthError(401, "UNAUTHORIZED", "Invalid token lifetime.");
  }

  if (
    !isFiniteInteger(payload.auth_time) ||
    payload.auth_time <= 0 ||
    payload.auth_time > nowSec + CLOCK_SKEW_SEC
  ) {
    throw createAuthError(401, "UNAUTHORIZED", "Missing or invalid token auth_time.");
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === "string" ? payload.email : null,
    emailVerified: Boolean(payload.email_verified),
  };
}

export async function authenticateRequest(req, options = {}) {
  const token = extractBearerToken(req);
  if (!token) {
    throw createAuthError(401, "UNAUTHORIZED", "Authentication required.");
  }

  if (typeof options.verifyToken === "function") {
    return options.verifyToken(token);
  }

  return verifyFirebaseIdToken(token, options);
}
