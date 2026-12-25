# PrepHub — Phase 6: Application-Level Security Audit

**Repository:** `P-PRAKASH-01/PrepHub`  
**Branch:** `Security-rework`  
**Base commit:** `32da05c` (final audit corrections applied on top)  
**Date:** 2026-12-26

---

## 1. Scope & Methodology

Application-level security audit across five workstreams without changing the established architecture (Firebase Auth only, UID-scoped `localStorage`, Vercel serverless endpoints):
1. Authentication and authorization boundaries.
2. `localStorage` isolation, corruption resilience, and UTF-8 byte / count integrity.
3. Input, Unicode, control-character, and XSS resistance.
4. AI output and external API schema/safety validation.
5. Dependency supply-chain risk assessment (reconciled against exact locked versions in `package-lock.json`).

---

## 2. Files Audited & Modified

- **Audited:** `api/_lib/auth.js`, `api/_lib/http.js`, `api/_lib/rateLimit.js`, `api/ai/extract-skills.js`, `api/jobs/search.js`, `src/utils/storage.js`, `src/utils/safeUrl.js`, `src/utils/authLifecycle.js`, `src/context/AuthContext.jsx`, `src/components/ProtectedRoute.jsx`, `src/pages/*`, `package.json`, `package-lock.json`.
- **Modified (Phase 6 commit `32da05c`):**
  - `api/ai/extract-skills.js` — Prototype-key filtering, control-character stripping, and unsafe-scheme rejection in `normalizeSkillsResponse()`.
  - `src/utils/storage.js` — Per-key size cap and item/length bounds.
  - `tests/phase6-application-security.test.js` — Initial 5 regression tests.
- **Modified (Phase 6 Final Audit Corrections):**
  - `src/utils/storage.js` — Fixed `MAX_SERIALIZED_BYTES` check to measure true **UTF-8 bytes** via `TextEncoder` instead of UTF-16 `string.length`; added `entryKey.length <= 120` bound on `companyTrackers` and category/skill count & length bounds on `extractedSkills`.
  - `tests/phase6-application-security.test.js` — Added 3 regression tests covering Unicode-heavy UTF-8 byte boundaries, oversized company keys & `extractedSkills` / account switching with bounded records, and unexpected/mixed-case/empty/incomplete/huge AI responses.
  - `docs/security/PHASE-6-APPLICATION-SECURITY-AUDIT.md` — Reconciled exact locked versions and advisory details.

---

## 3. Vulnerabilities Identified & Fixed

| ID | Severity | Finding | Fix Implemented |
| :--- | :--- | :--- | :--- |
| **P6-1** | **Medium** | `normalizeSkillsResponse()` in `api/ai/extract-skills.js` did not reject dangerous prototype category keys (`__proto__`, `constructor`, `prototype`) or unsafe schemes / control characters in AI-generated skill strings. | Added `DANGEROUS_CATEGORY_KEYS` filtering and `sanitizeGeneratedSkill()` (strips ASCII control characters, rejects `javascript:`, `data:`, `vbscript:`, `file:` case-insensitively) for both JSON and bullet-list fallback paths. |
| **P6-2** | **Medium** | `src/utils/storage.js` lacked per-key size limits and item/string length bounds; initial `32da05c` fix compared UTF-16 `.length` against `MAX_SERIALIZED_BYTES`. | Switched to accurate UTF-8 byte counting via `TextEncoder().encode(str).byteLength <= 512 KB`, bounded `companyTrackers` key length (`<= 120`), and bounded `extractedSkills` (`15` categories, `40` skills/category, `40`/`80` chars). |

---

## 4. Dependency Audit Reconciliation (Exact Locked Versions)

Inspected directly from `package-lock.json`:

| Package | Locked Version | Affected / Role |
| :--- | :--- | :--- |
| `firebase` | **`12.11.0`** | Direct dependency (re-exports auth/firestore/etc.; audit flags range `<= 13.4.0`) |
| `@firebase/firestore` | **`4.13.0`** | Transitive unused dependency (audit flags `<= 4.20.0`) |
| `@firebase/firestore-compat` | **`0.4.7`** | Transitive unused dependency (audit flags `<= 0.4.18`) |
| `@grpc/grpc-js` | **`1.9.16`** | Transitive leaf dependency (**vulnerable range `<= 1.13.5`**) |

- **Package Entry Count vs. Advisory Count:**
  - `npm audit` reports **4 affected package entries** (1 vulnerable leaf package `@grpc/grpc-js@1.9.16` + 3 parent packages reporting the same transitive chain: `@firebase/firestore`, `@firebase/firestore-compat`, `firebase`). npm rolls up each parent entry's severity to the highest advisory in its chain (`high`).
  - There are **2 distinct advisories** on `@grpc/grpc-js@1.9.16`:
    - `GHSA-m9gg-hp2v-232j` (**High**): `@grpc/grpc-js` — *In certain configurations, `getAuthContext` can return unauthorized certificates as though they were authorized.*
    - `GHSA-f596-whhp-79r4` (**Low**): `@grpc/grpc-js` — *Server transmits some error messages thrown by method handlers to the client in status messages.*
- **Patched Path Reported by npm:** `npm audit fix --force` installs `firebase@13.5.1` (breaking major version upgrade).
- **Production Reachability & Exploitability Assessment:**
  - PrepHub imports only `firebase/app` and `firebase/auth` (verified in `src/firebase.js` and `src/context/AuthContext.jsx`). Neither `@firebase/firestore` nor `@grpc/grpc-js` is imported in `src/` or `api/`.
  - While the code path is not directly imported by the application, this report **does not claim absolute zero exploitability** without bundle tree-shaking/runtime analysis across every build environment.
  - **Recommended Remediation:** Keep `firebase@12.11.0` unforced in this security branch; evaluate upgrading to `firebase@13.x` in a dedicated compatibility branch with live Google OAuth verification.

---

## 5. Verification Results

- **`npm test`** (`TEST_EXIT=0`, `duration_ms: 572.91`): **69 / 69 passed, 0 failed, 0 skipped** (across 7 test files)
- **`npm run build`** (`BUILD_EXIT=0`): Clean Vite production build (`vite v8.4.6`)
- **`npm run lint`** (`LINT_EXIT=1`): `14 problems (13 errors, 1 warning)` — 0 new issues after replacing `Buffer` with `TextEncoder` in `src/utils/storage.js`; pre-existing baseline in untouched UI files.
- **`npm audit`** (`AUDIT_EXIT=1`): 4 affected package entries reported via the transitive chain documented in Section 4 (2 distinct advisories: 1 High, 1 Low).

---

## 6. Remaining Risks & Manual Verification Checklist

- Live Vercel Preview check pending: Google OAuth, profile avatars, Google Fonts, `/api/*`, response headers, and CSP Report-Only violations.
- Upstash Redis env vars (`UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `REQUIRE_SHARED_RATE_LIMIT=true`) must be configured in Vercel production (production fails closed with `503` without them).
- Rotate old Hugging Face and Adzuna credentials after verifying the deployed serverless endpoints.
- Client-side `localStorage` is device-specific and not a security boundary against the browser/device owner.
- Pre-existing ESLint baseline (13 errors, 1 warning) remains in untouched UI components.
- Two distinct advisories (`GHSA-m9gg-hp2v-232j` **High** and `GHSA-f596-whhp-79r4` **Low**) on `@grpc/grpc-js@1.9.16` cause `npm audit` to report 4 affected package entries through the transitive chain (`firebase@12.11.0` → `@firebase/firestore-compat@0.4.7` → `@firebase/firestore@4.13.0` → `@grpc/grpc-js@1.9.16`). PrepHub has no direct imports of Firestore or `@grpc/grpc-js`, but absolute unreachability is not claimed without full bundle/runtime tracing across all build environments. Evaluation of `firebase@13.5.1` remains deferred to a dedicated compatibility branch.
