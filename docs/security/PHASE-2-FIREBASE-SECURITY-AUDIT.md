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

### Persisted Data-Access Map (`localStorage`)

| Logical Key | Scoped Key Format | Validated Shape | Owner |
| :--- | :--- | :--- | :--- |
| `skillTracker` | `prephub:<uid>:skillTracker` | `Array<{ name: string, learned: boolean }>` | Authenticated `uid` |
| `companyTrackers` | `prephub:<uid>:companyTrackers` | `Record<string, { name, role, skills: string[], addedDate? }>` | Authenticated `uid` |
| `savedJobs` | `prephub:<uid>:savedJobs` | `Array<{ id, title, company, location, description, url }>` | Authenticated `uid` |
| `extractedSkills` | `prephub:<uid>:extractedSkills` | `Record<string, string[]>` or `string[]` | Authenticated `uid` |
| `lastJD` | `prephub:<uid>:lastJD` | `string` | Authenticated `uid` |

---

## 2. Files Actually Changed in Phase 2

- **Initial Phase 2 commit (`73fc43a`):**
  - Modified: `src/utils/storage.js`, `src/context/AuthContext.jsx`, `src/components/ProtectedRoute.jsx`
  - Created: `tests/storage-auth-isolation.test.js`, `docs/security/PHASE-2-FIREBASE-SECURITY-AUDIT.md`
  - *(Note: `src/pages/Dashboard.jsx` and `src/pages/CompanyTracker.jsx` initial `charAt` fixes were already committed separately in `b6d38ad`.)*
- **Independent Audit Corrections:**
  - Modified: `src/utils/storage.js`, `src/context/AuthContext.jsx`, `src/pages/CompanyTracker.jsx`, `src/pages/Profile.jsx`, `src/pages/JDAnalyzer.jsx`, `tests/storage-auth-isolation.test.js`, `docs/security/PHASE-2-FIREBASE-SECURITY-AUDIT.md`
  - Created: `src/utils/authLifecycle.js`, `tests/auth-lifecycle.test.js`

---

## 3. Vulnerabilities Discovered & Corrected

| ID | Severity | Vulnerability | Correction |
| :--- | :--- | :--- | :--- |
| **P2-1** | **High** | Unscoped global `localStorage` keys leaked data between accounts on shared browsers. | Scoped keys under `prephub:<uid>:<key>`; unauthenticated access fails closed (`null`/`false`). |
| **P2-2** | **Medium** | No auth-lifecycle storage scope clearing on logout/sign-out error, and stale React state across account switches. | Extracted `src/utils/authLifecycle.js` (`applyAuthStateChange`, `performSafeSignOut`) wired into `AuthContext.jsx`, clearing scope and user state before awaiting remote `signOut`. `ProtectedRoute.jsx` keys children by `user.uid`. |
| **P2-3** | **Medium** | `getData()` caught JSON parse errors but did not validate parsed data shapes; consumers assumed valid nested objects/strings. | Added `validatePersistedData(key, value)` for all 5 keys (normalizing legacy valid entries, rejecting corrupt top-level shapes, stripping non-HTTP(S) URLs on `savedJobs`). Hardened `CompanyTracker.jsx`, `Profile.jsx`, `JDAnalyzer.jsx`, and `Dashboard.jsx`. |
| **P2-4** | **Low / Info** | No server-side revocation check on ID tokens (`api/_lib/auth.js`). | Documented as remaining limitation (revoked tokens remain valid until `exp`, ~1 hour). |

---

## 4. Security Boundaries & Legacy Data Policy

- **UID scoping prevents accidental account-data mixing** when two users sign into the same browser profile. It does **not** prevent a browser/device owner with DevTools or OS access from inspecting or modifying `localStorage`.
- **No cloud synchronization:** Data saved on one device or browser is not synced to other devices.
- **Legacy global keys are intentionally NOT auto-migrated:** Old unscoped keys (`skillTracker`, `companyTrackers`, `savedJobs`, `extractedSkills`, `lastJD`) cannot be safely attributed to a specific Firebase `uid`, so they are never imported into the next signed-in user's workspace.

---

## 5. Tests & Verification

- **`npm test`** runs 3 test files (33 tests total):
  - `tests/api-security.test.js` (18 tests — Phase 1 API & JWT regression)
  - `tests/storage-auth-isolation.test.js` (10 tests — UID isolation, shape validation, malformed JSON, traversal rejection, `clearUserData`)
  - `tests/auth-lifecycle.test.js` (5 tests — initial unauthenticated state, auth UID assignment ordering, logout scope clearing, User A → User B switch boundary, `signOut` failure consistency)
- **Firebase Emulator:** Not applicable because Firestore, Realtime Database, and Firebase Storage are not used in this repository.
- **Note on React lifecycle tests:** `tests/auth-lifecycle.test.js` exercises the real `applyAuthStateChange` and `performSafeSignOut` logic used by `AuthContext.jsx` with a mock Firebase Auth emitter (not a mounted browser DOM tree).

---

## 6. Manual Firebase Console Recommendations

If unused services are enabled in your Firebase project:
- **Cloud Firestore:** set deny-all (`allow read, write: if false;`) or disable.
- **Realtime Database:** set `{ "rules": { ".read": false, ".write": false } }` or disable.
- **Cloud Storage:** set deny-all (`allow read, write: if false;`) or disable.
- **Firebase Auth:** keep only production, preview, and localhost entries in Authorized Domains.
