# PrepHub — Phase 3: Frontend, Browser & Deployment Security Audit

**Repository:** `P-PRAKASH-01/PrepHub`  
**Branch:** `Security-rework`  
**Updated:** 2026-12-26  
**Commits:** `f7ee61b` (Phase 3 implementation) → final audit corrections commit

---

## 1. Initial Audit Findings

- **XSS / DOM Sinks:** Zero unsafe sinks (`dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `document.write`, `eval`, `new Function`, `window.open`) found in `src/`, `public/`, or `index.html`.
- **Resource URLs:** All entries in `src/utils/resources.js` use `https://`.
- **API Headers:** `api/_lib/http.js` already set `Cache-Control: no-store, max-age=0`, `X-Content-Type-Options: nosniff`, and `Referrer-Policy: no-referrer`.
- **Identified Gaps:**
  - **P3-1 (High):** 20 `npm audit` vulnerabilities (4 critical, 10 high, 5 moderate, 1 low).
  - **P3-2 (Medium):** Missing `vercel.json` frontend security headers.
  - **P3-3 (Medium):** `public/sw.js` cached every `fetch` without filtering `/api/*`, non-GET, `Authorization`, or cross-origin requests, and deleted unrelated caches if not prefix-scoped.
  - **P3-4 (Low):** `JobBoard.jsx` and `Resources.jsx` lacked a shared client-side URL validator and explicit `noopener noreferrer`.
  - **P3-5 (Low):** `JobBoard.jsx` and `JDAnalyzer.jsx` did not guard against stale async requests.

---

## 2. Final Corrections Implemented

- **P3-C1 — Service Worker Cache Isolation (`public/sw.js`):**
  - Added `CACHE_PREFIX = "prephub-"` and `getOutdatedPrepHubCaches(cacheKeys)`.
  - `activate` deletes **only** keys starting with `prephub-` that do not match `prephub-shell-v2`, preserving the current shell cache and any unrelated Cache Storage entries.
- **P3-C2 — URL Validator Hardening (`src/utils/safeUrl.js`):**
  - Added explicit rejection of URLs with embedded credentials (`parsed.username || parsed.password`), blocking deceptive URLs such as `https://accounts.google.com@evil.example.com/login` while preserving valid HTTPS Adzuna and resource links.
- **P3-C3 — Strengthened Regression Tests (`tests/frontend-security.test.js`):**
  - Loads `public/sw.js` inside `node:vm` to test **actual** `isCacheableShellRequest()` behavior across GET, POST, `/api/*`, cross-origin, and `Authorization` headers, and executes the real `activate` listener to confirm unrelated caches survive.
  - Extends static unsafe DOM-sink scanning across `src/`, `public/`, and `index.html`.
  - Validates every `<a ...>` tag with `target="_blank"` individually for `rel` containing both `noopener` and `noreferrer`.
  - Verifies malicious `<img onerror><script>` payloads render escaped via React (`react-dom/server` `renderToStaticMarkup`).

---

## 3. Dependency Risk Documentation (P3-C5)

- **Before non-breaking `npm audit fix`:** `20 vulnerabilities (1 low, 5 moderate, 10 high, 4 critical)`
- **After non-breaking `npm audit fix` (current):** `4 high severity vulnerabilities` (`AUDIT_EXIT=1`). **These 4 advisories are NOT resolved.**
- **Exact affected chain:**
  - `firebase` → `@firebase/firestore` / `@firebase/firestore-compat` → `@grpc/grpc-js <=1.13.5`
- **Advisories:**
  - `GHSA-m9gg-hp2v-232j` (`getAuthContext` certificate handling)
  - `GHSA-f596-whhp-79r4` (server error status message disclosure)
- **Reachability Assessment:** PrepHub imports only `firebase/app` and `firebase/auth`. Firestore and `@grpc/grpc-js` are not imported or executed anywhere in `src/` or `api/`.
- **Why not forced:** The only npm-suggested fix is `npm audit fix --force`, which installs `firebase@13.5.1` (a breaking major upgrade). Deferred pending a dedicated Firebase v13 compatibility assessment.

---

## 4. Verification Results

- **`npm test`** (`TEST_EXIT=0`): **42 / 42 passed** (`616.34ms`)
  - `tests/api-security.test.js` (18/18)
  - `tests/storage-auth-isolation.test.js` (13/13)
  - `tests/auth-lifecycle.test.js` (5/5)
  - `tests/frontend-security.test.js` (6/6)
- **`npm run build`** (`BUILD_EXIT=0`): Passed (`vite v8.4.6`, `364ms`, `dist/assets/index-DS5IvVz7.js`, `463.29 kB`).
- **`npm run lint`** (`LINT_EXIT=1`): `✖ 14 problems (13 errors, 1 warning)` — **0 new errors**; all 14 are pre-existing in untouched UI files (`Navbar.jsx`, `CompanyTracker.jsx`, `Dashboard.jsx`, `JDAnalyzer.jsx`, `JobBoard.jsx`, `Profile.jsx`, `Resources.jsx`, `SkillTracker.jsx`).
- **`npm audit`** (`AUDIT_EXIT=1`): `4 high severity vulnerabilities` (documented above).

---

## 5. P3-C4 — CSP Preview Validation Status

**Status: Pending live Vercel Preview browser check.**  
`vercel.json` remains in **`Content-Security-Policy-Report-Only`** mode and has **not** been switched to enforcing mode.

After pushing `Security-rework` to GitHub and opening its Vercel Preview deployment, manually verify:
1. Google OAuth popup sign-in completes with no CSP violations.
2. Profile avatars (`lh3.googleusercontent.com` / `ui-avatars.com`) load cleanly.
3. Google Fonts (`fonts.googleapis.com` / `fonts.gstatic.com`) load cleanly.
4. AI skill extraction (`/api/ai/extract-skills`) succeeds.
5. Job search (`/api/jobs/search`) succeeds.
6. DevTools Console shows zero CSP Report-Only violations.
7. Response Headers include `Content-Security-Policy-Report-Only`, `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, and `Cache-Control: no-store` on `/api/*`.

---

## 6. Remaining Limitations

- CSP is Report-Only pending live Vercel Preview verification.
- `style-src 'unsafe-inline'` is required for inline React style objects.
- `public/sw.js` is hardened but not registered (offline caching inactive).
- 4 unreachable high-severity transitive advisories remain under unused `@firebase/firestore` → `@grpc/grpc-js`.
- 13 pre-existing ESLint errors and 1 warning remain in untouched UI components.
