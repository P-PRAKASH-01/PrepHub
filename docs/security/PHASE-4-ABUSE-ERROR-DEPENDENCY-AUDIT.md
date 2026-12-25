# PrepHub — Phase 4: Abuse Resistance, Error Handling & Dependency Hardening Audit

**Repository:** `P-PRAKASH-01/PrepHub`  
**Branch:** `Security-rework`  
**Date:** 2026-12-26  
**Previous phase:** Phase 3 — Frontend & Browser Security (`f7ee61b`, `b2bd6bf`)

---

## 1. Initial Findings & Baseline

Following Phases 1–3, both Vercel serverless endpoints already enforced Firebase RS256 ID token verification, dual per-IP/per-user rate limiting, input/body size limits, and safe error responses. Phase 4 targeted remaining resilience, tracing, and edge-network gaps:

- **No request ID tracing** (`X-Request-Id`) across API responses, error payloads, and server logs.
- **Client IP header precedence** checked `x-forwarded-for` before Vercel's edge-set `x-vercel-forwarded-for` / `x-real-ip`.
- **No upstream response byte limits** when parsing JSON from Hugging Face or Adzuna.
- **No bounded retry** for transient idempotent `GET` failures on Adzuna.
- **No top-level unexpected exception boundary** in either API handler.
- **Frontend API consumers** (`JobBoard`, `JDAnalyzer`) tracked request sequence IDs but did not abort superseded in-flight requests via `AbortController`.

---

## 2. Endpoints & Files Inspected

| Endpoint | Method | Inputs | External Dependency |
| :--- | :--- | :--- | :--- |
| `/api/ai/extract-skills` | `POST` | JSON `{ jdText }` (`10–15,000` chars, `<= 32 KB` raw body) | Hugging Face Router (`meta-llama/Llama-3.1-8B-Instruct`) |
| `/api/jobs/search` | `GET` | Query `role`, `location` (`<= 100` chars each), `page` (`1..10`), server-enforced `results_per_page=10` | Adzuna India API (`api.adzuna.com/v1/api/jobs/in/search/{page}`) |

Files inspected and modified: `api/_lib/http.js`, `api/ai/extract-skills.js`, `api/jobs/search.js`, `src/utils/aiApi.js`, `src/utils/jobApi.js`, `src/pages/JobBoard.jsx`, `src/pages/JDAnalyzer.jsx`.

---

## 3. Changes Implemented

1. **Request ID Tracing (`api/_lib/http.js`, both endpoints):**
   - Added `getOrCreateRequestId(req, res)` validating safe incoming `X-Request-Id` (`^[A-Za-z0-9_-]{8,64}$`) or generating a UUIDv4.
   - Exposed `X-Request-Id` header on responses (and in CORS `Access-Control-Allow-Headers` / `Access-Control-Expose-Headers`), included `error.requestId` in error bodies, and passed `requestId` to `safeLog()`.
2. **Vercel Client IP Precedence (`api/_lib/http.js`):**
   - Updated `getClientIp(req)` to check `x-vercel-forwarded-for` → `x-real-ip` → `x-forwarded-for` (first hop, bounded length `<= 64`).
3. **Upstream Response Size Limits (`api/_lib/http.js`, both endpoints):**
   - Updated `readUpstreamJsonWithLimit(response, maxBytes)` (`256 KB` for Hugging Face, `512 KB` for Adzuna) to read Web `ReadableStream` chunks incrementally and call `reader.cancel()` immediately when decoded bytes exceed `maxBytes` (no full-body buffering).
   - Both endpoints return HTTP `502` with explicit error code `UPSTREAM_RESPONSE_TOO_LARGE`.
4. **Enforceable Safe-Method Retry Policy (`api/_lib/http.js`, `api/jobs/search.js`, `api/ai/extract-skills.js`):**
   - `fetchWithBoundedRetry()` validates `maxRetries` (`0..3`) and `baseDelayMs` (`0..5000`), and **throws** if `maxRetries > 0` is used on non-idempotent methods (`POST`, `PUT`, `PATCH`, `DELETE`) without explicit `allowUnsafeMethod: true`.
   - **Adzuna (`GET`):** max **1 retry** on transient `502`/`503`/`504` or non-timeout network errors; never retries `4xx`, `429`, or timeouts.
   - **Hugging Face (`POST`):** **0 automatic retries** to prevent cost amplification and duplicate inference.
5. **Top-level Safe Exception Boundary (both endpoints):**
   - Wrapped entire handlers (including `getOrCreateRequestId`) in `try/catch` returning standardized `500 INTERNAL_ERROR` with `requestId`, redacted logging, and zero stack traces or secret leakage.
6. **Frontend Resilience (`src/utils/aiApi.js`, `src/utils/jobApi.js`, `src/pages/JobBoard.jsx`, `src/pages/JDAnalyzer.jsx`):**
   - Distinguishes three distinct protections:
     - **Duplicate-submission prevention:** `JDAnalyzer.jsx` blocks parallel button clicks while `loading` is `true` (`if (!jdText.trim() || loading) return`).
     - **Request cancellation:** `JDAnalyzer.jsx` aborts any in-flight request on component unmount via `useEffect` cleanup; `JobBoard.jsx` aborts superseded searches when users trigger a new query or popular role pill.
     - **Stale-response protection:** Both pages check monotonically increasing request ID refs before applying responses or errors.
   - Existing user data is preserved when a new request fails.

---

## 4. Rate-Limit Configuration & Production Guarantees

| Endpoint | Default Per-User Limit | Default Per-IP Limit | Window |
| :--- | :--- | :--- | :--- |
| `/api/ai/extract-skills` | `10` req (`RATE_LIMIT_AI_MAX`) | `20` req (`RATE_LIMIT_AI_IP_MAX`) | `60s` (`RATE_LIMIT_WINDOW_MS`) |
| `/api/jobs/search` | `20` req (`RATE_LIMIT_JOBS_MAX`) | `40` req (`RATE_LIMIT_JOBS_IP_MAX`) | `60s` (`RATE_LIMIT_WINDOW_MS`) |

- **Local development fallback (in-memory `Map`):** Single-instance only; **NOT globally reliable** across concurrent Vercel serverless isolates.
- **Production shared rate limiting (Upstash Redis):** Set these Vercel environment variables:
  - `UPSTASH_REDIS_REST_URL`
  - `UPSTASH_REDIS_REST_TOKEN`
  - `REQUIRE_SHARED_RATE_LIMIT=true` (ensures missing/unavailable Redis **fails closed** with HTTP `503 RATE_LIMIT_UNAVAILABLE` rather than degrading to per-instance memory).

---

## 5. External API Failure Behavior

- **Missing server credentials:** `503 SERVICE_NOT_CONFIGURED` (no env details leaked).
- **Upstream `429`:** `429 UPSTREAM_RATE_LIMITED` (not retried).
- **Upstream timeout:** `504 UPSTREAM_TIMEOUT` (`15s` HF, `10s` Adzuna).
- **Upstream `5xx` / malformed JSON / oversized body:** `502 UPSTREAM_ERROR` or `502 INVALID_MODEL_RESPONSE` / `502 INVALID_PROVIDER_RESPONSE`.
- **Unexpected internal exception:** `500 INTERNAL_ERROR` with `requestId`.

---

## 6. Dependency Audit Comparison

- **Before Phase 3 `npm audit fix`:** `20 vulnerabilities (1 low, 5 moderate, 10 high, 4 critical)`
- **Phase 4 Baseline & Current (`npm audit`):** `4 high severity vulnerabilities` — **unchanged, intentionally not forced**:
  - `firebase` → `@firebase/firestore` / `@firebase/firestore-compat` → `@grpc/grpc-js <=1.13.5`
  - Advisories: `GHSA-m9gg-hp2v-232j`, `GHSA-f596-whhp-79r4`
  - Mitigation: PrepHub imports only `firebase/app` and `firebase/auth`; Firestore/gRPC are unused and unreachable. Upgrading to `firebase@13.5.1` is a breaking major change requiring separate compatibility testing.

---

## 7. Test Commands & Actual Results

- **`npm test`** (`TEST_EXIT=0`, `duration_ms: 1082.54`): **52 / 52 passed, 0 failed, 0 skipped**
  - `tests/api-security.test.js`: 18/18 passed
  - `tests/storage-auth-isolation.test.js`: 13/13 passed
  - `tests/auth-lifecycle.test.js`: 5/5 passed
  - `tests/frontend-security.test.js`: 6/6 passed
  - `tests/phase4-resilience.test.js`: 10/10 passed
  - *Component test coverage note:* `package.json` uses Node's built-in `node:test` with no DOM/component test library (`jsdom` / `@testing-library/react`). Therefore, `JDAnalyzer.jsx`'s `useEffect` `AbortController` unmount cleanup is **implemented and build-verified, but not independently component-tested**.
- **`npm run build`** (`BUILD_EXIT=0`): Passed (`vite v8.4.6`, `531ms`, `dist/assets/index-c5sjY1SF.js`, `463.93 kB`).
- **`npm run lint`** (`LINT_EXIT=1`): `✖ 14 problems (13 errors, 1 warning)` — 0 new issues; identical pre-existing baseline in untouched UI files (`Navbar.jsx`, `CompanyTracker.jsx`, `Dashboard.jsx`, `JDAnalyzer.jsx`, `JobBoard.jsx`, `Profile.jsx`, `Resources.jsx`, `SkillTracker.jsx`).
- **`npm audit`** (`AUDIT_EXIT=1`): **4 high severity vulnerabilities** remain (unused transitive chain `firebase` → `@firebase/firestore` / `@firebase/firestore-compat` → `@grpc/grpc-js <=1.13.5`; `GHSA-m9gg-hp2v-232j`, `GHSA-f596-whhp-79r4`).

---

## 8. Remaining Risks & Recommended Next Steps

1. **Production shared rate limiting is NOT yet active:** Configure `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, and `REQUIRE_SHARED_RATE_LIMIT=true` in Vercel production and verify `503` fail-closed / `429` behavior before claiming globally enforced rate limiting.
2. **Validate CSP in Vercel Preview**, then switch `Content-Security-Policy-Report-Only` → `Content-Security-Policy`.
3. **Rotate previously exposed HF/Adzuna credentials** once the new serverless endpoints are verified in production.
4. **Plan Firebase v13 upgrade assessment** separately to clear the 4 unused transitive `@grpc/grpc-js` advisories.
5. **Consider clean-up of the 13 pre-existing ESLint issues** in untouched UI components in a dedicated maintenance PR.
6. **Optional future test improvement:** Add component-level DOM tests (e.g. `jsdom` + `@testing-library/react`) if verifying React unmount/abort behavior automatically is desired.
