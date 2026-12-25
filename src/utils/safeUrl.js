/**
 * Safe URL validation helper for client-side external links and navigation.
 * Rejects javascript:, data:, vbscript:, file:, embedded credentials
 * (user:pass@host), control characters, and malformed URLs.
 * Only allows https: (and http: when explicitly permitted).
 */

export function isSafeExternalUrl(rawUrl, { allowHttp = false } = {}) {
  if (typeof rawUrl !== "string") return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;

  // Reject ASCII control characters / embedded whitespace obfuscation
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) return false;

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  // Reject deceptive credential-bearing URLs (e.g. https://trusted.com@evil.com)
  if (parsed.username || parsed.password) {
    return false;
  }

  if (parsed.protocol === "https:") {
    return true;
  }
  if (allowHttp && parsed.protocol === "http:") {
    return true;
  }
  return false;
}

export function getSafeExternalUrl(rawUrl, options = {}) {
  if (!isSafeExternalUrl(rawUrl, options)) {
    return null;
  }
  return new URL(rawUrl.trim()).toString();
}
