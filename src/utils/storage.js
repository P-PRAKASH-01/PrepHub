/**
 * UID-scoped localStorage wrapper for PrepHub with per-key shape validation.
 *
 * - All user data is isolated under `prephub:<uid>:<key>` so multiple accounts
 *   sharing the same browser do not accidentally read, overwrite, or delete
 *   each other's data.
 * - Note: Browser localStorage is NOT a security boundary against the browser
 *   or device owner (who can inspect storage via DevTools). It is also
 *   device-specific with no cloud synchronization.
 * - Unauthenticated access (no active UID scope) fails closed: reads return
 *   null, writes and deletes return false.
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

const DANGEROUS_KEYS = new Set([
  "__proto__",
  "constructor",
  "prototype",
  "__defineGetter__",
  "__defineSetter__",
  "__lookupGetter__",
  "__lookupSetter__",
]);

function isDangerousKey(key) {
  return typeof key !== "string" || DANGEROUS_KEYS.has(key);
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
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

function isSafeHttpUrl(url) {
  return typeof url === "string" && /^https?:\/\//i.test(url.trim());
}

/**
 * Validates and safely normalizes persisted application data per key.
 * Preserves valid user data and drops only invalid/corrupt entries.
 * Returns null if the top-level structure is unexpected.
 */
export function validatePersistedData(key, value) {
  if (value === null || value === undefined) return null;

  switch (key) {
    case "skillTracker": {
      if (!Array.isArray(value)) return null;
      const seen = new Set();
      const result = [];
      for (const item of value) {
        let name = "";
        let learned = false;
        if (typeof item === "string") {
          name = item.trim();
        } else if (isPlainObject(item) && typeof item.name === "string") {
          name = item.name.trim();
          // Strict boolean check: only literal true marks a skill as learned
          learned = item.learned === true;
        } else {
          continue;
        }
        if (!name || seen.has(name.toLowerCase())) continue;
        seen.add(name.toLowerCase());
        result.push({ name, learned });
      }
      return result;
    }

    case "companyTrackers": {
      if (!isPlainObject(value)) return null;
      const result = {};
      for (const [entryKey, record] of Object.entries(value)) {
        if (!entryKey || isDangerousKey(entryKey) || !isPlainObject(record)) {
          continue;
        }
        const name =
          typeof record.name === "string" && record.name.trim()
            ? record.name.trim()
            : entryKey;
        const role =
          typeof record.role === "string" && record.role.trim()
            ? record.role.trim()
            : "Target Role";
        const skills = Array.isArray(record.skills)
          ? [
              ...new Set(
                record.skills
                  .filter((s) => typeof s === "string")
                  .map((s) => s.trim())
                  .filter(Boolean)
              ),
            ]
          : [];
        const normalized = { name, role, skills };
        if (typeof record.addedDate === "string" && record.addedDate.trim()) {
          normalized.addedDate = record.addedDate;
        }
        result[entryKey] = normalized;
      }
      return result;
    }

    case "savedJobs": {
      if (!Array.isArray(value)) return null;
      const result = [];
      for (const job of value) {
        if (!isPlainObject(job)) continue;
        const id =
          typeof job.id === "string"
            ? job.id.trim()
            : typeof job.id === "number" && Number.isFinite(job.id)
            ? String(job.id)
            : "";
        const title =
          typeof job.title === "string" && job.title.trim()
            ? job.title.trim()
            : "";
        if (!id && !title) continue;
        result.push({
          id: id || title,
          title: title || "Untitled Role",
          company:
            typeof job.company === "string" && job.company.trim()
              ? job.company.trim()
              : "Company",
          location:
            typeof job.location === "string" && job.location.trim()
              ? job.location.trim()
              : "Remote",
          description:
            typeof job.description === "string" ? job.description : "",
          url: isSafeHttpUrl(job.url) ? job.url.trim() : "",
        });
      }
      return result;
    }

    case "extractedSkills": {
      if (Array.isArray(value)) {
        return value
          .filter((s) => typeof s === "string")
          .map((s) => s.trim())
          .filter(Boolean);
      }
      if (isPlainObject(value)) {
        const result = {};
        for (const [category, list] of Object.entries(value)) {
          const cleanCategory = category.trim();
          if (!cleanCategory || isDangerousKey(cleanCategory) || !Array.isArray(list)) {
            continue;
          }
          const cleaned = list
            .filter((s) => typeof s === "string")
            .map((s) => s.trim())
            .filter(Boolean);
          if (cleaned.length > 0) {
            result[cleanCategory] = cleaned;
          }
        }
        return result;
      }
      return null;
    }

    case "lastJD": {
      return typeof value === "string" ? value : null;
    }

    default:
      return value;
  }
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

// Get validated data from localStorage for the currently authenticated user
export function getData(key) {
  const storage = getStorage();
  if (!storage || !activeUid) return null;

  const scopedKey = buildScopedKey(activeUid, key);
  if (!scopedKey) return null;

  try {
    const raw = storage.getItem(scopedKey);
    if (raw === null) return null;
    const parsed = JSON.parse(raw);
    return validatePersistedData(key, parsed);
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

// Delete data to localStorage for the currently authenticated user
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
