# PrepHub — Phase 2: Firebase Database Security & Authorization Audit

**Repository:** `P-PRAKASH-01/PrepHub`  
**Branch:** `Security-rework`  
**Date:** 2026-12-26  
**Previous phase:** Phase 1 — Backend API Security (`858cc1c`, `4a6cbb0`)

---

## 1. Firebase Architecture & Data-Access Map

A full repository inspection confirmed that **Firebase Authentication is the only Firebase service used by PrepHub**.

| Firebase Service | Used in Repo? | Evidence |
| :--- | :--- | :--- |
| **Firebase Authentication (`firebase/auth`)** | **Yes** | `src/firebase.js`, `src/context/AuthContext.jsx` |
| **Cloud Firestore (`firebase/firestore`)** | **No** | 0 imports, 0 collections, 0 rules files |
| **Realtime Database (`firebase/database`)** | **No** | 0 imports, 0 paths, 0 rules files |
| **Firebase Storage (`firebase/storage`)** | **No** | 0 imports, 0 bucket operations (`storageBucket` is only standard app config in `src/firebase.js`) |
| **Firebase Admin SDK / Cloud Functions** | **No** | Server endpoints in `api/` verify RS256 ID tokens via `api/_lib/auth.js` |
| **Admin / Role System / Custom Claims** | **No** | No role management, admin UI, or privileged admin endpoints exist |

### Actual Persisted Data-Access Map (`localStorage`)

All application data is persisted client-side in browser `localStorage` via `src/utils/storage.js`:

| Logical Key | Scoped Key Format (After Phase 2) | Purpose | Owner | Operations |
| :--- | :--- | :--- | :--- | :--- |
| `skillTracker` | `prephub:<uid>:skillTracker` | User's tracked skills & mastery flags | Authenticated `uid` | Read, Write (create/update/delete item) |
| `companyTrackers` | `prephub:<uid>:companyTrackers` | Target companies, roles, required skills | Authenticated `uid` | Read, Write |
| `savedJobs` | `prephub:<uid>:savedJobs` | Bookmarked job listings from Adzuna | Authenticated `uid` | Read, Write |
| `extractedSkills` | `prephub:<uid>:extractedSkills` | Latest AI-extracted categorized skills | Authenticated `uid` | Read, Write |
| `lastJD` | `prephub:<uid>:lastJD` | Most recently pasted job description | Authenticated `uid` | Read, Write |

User profile identity (`displayName`, `email`, `photoURL`, `uid`) is read exclusively from Firebase Authentication (`useAuth().user`).

---

## 2. Vulnerabilities Discovered

| ID | Severity | Vulnerability | Impact |
| :--- | :--- | :--- | :--- |
| **P2-1** | **High** | **Unscoped global `localStorage` keys** (`skillTracker`, `companyTrackers`, `savedJobs`, `extractedSkills`, `lastJD`) | On a shared browser, User B logging in after User A immediately sees, modifies, or deletes User A's data. |
| **P2-2** | **Medium** | **No auth-lifecycle storage scope or component reset on account switch / logout** | `AuthContext.logout()` did not clear any active data scope, and React route components could retain prior user state when switching accounts without a full reload. |
| **P2-3** | **Medium** | **Unchecked `JSON.parse` & unvalidated persisted objects** | Malformed JSON or legacy entries missing `name`/`role`/`skills` crashed the entire app (observed in production/local DevTools as `TypeError: Cannot read properties of undefined (reading 'charAt')` at `Dashboard.jsx:182`). |
| **P2-4** | **Low / Info** | **No server-side revocation check on ID tokens** | Carried over from Phase 1: `api/_lib/auth.js` verifies RS256 signature and claims locally without calling Firebase Auth's revocation endpoint; revoked/disabled tokens remain valid until `exp` (~1 hour). |

---

## 3. Corrections Implemented

1. **UID-scoped storage layer (`src/utils/storage.js`)**
   - Scopes every key under `prephub:<uid>:<key>`.
   - Fails closed when unauthenticated (`activeUid === null`): `getData` returns `null`, `saveData` and `deleteData` return `false`.
   - Validates UID and key segments against `^[A-Za-z0-9_.:-]+$` and blocks `..` segments.
   - Wraps all `localStorage` reads/writes/`JSON.parse` calls in `try/catch` so corrupted or unavailable storage returns `null`/`false` instead of crashing.
   - Exposes `clearUserData(uid)` to remove only the specified user's records.
   - Does **not** auto-migrate legacy global keys into the next signed-in user's namespace (preventing accidental cross-user leakage).
2. **Auth lifecycle integration (`src/context/AuthContext.jsx`)**
   - Sets `setStorageScope(currentUser.uid)` synchronously in `onAuthStateChanged` **before** updating `user` state or rendering children.
   - Calls `clearStorageScope()` both when `onAuthStateChanged` emits `null` and immediately at the start of `logout()`.
3. **Account-switch state isolation (`src/components/ProtectedRoute.jsx`)**
   - Renders `<Fragment key={user.uid}>{children}</Fragment>` so switching accounts forces a clean remount of protected pages, preventing stale in-memory React state from leaking between users.
4. **Defensive data normalization (`src/pages/Dashboard.jsx`, `src/pages/CompanyTracker.jsx`)**
   - Guards against missing/non-string `name`, `role`, and non-array `skills` in `companyTrackers`, preventing the `charAt` crash on legacy or malformed entries.

---

## 4. Authorization Decisions

- **No fabricated Firestore / RTDB / Storage rules:** Because none of those services are used in the repository, no fake collections or unused rule files were added.
- **No role system introduced:** PrepHub has no admin or multi-role features. All data is strictly single-owner per authenticated Firebase `uid`.
- **Legacy unscoped keys:** Old global `localStorage` keys are intentionally ignored rather than blindly imported to avoid leaking User A's prior data to User B.

---

## 5. Tests Added & Execution Results

Added [tests/storage-auth-isolation.test.js](file:///c:/Users/Admin/OneDrive/Documents/Student%20Internship%20Portal/Student-preparation-Portal/tests/storage-auth-isolation.test.js) (8 tests) alongside Phase 1's [tests/api-security.test.js](file:///c:/Users/Admin/OneDrive/Documents/Student%20Internship%20Portal/Student-preparation-Portal/tests/api-security.test.js) (18 tests).

**Note on Firebase Emulator:** No Firestore, Realtime Database, or Storage services exist in the codebase, so Firebase Database/Storage Emulator tests are **not applicable**. Isolation tests run directly against the real storage authorization module using Node's built-in test runner (`node --test`).

### Executed Commands & Results
- **`npm test`**: **26 / 26 passed** (`537.77ms`, exit code `0`):
  - Unauthenticated user cannot read, write, or delete protected data.
  - Authorized owner can save, read, update, and delete their own data.
  - User A cannot read, overwrite, or delete User B's `skillTracker`, `companyTrackers`, `savedJobs`, or `lastJD`.
  - Data is inaccessible immediately after logout (`clearStorageScope`).
  - Legacy unscoped global keys are never leaked to newly signed-in users.
  - Malformed JSON in storage returns `null` without crashing.
  - Invalid UID/key segments containing `..` are rejected.
  - `clearUserData(uid)` removes only the targeted user's records.
  - All 18 Phase 1 API security tests continue to pass (regression).
- **`npm run build`**: Passed (`450ms`, exit code `0`, `dist/assets/index-otinTvgO.js` `475.86 kB`).
- **Scoped lint** (`npx eslint api tests src/utils/storage.js src/utils/aiApi.js src/utils/jobApi.js src/context/AuthContext.jsx src/components/ProtectedRoute.jsx`): Passed (`0` errors, `0` warnings, exit code `0`).

---

## 6. Remaining Risks & Limitations

1. **Client-side storage is not a security boundary against the device owner:** Anyone with direct DevTools/physical access to a browser profile can inspect `localStorage`. Real server-side multi-device persistence would require migrating to Cloud Firestore with UID-ownership security rules.
2. **No token revocation checks in `api/_lib/auth.js`:** Revoked or disabled Firebase accounts can continue calling `/api/*` until their ID token expires (~1 hour).
3. **Pre-existing ESLint issues:** Untouched UI files still contain pre-existing lint errors/warnings (13 errors, 1 warning from Phase 1 baseline).
4. **Legacy local data notice:** Existing users who previously saved data under unscoped keys (`skillTracker`, `companyTrackers`, etc.) will start with a clean UID-scoped workspace after this update.

---

## 7. Manual Firebase Console Configuration Recommended

If your Firebase project has unused services enabled by default, lock them down or disable them in the Firebase Console:
- **Cloud Firestore** (if enabled): deploy deny-all rules (`allow read, write: if false;`).
- **Realtime Database** (if enabled): set `{ "rules": { ".read": false, ".write": false } }`.
- **Cloud Storage** (if enabled): deploy deny-all rules (`allow read, write: if false;`).
- **Firebase Auth**: review authorized domains (keep only production and necessary localhost/preview domains) and enable email verification enforcement if desired.
