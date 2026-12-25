# PrepHub — Phase 6: Application-Level Security Audit

**Repository:** `P-PRAKASH-01/PrepHub`  
**Branch:** `Security-rework`  
**Starting commit:** `3fba755a7eb98a83ec791c819e5fe8f301e834df`  
**Date:** 2026-12-26

---

## 1. Scope & Methodology

Application-level security audit across the five workstreams without modifying the established architecture (Firebase Auth only, UID-scoped `localStorage`, Vercel serverless endpoints):
1. Authentication and authorization boundaries.
2. `localStorage` isolation, corruption resilience, and size/count integrity.
3. Input, Unicode, control-character, and XSS resistance.
4. AI output and external API schema/safety validation.
5. Dependency supply-chain risk assessment.

---

## 2. Files Audited & Modified

- **Audited:** `api/_lib/auth.js`, `api/_lib/http.js`, `api/_lib/rateLimit.js`, `api/ai/extract-skills.js`, `api/jobs/search.js`, `src/utils/storage.js`, `src/utils/safeUrl.js`, `src/utils/authLifecycle.js`, `src/context/AuthContext.jsx`, `src/components/ProtectedRoute.jsx`, `src/pages/*`, `package.json`, `package-lock.json`.
- **Modified:**
  - `api/ai/extract-skills.js` — Prototype-key filtering, control-character stripping, and unsafe-scheme rejection in `normalizeSkillsResponse()`.
  - `src/utils/storage.js` — Added `512 KB` per-key serialized byte cap on both read and write, plus bounded item counts and string lengths across `skillTracker`, `companyTrackers`, `savedJobs`, and `lastJD`.
- **Created:**
  - `tests/phase6-application-security.test.js` (5 regression tests)
  - `docs/security/PHASE-6-APPLICATION-SECURITY-AUDIT.md` (this report)

---

## 3. Vulnerabilities Identified & Fixed

| ID | Severity | Finding | Fix Implemented |
| :--- | :--- | :--- | :--- |
| **P6-1** | **Medium** | `normalizeSkillsResponse()` in `api/ai/extract-skills.js` did not reject dangerous prototype category keys (`__proto__`, `constructor`, `prototype`) or unsafe schemes / control characters in AI-generated skill strings. | Added `DANGEROUS_CATEGORY_KEYS` filtering and `sanitizeGeneratedSkill()` (strips ASCII control characters, rejects `javascript:`, `data:`, `vbscript:`, `file:`) for both JSON and bullet-list fallback paths. |
| **P6-2** | **Medium** | `src/utils/storage.js` enforced shape validation but lacked per-key size limits and item/string length bounds, allowing oversized or corrupted records to consume excessive memory/quota. | Added `MAX_SERIALIZED_BYTES = 512 KB` on `getData`/`saveData`, plus caps on counts (`500` skills, `100` companies, `100` skills/company, `200` saved jobs) and text lengths (`120` short fields, `200` job titles, `4,000` descriptions, `20,000` `lastJD`). |

---

## 4. Workstream Audit Summary

- **Workstream 1 (Auth & AuthZ):** Verified `api/_lib/auth.js` derives identity strictly from RS256-verified `payload.sub` and ignores client-supplied UIDs. Already covered by 18 tests in `tests/api-security.test.js`.
- **Workstream 2 (`localStorage` Isolation):** UID-scoped keys (`prephub:<uid>:<key>`), fail-closed unauthenticated access, strict boolean `learned`, dangerous-key rejection, and new size/count bounds. Covered by `tests/storage-auth-isolation.test.js`, `tests/auth-lifecycle.test.js`, and `tests/phase6-application-security.test.js`.
- **Workstream 3 (Input & XSS):** Zero unsafe DOM sinks in `src/`, `public/`, and `index.html`; React escaping verified via `renderToStaticMarkup`; `safeUrl.js` blocks unsafe schemes, embedded credentials, and control characters while supporting valid Unicode HTTPS URLs.
- **Workstream 4 (AI Output & External APIs):** Both upstream readers enforce incremental streaming byte limits (`256 KB` HF, `512 KB` Adzuna) and `UPSTREAM_RESPONSE_TOO_LARGE`. AI skill extraction now strips control chars and blocks dangerous prototype keys and unsafe URL schemes.
- **Workstream 5 (Dependencies):**
  - **Advisories:** `GHSA-m9gg-hp2v-232j`, `GHSA-f596-whhp-79r4` (4 high-severity entries total via parent packages).
  - **Chain:** `firebase` → `@firebase/firestore` / `@firebase/firestore-compat` → `@grpc/grpc-js <=1.13.5`.
  - **Production reachability:** **Unreachable** — PrepHub imports only `firebase/app` and `firebase/auth`.
  - **Exploitability:** **None** in the current client-only Auth architecture.
  - **Patched version & risk:** `firebase@13.5.1` (breaking major version upgrade).
  - **Recommendation:** Keep unforced; evaluate Firebase v13 in a dedicated upgrade branch with live Google OAuth regression testing.

---

## 5. Verification Results

- **`npm test`**: Exit `0` — **65 / 65 passed, 0 failed, 0 skipped** (across 7 test files; exact timing recorded in completion report).
- **`npm run build`**: Exit `0` — Clean Vite production build.
- **`npm run lint`**: Exit `1` — `✖ 14 problems (13 errors, 1 warning)` — 0 new issues; pre-existing baseline in untouched UI files.
- **`npm audit`**: Exit `1` — 4 unreachable high-severity transitive advisories documented above.

---

## 6. Remaining Risks & Manual Verification Checklist

- Live Vercel Preview check pending: Google OAuth, profile avatars, Google Fonts, `/api/*`, response headers, and CSP Report-Only violations.
- Upstash Redis env vars (`UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `REQUIRE_SHARED_RATE_LIMIT=true`) must be configured in Vercel production (production now fails closed with `503` without them).
- Rotate old Hugging Face and Adzuna credentials after verifying the deployed serverless endpoints.
- Client-side `localStorage` is not a security boundary against the browser/device owner.
- Pre-existing ESLint baseline (13 errors, 1 warning) remains in untouched UI components.
