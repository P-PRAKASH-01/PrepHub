# PrepHub — Phase 2: Firebase Database Security & Authorization Audit

**Repository:** `P-PRAKASH-01/PrepHub`  
**Branch:** `Security-rework`  
**Date:** 2026-12-26  
**Previous phase:** Phase 1 — Backend API Security (`858cc1c`, `4a6cbb0`)

---

## 1. Firebase Architecture & Distinction from Browser `localStorage`

A full repository inspection confirmed that **Firebase Authentication is the only Firebase service used by PrepHub**.

- **Firebase Authentication (`firebase/auth`)** handles user identity, login/registration (Google OAuth & Email/Password), password reset, and signed RS256 ID tokens verified by Vercel API routes (`api/_lib/auth.js`).
- **Browser `localStorage`** stores all application data (`skillTracker`, `companyTrackers`, `savedJobs`, `extractedSkills`, `lastJD`). **This is client-side, device-specific browser storage — NOT a Firebase cloud database.** There is **no cloud synchronization** across devices or browsers.

| Firebase Service | Used in Repo? | Evidence |
| :--- | :--- | :--- |
| **Firebase Authentication (`firebase/auth`)** | **Yes** | `src/firebase.js`, `src/context/AuthContext.jsx` |
| **Cloud Firestore (`firebase/firestore`)** | **No** | 0 imports, 0 collections, 0 rules files |
| **Realtime Database (`firebase/database`)** | **No** | 0 imports, 0 paths, 0 rules files |
| **Firebase Storage (`firebase/storage`)** | **No** | 0 imports, 0 bucket operations (`storageBucket` is only standard app config in `src/firebase.js`) |
| **Firebase Admin SDK / Cloud Functions** | **No** | Server endpoints verify RS256 ID tokens via `api/_lib/auth.js` |
| **Admin / Role System / Custom Claims** | **No** | No role management, admin UI, or privileged admin endpoints exist |

---

## 2. Accurate Changed-File History (Phase 2)

- **Commit `b6d38ad` (prior crash fix):** `src/pages/Dashboard.jsx`, `src/pages/CompanyTracker.jsx` (initial `charAt` defensive guards).
- **Commit `73fc43a` (initial Phase 2):**
  - Modified: `src/utils/storage.js`, `src/context/AuthContext.jsx`, `src/components/ProtectedRoute.jsx`
  - Created: `tests/storage-auth-isolation.test.js`, `docs/security/PHASE-2-FIREBASE-SECURITY-AUDIT.md`
- **Commit `acbd396` (independent audit corrections):**
  - Modified: `src/utils/storage.js`, `src/context/AuthContext.jsx`, `src/pages/CompanyTracker.jsx`, `src/pages/Profile.jsx`, `src/pages/JDAnalyzer.jsx`, `tests/storage-auth-isolation.test.js`, `docs/security/PHASE-2-FIREBASE-SECURITY-AUDIT.md`
  - Created: `src/utils/authLifecycle.js`, `tests/auth-lifecycle.test.js`
- **Final audit corrections (this commit):**
  - Modified: `src/utils/storage.js`, `src/pages/Profile.jsx`, `src/pages/LoginPage.jsx`, `tests/storage-auth-isolation.test.js`, `docs/security/PHASE-2-FIREBASE-SECURITY-AUDIT.md`

---

## 3. Final Corrected Implementation

1. **Strict persisted-data shape validation (`src/utils/storage.js`)**
   - `skillTracker`: **strict boolean check** (`item.learned === true`) so truthy non-booleans (`"true"`, `"false"`, `1`, `{}`, `[]`) can never silently mark a skill as learned.
   - `companyTrackers` and `extractedSkills`: reject dangerous prototype keys (`__proto__`, `constructor`, `prototype`, `__defineGetter__`, `__defineSetter__`, `__lookupGetter__`, `__lookupSetter__`).
   - `savedJobs`: accepts only non-empty `string` or finite `number` `id` values; strips non-HTTP(S) URLs; drops empty/non-object entries.
   - `lastJD`: accepts only `string` values.
2. **Explicit logout failure handling (`src/pages/Profile.jsx`, `src/pages/LoginPage.jsx`)**
   - `Profile.jsx` inspects `{ ok: false, error }` from `logout()`, prevents double-clicks with `loggingOut`, keeps local protected data inaccessible (`clearStorageScope()` runs immediately in `performSafeSignOut`), displays an explicit alert banner, and passes `logoutError` via router state to `LoginPage.jsx` so a failed sign-out is never presented as a silent success.
3. **UID-scoped storage & auth lifecycle (`src/utils/authLifecycle.js`, `src/context/AuthContext.jsx`, `src/components/ProtectedRoute.jsx`)**
   - All keys scoped under `prephub:<uid>:<key>`.
   - `onAuthStateChanged` updates storage scope before exposing `user`.
   - `ProtectedRoute` keys children by `user.uid` to reset React state on account switch.

---

## 4. Security Boundaries & Legacy Data Policy

- **UID scoping prevents accidental account-data mixing** when two users share a browser profile. It does **not** protect against a browser/device owner with DevTools or OS access.
- **No cloud synchronization:** Data is device- and browser-specific.
- **Legacy global keys are intentionally NOT auto-migrated** to avoid attributing prior unscoped data to the wrong Firebase `uid`.

---

## 5. Automated vs. Manual Testing

### Automated Tests (`node --test tests/*.test.js` — 36 tests)
- `tests/api-security.test.js` (18 tests): Phase 1 API auth, claims, validation, rate limiting, and secret-leak regression.
- `tests/storage-auth-isolation.test.js` (13 tests): UID isolation, malformed JSON, path traversal, strict boolean `learned`, dangerous prototype keys (`__proto__`, `constructor`, `prototype`), `savedJobs` ID validation, and `clearUserData`.
- `tests/auth-lifecycle.test.js` (5 tests): initial unauthenticated state, UID scope ordering on login, logout clearing, User A → User B switch boundary, and `signOut` error consistency using mock Firebase Auth emitters.
- **Firebase Emulator:** Not applicable (no Firestore, RTDB, or Storage in repository).

### Manual Browser Verification (Pending / Recommended by User)
- Automated tests do not execute against a live Google OAuth popup or a mounted `AuthProvider` DOM tree.
- Before merging `Security-rework` to `main`, manually verify in the browser:
  1. Sign in with Google Account A, add a skill and company, and confirm they persist across refresh.
  2. Sign out and verify Account A's data is no longer visible.
  3. Sign in with Google Account B and confirm Account B sees an isolated workspace (none of Account A's records).

---

## 6. Remaining Limitations

- Client-side `localStorage` is not a security boundary against the browser/device owner and has no cloud sync.
- `api/_lib/auth.js` does not check Firebase ID token revocation (revoked/disabled tokens remain valid until `exp`, ~1 hour).
- Pre-existing ESLint issues remain in untouched UI components (13 errors, 1 warning baseline).
- Live Google OAuth sign-in/logout/account-switch requires manual browser verification.
