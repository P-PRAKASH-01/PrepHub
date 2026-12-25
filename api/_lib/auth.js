import crypto from "node:crypto";

/**
 * Firebase ID token verifier using Node's built-in crypto module.
 * Implements Google's published verification spec for RS256 ID tokens
 * without requiring the heavy firebase-admin SDK.
 *
 * NOTE: Checks cryptographic signature, issuer, audience, expiry, iat,
 * auth_time, and subject (uid). It does NOT call Firebase's backend to
 * check revocation status; tokens remain valid until exp (~1h).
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
  if (!certs || typeof certs !== "object") {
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
  if (!projectId || typeof projectId !== "string") {
    const err = new Error("Server authentication is not configured.");
    err.statusCode = 503;
    err.code = "AUTH_NOT_CONFIGURED";
    throw err;
  }

  if (!token || typeof token !== "string" || token.length > MAX_TOKEN_LENGTH) {
    const err = new Error("Missing or invalid authentication token.");
    err.statusCode = 401;
    err.code = "UNAUTHORIZED";
    throw err;
  }

  const segments = token.split(".");
  if (segments.length !== 3) {
    const err = new Error("Invalid token format.");
    err.statusCode = 401;
    err.code = "UNAUTHORIZED";
    throw err;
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
    const err = new Error("Invalid token encoding.");
    err.statusCode = 401;
    err.code = "UNAUTHORIZED";
    throw err;
  }

  if (header?.alg !== "RS256" || typeof header?.kid !== "string" || !header.kid) {
    const err = new Error("Unsupported token header.");
    err.statusCode = 401;
    err.code = "UNAUTHORIZED";
    throw err;
  }

  let certs;
  try {
    certs = certsOverride || (await fetchGooglePublicCerts(fetchImpl));
  } catch {
    const err = new Error("Authentication service temporarily unavailable.");
    err.statusCode = 503;
    err.code = "AUTH_UNAVAILABLE";
    throw err;
  }

  const cert = certs[header.kid];
  if (!cert) {
    const err = new Error("Token signing key not recognized.");
    err.statusCode = 401;
    err.code = "UNAUTHORIZED";
    throw err;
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
    const err = new Error("Invalid token signature.");
    err.statusCode = 401;
    err.code = "UNAUTHORIZED";
    throw err;
  }

  const expectedIssuer = `https://securetoken.google.com/${projectId}`;

  if (
    payload.aud !== projectId ||
    payload.iss !== expectedIssuer ||
    typeof payload.sub !== "string" ||
    payload.sub.length === 0 ||
    payload.sub.length > 128 ||
    typeof payload.exp !== "number" ||
    payload.exp <= nowSec ||
    typeof payload.iat !== "number" ||
    payload.iat > nowSec + CLOCK_SKEW_SEC ||
    (typeof payload.auth_time === "number" && payload.auth_time > nowSec + CLOCK_SKEW_SEC)
  ) {
    const err = new Error("Token claims validation failed.");
    err.statusCode = 401;
    err.code = "UNAUTHORIZED";
    throw err;
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === "string" ? payload.email : null,
    emailVerified: Boolean(payload.email_verified),
  };
}

export async function authenticateRequest(req, options = {}) {
  if (typeof options.verifyToken === "function") {
    const token = extractBearerToken(req);
    if (!token) {
      const err = new Error("Authentication required.");
      err.statusCode = 401;
      err.code = "UNAUTHORIZED";
      throw err;
    }
    return options.verifyToken(token);
  }

  const token = extractBearerToken(req);
  if (!token) {
    const err = new Error("Authentication required.");
    err.statusCode = 401;
    err.code = "UNAUTHORIZED";
    throw err;
  }

  return verifyFirebaseIdToken(token, options);
}
