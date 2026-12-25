# PrepHub — Phase 3: Frontend, Browser & Deployment Security Audit

**Repository:** `P-PRAKASH-01/PrepHub`  
**Branch:** `Security-rework`  
**Starting commit:** `c432f2237aa460d484972229f37ec4f00d288071`  
**Date:** 2026-12-26

---

## 1. Initial Audit Findings

- **XSS / DOM Sinks:** Zero unsafe sinks (`dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `document.write`, `eval`, `new Function`) found in `src/`, `public/`, or `index.html`.
- **Resource URLs:** All entries in `src/utils/resources.js` use `https://`.
- **API Headers:** `api/_lib/http.js` already set `Cache-Control: no-store, max-age=0`, `X-Content-Type-Options: nosniff`, and `Referrer-Policy: no-referrer`.
- **Identified Gaps:**
  - **P3-1 (High):** 20 `npm audit` vulnerabilities (4 critical, 10 high, 5 moderate, 1 low) including `vite`, `cross-spawn`, `websocket-driver`, and `react-router-dom`.
  - **P3-2 (Medium):** Missing `vercel.json` frontend security headers (CSP, HSTS, X-Frame-Options, Referrer-Policy, Permissions-Policy).
  - **P3-3 (Medium):** `public/sw.js` cached every `fetch` without filtering `/api/*`, non-GET, `Authorization`, or cross-origin requests (currently dormant because `sw.js` is not registered).
  - **P3-4 (Low):** `JobBoard.jsx` and `Resources.jsx` lacked a shared client-side URL validator and used `rel="noreferrer"` without explicit `noopener`.
  - **P3-5 (Low):** `JobBoard.jsx` and `JDAnalyzer.jsx` did not guard against stale async requests overwriting newer results.

---

## 2. Files Created & Modified

- **Created:**
  - `vercel.json` — Security headers (`Content-Security-Policy-Report-Only`, `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`) plus `/api/(.*)` `Cache-Control: no-store`.
  - `src/utils/safeUrl.js` — Client-side external URL validator (`isSafeExternalUrl`, `getSafeExternalUrl`).
  - `tests/frontend-security.test.js` — 5 regression tests for URL safety, XSS payloads, `vercel.json` headers, `sw.js` cache exclusions, and static DOM-sink scanning.
  - `docs/security/PHASE-3-FRONTEND-BROWSER-SECURITY-AUDIT.md` — This audit report.
- **Modified:**
  - `public/sw.js` — Restricted caching strictly to same-origin `GET` shell assets (`/`, `/index.html`, `/manifest.json`); excluded `/api/*`, `Authorization` headers, non-GET, and cross-origin traffic; added `activate` old-cache cleanup. Kept unregistered as requested.
  - `src/pages/JobBoard.jsx` — Added `getSafeExternalUrl()`, `rel="noopener noreferrer"`, and `searchRequestIdRef` stale-request guard.
  - `src/pages/Resources.jsx` — Filtered links through `getSafeExternalUrl()` and set `rel="noopener noreferrer"`.
  - `src/pages/JDAnalyzer.jsx` — Added `analyzeRequestIdRef` stale-request guard.
  - `package.json` / `package-lock.json` — Updated via non-breaking `npm audit fix` (no `--force`).

---

## 3. Dependency Remediation (`npm audit`)

- **Before:** `20 vulnerabilities (1 low, 5 moderate, 10 high, 4 critical)`
- **After non-breaking `npm audit fix`:** `4 high severity vulnerabilities` — all resolved to a single transitive chain:
  - `firebase` → `@firebase/firestore` / `@firebase/firestore-compat` → `@grpc/grpc-js <=1.13.5`
- **Reachability Assessment:** PrepHub **does not import or use Firestore or gRPC** anywhere in `src/` or `api/`. The only suggested fix is `npm audit fix --force`, which installs `firebase@13.5.1` (a breaking major-version upgrade). Left unforced per Phase 3 constraints; tracked for evaluation when upgrading Firebase.

---

## 4. Automated Test & Verification Evidence

- **`npm test`:** All 4 test files executed (41 tests total: 18 API + 13 storage + 5 auth lifecycle + 5 frontend security). Exact run recorded in completion report.
- **`npm run build`:** Clean Vite production build; `Select-String` audit on `dist/assets/*` confirmed **0** matches for `VITE_HF_TOKEN`, `VITE_ADZUNA_APP_ID`, `VITE_ADZUNA_APP_KEY`, `router.huggingface.co`, `api.adzuna.com`, or `hf_*` tokens.
- **`npm run lint`:** Checked separately from pre-existing UI baseline (13 errors, 1 warning in untouched UI files).

---

## 5. Manual Browser Verification Checklist (Before Enforcing CSP)

Because CSP starts in **`Content-Security-Policy-Report-Only`** mode, after deploying `Security-rework` to a Vercel Preview URL:
1. Open DevTools → Console and Network tab.
2. Verify **no CSP report-only violations** fire during:
   - Login page load (Google Fonts, logo/icons).
   - Google OAuth popup sign-in (`accounts.google.com`, `*.firebaseapp.com`, `identitytoolkit.googleapis.com`, `securetoken.googleapis.com`).
   - Profile avatar loading (`lh3.googleusercontent.com` and `ui-avatars.com`).
   - `/api/ai/extract-skills` and `/api/jobs/search` requests.
3. Once verified violation-free in preview, rename `Content-Security-Policy-Report-Only` to `Content-Security-Policy` in `vercel.json`.
4. Confirm security headers in browser DevTools (Response Headers) match `vercel.json`.

---

## 6. Remaining Limitations

- **CSP is currently Report-Only** until validated against a live Vercel preview deployment with real Google OAuth flows.
- **`style-src 'unsafe-inline'`** is required because PrepHub uses inline React style objects throughout components.
- **`public/sw.js` is hardened but not registered**, so offline PWA caching is not yet active.
- **4 unreachable high-severity transitive advisories** remain under unused `@firebase/firestore` → `@grpc/grpc-js` (requires breaking `firebase@13.x` upgrade).
- **Pre-existing ESLint issues** (13 errors, 1 warning) remain in untouched UI components.
