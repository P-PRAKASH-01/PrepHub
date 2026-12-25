/**
 * UID-scoped localStorage wrapper for PrepHub.
 *
 * All user data is isolated under `prephub:<uid>:<key>` so multiple accounts
 * sharing the same browser never read, overwrite, or delete each other's data.
 * Unauthenticated access (no active UID scope) fails closed: reads return null,
 * writes and deletes are rejected.
 */

const KEY_PREFIX = "prephub";
const SAFE_SEGMENT_PATTERN = /^[A-Za-z0-9_.:-]+$/;

let activeUid = null;

function getStorage() {
  if (typeof globalThis === "undefined") return null;
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
}

function isValidSegment(value) {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= 128 &&
    !value.includes("..") &&
    SAFE_SEGMENT_PATTERN.test(value)
  );
}

function buildScopedKey(uid, key) {
  if (!isValidSegment(uid) || !isValidSegment(key)) {
    return null;
  }
  return `${KEY_PREFIX}:${uid}:${key}`;
}

export function setStorageScope(uid) {
  activeUid = isValidSegment(uid) ? uid : null;
}

export function getStorageScope() {
  return activeUid;
}

export function clearStorageScope() {
  activeUid = null;
}

// Get data from localStorage for the currently authenticated user
export function getData(key) {
  const storage = getStorage();
  if (!storage || !activeUid) return null;

  const scopedKey = buildScopedKey(activeUid, key);
  if (!scopedKey) return null;

  try {
    const raw = storage.getItem(scopedKey);
    if (raw === null) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

// Save data to localStorage for the currently authenticated user
export function saveData(key, value) {
  const storage = getStorage();
  if (!storage || !activeUid) return false;

  const scopedKey = buildScopedKey(activeUid, key);
  if (!scopedKey) return false;

  try {
    storage.setItem(scopedKey, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

// Delete data from localStorage for the currently authenticated user
export function deleteData(key) {
  const storage = getStorage();
  if (!storage || !activeUid) return false;

  const scopedKey = buildScopedKey(activeUid, key);
  if (!scopedKey) return false;

  try {
    storage.removeItem(scopedKey);
    return true;
  } catch {
    return false;
  }
}

// Remove all persisted localStorage records belonging to the specified UID
export function clearUserData(uid = activeUid) {
  const storage = getStorage();
  if (!storage || !isValidSegment(uid)) return 0;

  const prefix = `${KEY_PREFIX}:${uid}:`;
  let removed = 0;

  try {
    const keysToRemove = [];
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (typeof k === "string" && k.startsWith(prefix)) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      storage.removeItem(k);
      removed++;
    }
  } catch {
    return removed;
  }

  return removed;
}
