import { setStorageScope, clearStorageScope } from "./storage.js";

/**
 * Pure authentication lifecycle coordinator shared by AuthContext and tests.
 * Keeps React auth state and UID-scoped storage strictly synchronized.
 */

export function applyAuthStateChange(currentUser, { setUser, setLoading }) {
  if (currentUser?.uid) {
    setStorageScope(currentUser.uid);
  } else {
    clearStorageScope();
  }
  setUser(currentUser || null);
  setLoading(false);
}

/**
 * Performs sign-out safely:
 * - Clears storage scope and user state before awaiting remote signOut so
 *   no protected data remains accessible even if the network call fails.
 * - Returns { ok: true } on success, or { ok: false, error } on failure
 *   without leaving user state and storage scope out of sync.
 */
export async function performSafeSignOut(signOutFn, { setUser }) {
  clearStorageScope();
  setUser(null);
  try {
    await signOutFn();
    return { ok: true, error: null };
  } catch (error) {
    clearStorageScope();
    setUser(null);
    return { ok: false, error };
  }
}
