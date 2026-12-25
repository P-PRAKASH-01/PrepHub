# PrepHub — Phase 5: Production Security & Deployment Readiness Audit

**Repository:** `P-PRAKASH-01/PrepHub`  
**Branch:** `Security-rework`  
**Starting commit:** `9531ee63316734b51e55b1e18d6f4bec5f0d2c93`  
**Date:** 2026-12-26

---

## 1. Initial Findings

Phases 1–4 implemented the core server-side API protections, UID-scoped `localStorage` isolation, frontend security headers (`Content-Security-Policy-Report-Only`), and resilient error handling. Phase 5 verified production readiness across three workstreams without introducing new architecture, paid services, or Firebase major upgrades:

- **Shared rate limiting (`api/_lib/rateLimit.js`):** Already implements atomic Upstash Redis `EVAL` and `REQUIRE_SHARED_RATE_LIMIT=true` fail-closed `503 RATE_LIMIT_UNAVAILABLE`. Endpoint-level tests proving both `/api/ai/extract-skills` and `/api/jobs/search` fail closed under missing/unreachable Redis were missing.
- **CSP enforcement (`vercel.json`):** Remains in `Content-Security-Policy-Report-Only` mode. Live Vercel Preview browser verification has not been executed from this environment, so CSP must remain Report-Only until preview checks pass.
- **Secret hygiene:** No `.env`, `.pem`, `.key`, `.crt`, or service-account files are tracked in Git. Only `.env.example` is tracked. No server-only credentials appear in `src/` or `dist/assets/*`.

---

## 2. Files Inspected & Modified

- **Inspected:** `api/_lib/rateLimit.js`, `api/_lib/http.js`, `api/ai/extract-skills.js`, `api/jobs/search.js`, `vercel.json`, `.gitignore`, `.env.example`, `src/**`.
- **Created (commit `7299bda`):**
  - `tests/phase5-production-readiness.test.js`
  - `docs/security/PHASE-5-PRODUCTION-SECURITY-AUDIT.md`
- **Modified (targeted corrections commit):**
  - `api/_lib/rateLimit.js` — (1) Enforced **HTTPS-only** `UPSTASH_REDIS_REST_URL` in `isValidRedisUrl()`; (2) Made production (`NODE_ENV=production` or `VERCEL_ENV=production`) **automatically fail closed** with `503 RATE_LIMIT_UNAVAILABLE` when Redis is missing, preserving the in-memory fallback for local development only.
  - `tests/api-security.test.js` & `tests/phase4-resilience.test.js` — Updated `baseEnv()` to `development` so non-Redis unit tests exercise local dev fallback explicitly.
  - `tests/phase5-production-readiness.test.js` — Added 3 tests: HTTP/malformed Upstash URL rejection (`503`), production fail-closed vs. local dev fallback, and successful `/api/ai/extract-skills` (`200`) verifying shared Redis runs before Hugging Face.
  - `docs/security/PHASE-5-PRODUCTION-SECURITY-AUDIT.md` — Updated with corrections and verified command outputs.

---

## 3. Workstream A — Shared Rate Limiting

Required Vercel production environment variables:
- `UPSTASH_REDIS_REST_URL` (**must use `https://`**)
- `UPSTASH_REDIS_REST_TOKEN`
- `REQUIRE_SHARED_RATE_LIMIT=true` (recommended explicit flag; production `NODE_ENV=production` / `VERCEL_ENV=production` also fails closed automatically when Redis is unset)

Verified behavior (automated endpoint tests):
- `http://`, `ftp://`, or malformed `UPSTASH_REDIS_REST_URL` → HTTP `503 RATE_LIMIT_UNAVAILABLE` without calling `fetch` or leaking the token.
- Missing Redis in `NODE_ENV=production`, `VERCEL_ENV=production`, or with `REQUIRE_SHARED_RATE_LIMIT=true` → HTTP `503 RATE_LIMIT_UNAVAILABLE` with `Retry-After` on both endpoints.
- Local development (`NODE_ENV=development`, `VERCEL_ENV=development`) without Redis → in-memory fallback preserved.
- Configured Redis unreachable → HTTP `503 RATE_LIMIT_UNAVAILABLE` on both endpoints before calling upstream providers; no Upstash token leaked.
- Shared HTTPS Redis normal requests → HTTP `200` on both `/api/jobs/search` and `/api/ai/extract-skills` (dual Redis IP + user checks verified to run before Hugging Face); quota exhaustion → HTTP `429 RATE_LIMITED`.

> **Status:** Production-wide shared rate limiting is **NOT yet verified live on Vercel** until these three environment variables are configured in Vercel Project Settings and exercised in production/preview.

---

## 4. Workstream B — CSP Enforcement Readiness

- **Current mode:** `Content-Security-Policy-Report-Only` (NOT yet enforced).
- **Required domains allowlisted:**
  - `script-src`: `'self'`, `https://apis.google.com`, `https://accounts.google.com`
  - `style-src`: `'self'`, `'unsafe-inline'`, `https://fonts.googleapis.com`
  - `font-src`: `'self'`, `https://fonts.gstatic.com`, `data:`
  - `img-src`: `'self'`, `data:`, `https://lh3.googleusercontent.com`, `https://ui-avatars.com`, `https://*.googleusercontent.com` (needed for Google avatar CDN shards)
  - `connect-src`: `'self'`, `https://identitytoolkit.googleapis.com`, `https://securetoken.googleapis.com`, `https://www.googleapis.com`, `https://firebase.googleapis.com`, `https://firebaseinstallations.googleapis.com`
  - `frame-src`: `'self'`, `https://accounts.google.com`, `https://*.firebaseapp.com` (needed for Firebase Auth OAuth iframe)
  - `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `upgrade-insecure-requests`
- **No broad `*` wildcards** in `default-src`, `script-src`, or `connect-src` (verified by automated test).
- **Before switching to enforced `Content-Security-Policy`**, verify on a Vercel Preview deployment:
  1. Login page & Google Fonts load with zero CSP violations.
  2. Google OAuth popup sign-in succeeds with zero CSP violations.
  3. Profile avatars load cleanly (`lh3.googleusercontent.com` / `ui-avatars.com`).
  4. `/api/ai/extract-skills` and `/api/jobs/search` succeed.
  5. DevTools Network shows all expected security headers.

---

## 5. Workstream C — Secret & Environment Hygiene

- **Tracked sensitive files:** Only `.env.example` is tracked (`git ls-files` verified zero `.env`, `.pem`, `.key`, `.crt`, or service-account files).
- **`.gitignore`:** Ignores `.env` and `.env.*` while explicitly allowing `!.env.example`.
- **Frontend `import.meta.env.*` usage:** Only the 6 public Firebase browser config variables (`VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`).
- **Bundle audit (`dist/assets/*`):** 0 matches for `VITE_HF_TOKEN`, `VITE_ADZUNA_APP_ID`, `VITE_ADZUNA_APP_KEY`, `router.huggingface.co`, `api.adzuna.com`, or `hf_*` tokens.
- **Log redaction (`safeLog`):** Verified by automated test to redact `Bearer` JWTs, `apiKey`, `hf_*` tokens, `app_id`, and `app_key`.
- **Credential rotation status:** **NOT yet rotated.** Steps to execute *after* deploying and verifying the new serverless endpoints on Vercel:
  1. Generate a new Hugging Face token and update `HF_TOKEN` in Vercel; revoke the old token.
  2. Regenerate/rotate Adzuna API key and update `ADZUNA_APP_ID` / `ADZUNA_APP_KEY` in Vercel; deactivate old key.
  3. Remove legacy `VITE_HF_TOKEN`, `VITE_ADZUNA_APP_ID`, and `VITE_ADZUNA_APP_KEY` from Vercel Project Settings.
  4. Redeploy and confirm both endpoints return HTTP `200` for an authenticated user.

---

## 6. Verification Results

- **`npm test`**: Exit `0` — **60 / 60 passed, 0 failed, 0 skipped** (`duration_ms: 1710.49`)
- **`npm run build`**: Exit `0` — Passed (`vite v8.4.6`, `3.45s`, `dist/assets/index-c5sjY1SF.js`, `463.93 kB`)
- **`npm run lint`**: Exit `1` — `✖ 14 problems (13 errors, 1 warning)` (0 new; pre-existing baseline in untouched UI files)
- **`npm audit`**: Exit `1` — `4 high severity vulnerabilities` unchanged (unused transitive chain `firebase` → `@firebase/firestore` / `@firebase/firestore-compat` → `@grpc/grpc-js <=1.13.5`; `GHSA-m9gg-hp2v-232j`, `GHSA-f596-whhp-79r4`)

---

## 7. Remaining Manual Deployment Checklist

1. Configure `HF_TOKEN`, `ADZUNA_APP_ID`, `ADZUNA_APP_KEY` in Vercel Project Settings.
2. Configure `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, and `REQUIRE_SHARED_RATE_LIMIT=true` in Vercel Project Settings.
3. Deploy `Security-rework` to Vercel Preview and complete the CSP verification checks in Section 4.
4. Once preview checks pass, switch `Content-Security-Policy-Report-Only` → `Content-Security-Policy` in `vercel.json`.
5. Merge `Security-rework` into `main` only after review and preview verification.
6. After production deploy is verified, rotate old Hugging Face and Adzuna credentials and remove legacy `VITE_*` secrets from Vercel.
