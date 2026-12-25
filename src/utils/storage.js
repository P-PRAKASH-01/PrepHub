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
const MAX_SERIALIZED_BYTES = 512 * 1024;
const MAX_SKILLS_COUNT = 500;
const MAX_COMPANIES_COUNT = 100;
const MAX_COMPANY_SKILLS_COUNT = 100;
const MAX_SAVED_JOBS_COUNT = 200;
const MAX_EXTRACTED_CATEGORIES = 15;
const MAX_EXTRACTED_SKILLS_PER_CATEGORY = 40;
const MAX_CATEGORY_LEN = 40;
const MAX_EXTRACTED_SKILL_LEN = 80;
const MAX_SHORT_TEXT_LEN = 120;
const MAX_JOB_TITLE_LEN = 200;
const MAX_JOB_DESC_LEN = 4000;
const MAX_LAST_JD_LEN = 20000;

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

function getUtf8ByteLength(str) {
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(str).byteLength;
  }
  return str.length * 3;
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
        if (result.length >= MAX_SKILLS_COUNT) break;
        let name = "";
        let learned = false;
        if (typeof item === "string") {
          name = item.trim().slice(0, MAX_SHORT_TEXT_LEN);
        } else if (isPlainObject(item) && typeof item.name === "string") {
          name = item.name.trim().slice(0, MAX_SHORT_TEXT_LEN);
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
      let count = 0;
      for (const [entryKey, record] of Object.entries(value)) {
        if (count >= MAX_COMPANIES_COUNT) break;
        if (
          !entryKey ||
          entryKey.length > MAX_SHORT_TEXT_LEN ||
          isDangerousKey(entryKey) ||
          !isPlainObject(record)
        ) {
          continue;
        }
        const name =
          typeof record.name === "string" && record.name.trim()
            ? record.name.trim().slice(0, MAX_SHORT_TEXT_LEN)
            : entryKey.slice(0, MAX_SHORT_TEXT_LEN);
        const role =
          typeof record.role === "string" && record.role.trim()
            ? record.role.trim().slice(0, MAX_SHORT_TEXT_LEN)
            : "Target Role";
        const skills = Array.isArray(record.skills)
          ? [
              ...new Set(
                record.skills
                  .filter((s) => typeof s === "string")
                  .map((s) => s.trim().slice(0, MAX_SHORT_TEXT_LEN))
                  .filter(Boolean)
              ),
            ].slice(0, MAX_COMPANY_SKILLS_COUNT)
          : [];
        const normalized = { name, role, skills };
        if (typeof record.addedDate === "string" && record.addedDate.trim()) {
          normalized.addedDate = record.addedDate.slice(0, 64);
        }
        result[entryKey] = normalized;
        count++;
      }
      return result;
    }

    case "savedJobs": {
      if (!Array.isArray(value)) return null;
      const result = [];
      for (const job of value) {
        if (result.length >= MAX_SAVED_JOBS_COUNT) break;
        if (!isPlainObject(job)) continue;
        const id =
          typeof job.id === "string"
            ? job.id.trim().slice(0, MAX_JOB_TITLE_LEN)
            : typeof job.id === "number" && Number.isFinite(job.id)
            ? String(job.id)
            : "";
        const title =
          typeof job.title === "string" && job.title.trim()
            ? job.title.trim().slice(0, MAX_JOB_TITLE_LEN)
            : "";
        if (!id && !title) continue;
        result.push({
          id: id || title,
          title: title || "Untitled Role",
          company:
            typeof job.company === "string" && job.company.trim()
              ? job.company.trim().slice(0, MAX_JOB_TITLE_LEN)
              : "Company",
          location:
            typeof job.location === "string" && job.location.trim()
              ? job.location.trim().slice(0, MAX_JOB_TITLE_LEN)
              : "Remote",
          description:
            typeof job.description === "string"
              ? job.description.slice(0, MAX_JOB_DESC_LEN)
              : "",
          url: isSafeHttpUrl(job.url) ? job.url.trim() : "",
        });
      }
      return result;
    }

    case "extractedSkills": {
      if (Array.isArray(value)) {
        return value
          .filter((s) => typeof s === "string")
          .map((s) => s.trim().slice(0, MAX_EXTRACTED_SKILL_LEN))
          .filter(Boolean)
          .slice(0, MAX_EXTRACTED_SKILLS_PER_CATEGORY);
      }
      if (isPlainObject(value)) {
        const result = {};
        let catCount = 0;
        for (const [category, list] of Object.entries(value)) {
          if (catCount >= MAX_EXTRACTED_CATEGORIES) break;
          const cleanCategory = category.trim().slice(0, MAX_CATEGORY_LEN);
          if (!cleanCategory || isDangerousKey(cleanCategory) || !Array.isArray(list)) {
            continue;
          }
          const cleaned = list
            .filter((s) => typeof s === "string")
            .map((s) => s.trim().slice(0, MAX_EXTRACTED_SKILL_LEN))
            .filter(Boolean)
            .slice(0, MAX_EXTRACTED_SKILLS_PER_CATEGORY);
          if (cleaned.length > 0) {
            result[cleanCategory] = cleaned;
            catCount++;
          }
        }
        return result;
      }
      return null;
    }

    case "lastJD": {
      if (typeof value !== "string") return null;
      return value.slice(0, MAX_LAST_JD_LEN);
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
    if (getUtf8ByteLength(raw) > MAX_SERIALIZED_BYTES) return null;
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
    const serialized = JSON.stringify(value);
    if (getUtf8ByteLength(serialized) > MAX_SERIALIZED_BYTES) return false;
    storage.setItem(scopedKey, serialized);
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
