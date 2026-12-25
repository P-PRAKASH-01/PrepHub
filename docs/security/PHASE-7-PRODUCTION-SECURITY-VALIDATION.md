# PrepHub — Phase 7: Production Security Validation & Hardening

**Repository:** `P-PRAKASH-01/PrepHub`  
**Branch:** `Security-rework`  
**Starting commit:** `efcd3d7`  
**Date:** 2026-12-26

---

## 1. Scope & Methodology

Phase 7 performed a targeted production security validation pass following Phases 1–6, preserving the established architecture (Firebase Auth only, UID-scoped `localStorage`, Vercel serverless endpoints, no Firestore/Storage, no breaking Firebase upgrade).

---

## 2. Files Inspected & Modified

- **Inspected:** `vercel.json`, `api/_lib/http.js`, `api/_lib/rateLimit.js`, `api/_lib/auth.js`, `api/ai/extract-skills.js`, `api/jobs/search.js`, `src/utils/storage.js`, `src/utils/authLifecycle.js`, `src/components/ProtectedRoute.jsx`, `dist/assets/*`, `package-lock.json`.
- **Modified:**
  - `api/_lib/http.js` — Enforced `https:` scheme on same-host origin matching in production and normalized trailing slashes in `ALLOWED_ORIGINS`.
  - `api/_lib/rateLimit.js` — Trimmed `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` before validation/use and rejected credential-bearing Redis URLs.
  - `vercel.json` — Added `Cross-Origin-Opener-Policy: same-origin-allow-popups` on `/(.*)`.
- **Created:**
  - `tests/phase7-production-validation.test.js` (4 targeted regression tests)
  - `docs/security/PHASE-7-PRODUCTION-SECURITY-VALIDATION.md` (this report)

---

## 3. Confirmed Findings & Fixes

| ID | Severity | Finding | Fix |
| :--- | :--- | :--- | :--- |
| **P7-1** | **Low–Medium** | `applyOriginGuard()` in `api/_lib/http.js` originally allowed `http://` same-host origins (and in `d5159b2` allowed `http://` origins explicitly listed in `ALLOWED_ORIGINS`) in production, and did not strip trailing slashes. | Moved `if (isProd && originUrl.protocol !== "https:") return { allowed: false };` ahead of **both** `isSameHost` and `isListed` checks, preserving HTTP `localhost` in development, and stripped trailing slashes in `getAllowedOrigins()`. |
| **P7-2** | **Low** | `isValidRedisUrl()` permitted embedded credentials (`https://user:pass@...`), and env vars were not trimmed before building the Upstash endpoint URL or `Authorization` header. | Rejected `parsed.username || parsed.password` in `isValidRedisUrl()` and trimmed `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`. |
| **P7-3** | **Low** | `vercel.json` omitted `Cross-Origin-Opener-Policy`. | Added `Cross-Origin-Opener-Policy: same-origin-allow-popups` (protects window isolation while preserving Google OAuth popups). |

---

## 4. Tests Added & Verification Results

Added `tests/phase7-production-validation.test.js` (6 tests):
1. `applyOriginGuard` rejects HTTP same-host downgrade in production and accepts HTTPS.
2. `getAllowedOrigins` normalizes trailing slashes in `ALLOWED_ORIGINS`.
3. `enforceRateLimit` rejects credential-bearing Upstash URLs (`503`) and trims valid HTTPS URL/token cleanly.
4. `vercel.json` includes `Cross-Origin-Opener-Policy: same-origin-allow-popups`.
5. `applyOriginGuard` enforces HTTPS for explicitly allowlisted origins in production while preserving HTTP `localhost` in development.
6. `enforceRateLimit` fails closed with `503` for whitespace-only Upstash env vars in production.

Actual verification results:
- **`npm test`** (`TEST_EXIT=0`, `duration_ms: 474.95`): **75 / 75 passed, 0 failed, 0 skipped** (across 8 test files)
- **`npm run build`** (`BUILD_EXIT=0`): Passed (`vite v8.4.6`, `342ms`, `dist/assets/index-B6obV2Dk.js`, `464.41 kB`)
- **`npm run lint`** (`LINT_EXIT=1`): `✖ 14 problems (13 errors, 1 warning)` — 0 new issues; identical pre-existing baseline in untouched UI files
- **`npm audit`** (`AUDIT_EXIT=1`): `4` affected package entries rolled up as high; `2` distinct advisories (`GHSA-m9gg-hp2v-232j` High, `GHSA-f596-whhp-79r4` Low) on `@grpc/grpc-js@1.9.16`

---

## 5. Remaining Risks

- **Two distinct advisories** (`GHSA-m9gg-hp2v-232j` High, `GHSA-f596-whhp-79r4` Low) on `@grpc/grpc-js@1.9.16` report **4 affected package entries** via `firebase@12.11.0` → `@firebase/firestore-compat@0.4.7` → `@firebase/firestore@4.13.0` → `@grpc/grpc-js@1.9.16`. No direct Firestore/gRPC imports exist in PrepHub; `firebase@13.5.1` upgrade remains deferred to a dedicated compatibility branch.
- Client-side `localStorage` is device-specific and not a boundary against the browser/device owner.
- `api/_lib/auth.js` does not check token revocation (~1-hour token lifetime).
- Pre-existing ESLint baseline (13 errors, 1 warning) remains in untouched UI components.

---

## 6. Production Verification Checklist (Requires Live Vercel Deployment)

These checks **cannot** be completed in the local dev environment and must be verified on Vercel Preview / Production before merging to `main`:
1. Configure `HF_TOKEN`, `ADZUNA_APP_ID`, `ADZUNA_APP_KEY`, `UPSTASH_REDIS_REST_URL` (`https://...`), `UPSTASH_REDIS_REST_TOKEN`, and `REQUIRE_SHARED_RATE_LIMIT=true` in Vercel Project Settings.
2. Confirm Google OAuth popup login works cleanly with `Cross-Origin-Opener-Policy: same-origin-allow-popups` and `Content-Security-Policy-Report-Only`.
3. Confirm profile avatars, Google Fonts, `/api/ai/extract-skills`, and `/api/jobs/search` return zero CSP Report-Only violations.
4. Confirm response headers match `vercel.json` in DevTools Network tab.
5. Confirm shared rate limiting enforces `429` under quota exhaustion and `503` if Redis is unavailable.
6. Switch `Content-Security-Policy-Report-Only` → `Content-Security-Policy` once preview passes cleanly.
7. Rotate old Hugging Face and Adzuna credentials and remove legacy `VITE_*` secrets after production deploy is verified.

---

## 7. Final Completion Assessment

All repository-level hardening items across **Phases 1–7** are implemented and covered by automated regression tests on `Security-rework`. Production readiness is **pending only the live Vercel deployment checks** listed in Section 6.
