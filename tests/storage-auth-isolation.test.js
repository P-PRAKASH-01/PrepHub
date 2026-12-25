import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";

import {
  clearStorageScope,
  clearUserData,
  deleteData,
  getData,
  getStorageScope,
  saveData,
  setStorageScope,
  validatePersistedData,
} from "../src/utils/storage.js";

function createMockLocalStorage() {
  const store = new Map();
  return {
    get length() {
      return store.size;
    },
    key(index) {
      return Array.from(store.keys())[index] ?? null;
    },
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      store.set(String(key), String(value));
    },
    removeItem(key) {
      store.delete(key);
    },
    clear() {
      store.clear();
    },
    dump() {
      return Object.fromEntries(store.entries());
    },
  };
}

let mockStorage;

beforeEach(() => {
  mockStorage = createMockLocalStorage();
  globalThis.localStorage = mockStorage;
  clearStorageScope();
});

test("unauthenticated user (no UID scope) cannot read, write, or delete protected data", () => {
  assert.equal(getStorageScope(), null);
  assert.equal(saveData("skillTracker", [{ name: "React", learned: true }]), false);
  assert.equal(getData("skillTracker"), null);
  assert.equal(deleteData("skillTracker"), false);
  assert.deepEqual(mockStorage.dump(), {});
});

test("authorized owner can save, read, update, and delete their own data", () => {
  setStorageScope("uid_alice");
  assert.equal(saveData("skillTracker", [{ name: "React", learned: false }]), true);
  assert.deepEqual(getData("skillTracker"), [{ name: "React", learned: false }]);

  assert.equal(saveData("skillTracker", [{ name: "React", learned: true }]), true);
  assert.deepEqual(getData("skillTracker"), [{ name: "React", learned: true }]);

  assert.equal(deleteData("skillTracker"), true);
  assert.equal(getData("skillTracker"), null);
});

test("User A cannot read, overwrite, or delete User B's private records", () => {
  setStorageScope("uid_user_b");
  saveData("skillTracker", [{ name: "System Design", learned: true }]);
  saveData("companyTrackers", {
    comp1: { name: "Acme", role: "SWE", skills: ["Go"] },
  });
  saveData("savedJobs", [{ id: "job-1", title: "Backend Engineer" }]);
  saveData("lastJD", "Private job description for User B");

  // Switch to User A
  setStorageScope("uid_user_a");
  assert.equal(getData("skillTracker"), null);
  assert.equal(getData("companyTrackers"), null);
  assert.equal(getData("savedJobs"), null);
  assert.equal(getData("lastJD"), null);

  // User A writes and deletes same logical keys
  saveData("skillTracker", [{ name: "HTML", learned: true }]);
  deleteData("savedJobs");
  deleteData("companyTrackers");

  // Switch back to User B: all of User B's records must remain intact
  setStorageScope("uid_user_b");
  assert.deepEqual(getData("skillTracker"), [
    { name: "System Design", learned: true },
  ]);
  assert.deepEqual(getData("companyTrackers"), {
    comp1: { name: "Acme", role: "SWE", skills: ["Go"] },
  });
  assert.deepEqual(getData("savedJobs"), [
    {
      id: "job-1",
      title: "Backend Engineer",
      company: "Company",
      location: "Remote",
      description: "",
      url: "",
    },
  ]);
  assert.equal(getData("lastJD"), "Private job description for User B");
});

test("data becomes inaccessible immediately after logout (clearStorageScope)", () => {
  setStorageScope("uid_alice");
  saveData("lastJD", "Confidential JD draft");
  assert.equal(getData("lastJD"), "Confidential JD draft");

  clearStorageScope();
  assert.equal(getStorageScope(), null);
  assert.equal(getData("lastJD"), null);
  assert.equal(saveData("lastJD", "Attempt after logout"), false);
  assert.equal(deleteData("lastJD"), false);
});

test("legacy unscoped global localStorage keys are never leaked to authenticated users", () => {
  // Simulate pre-Phase-2 unscoped data sitting in browser storage
  mockStorage.setItem(
    "skillTracker",
    JSON.stringify([{ name: "PreviousUserSecretSkill", learned: true }])
  );
  mockStorage.setItem(
    "companyTrackers",
    JSON.stringify({ secret: { name: "SecretCorp", role: "CTO", skills: [] } })
  );

  setStorageScope("uid_new_user");
  assert.equal(getData("skillTracker"), null);
  assert.equal(getData("companyTrackers"), null);
});

test("malformed JSON in storage returns null instead of crashing", () => {
  setStorageScope("uid_alice");
  mockStorage.setItem("prephub:uid_alice:companyTrackers", "{invalid-json");
  assert.equal(getData("companyTrackers"), null);
});

test("invalid UID or key segments with path traversal are rejected", () => {
  setStorageScope("../other_user");
  assert.equal(getStorageScope(), null);
  assert.equal(saveData("skillTracker", []), false);

  setStorageScope("uid_alice");
  assert.equal(saveData("../uid_bob:skillTracker", []), false);
  assert.equal(getData("../uid_bob:skillTracker"), null);
  assert.equal(deleteData("../uid_bob:skillTracker"), false);
});

test("clearUserData removes only the targeted user's records", () => {
  setStorageScope("uid_alice");
  saveData("skillTracker", [{ name: "React", learned: true }]);
  saveData("savedJobs", [{ id: "1" }]);

  setStorageScope("uid_bob");
  saveData("skillTracker", [{ name: "Python", learned: true }]);

  const removed = clearUserData("uid_alice");
  assert.equal(removed, 2);

  setStorageScope("uid_alice");
  assert.equal(getData("skillTracker"), null);
  assert.equal(getData("savedJobs"), null);

  setStorageScope("uid_bob");
  assert.deepEqual(getData("skillTracker"), [{ name: "Python", learned: true }]);
});

test("validatePersistedData normalizes valid records and rejects invalid top-level structures", () => {
  // skillTracker
  assert.equal(validatePersistedData("skillTracker", "not-an-array"), null);
  assert.deepEqual(
    validatePersistedData("skillTracker", [
      "React",
      { name: "react", learned: true },
      { name: "Node.js", learned: true },
      null,
      42,
      { name: "   " },
    ]),
    [
      { name: "React", learned: false },
      { name: "Node.js", learned: true },
    ]
  );

  // companyTrackers
  assert.equal(validatePersistedData("companyTrackers", ["bad"]), null);
  assert.deepEqual(
    validatePersistedData("companyTrackers", {
      legacyKey: { skills: ["SQL", 123, "  SQL  ", ""] },
      goodKey: { name: "Acme", role: "SWE", skills: ["Go"], addedDate: "2026-01-01" },
      corruptKey: "not-an-object",
    }),
    {
      legacyKey: { name: "legacyKey", role: "Target Role", skills: ["SQL"] },
      goodKey: {
        name: "Acme",
        role: "SWE",
        skills: ["Go"],
        addedDate: "2026-01-01",
      },
    }
  );

  // savedJobs
  assert.equal(validatePersistedData("savedJobs", {}), null);
  assert.deepEqual(
    validatePersistedData("savedJobs", [
      null,
      {},
      { id: 101, title: "Frontend Intern", url: "javascript:alert(1)" },
      { id: "102", title: "SWE", company: "Corp", url: "https://example.com/job" },
    ]),
    [
      {
        id: "101",
        title: "Frontend Intern",
        company: "Company",
        location: "Remote",
        description: "",
        url: "",
      },
      {
        id: "102",
        title: "SWE",
        company: "Corp",
        location: "Remote",
        description: "",
        url: "https://example.com/job",
      },
    ]
  );

  // extractedSkills
  assert.equal(validatePersistedData("extractedSkills", 12345), null);
  assert.deepEqual(
    validatePersistedData("extractedSkills", {
      Web: ["React", 99, " "],
      Empty: [null],
    }),
    { Web: ["React"] }
  );
  assert.deepEqual(
    validatePersistedData("extractedSkills", ["Python", null, "SQL"]),
    ["Python", "SQL"]
  );

  // lastJD
  assert.equal(validatePersistedData("lastJD", { text: "oops" }), null);
  assert.equal(validatePersistedData("lastJD", "Valid JD text"), "Valid JD text");
});

test("getData returns validated/normalized data without crashing on corrupt stored shapes", () => {
  setStorageScope("uid_alice");
  mockStorage.setItem("prephub:uid_alice:skillTracker", JSON.stringify({ bad: true }));
  mockStorage.setItem("prephub:uid_alice:lastJD", JSON.stringify(999));
  mockStorage.setItem(
    "prephub:uid_alice:companyTrackers",
    JSON.stringify({ "Google-1": { skills: ["DSA", null] } })
  );

  assert.equal(getData("skillTracker"), null);
  assert.equal(getData("lastJD"), null);
  assert.deepEqual(getData("companyTrackers"), {
    "Google-1": { name: "Google-1", role: "Target Role", skills: ["DSA"] },
  });
});

test("skillTracker uses strict boolean validation for learned flag", () => {
  const normalized = validatePersistedData("skillTracker", [
    { name: "TrueBool", learned: true },
    { name: "FalseBool", learned: false },
    { name: "StringTrue", learned: "true" },
    { name: "StringFalse", learned: "false" },
    { name: "NumberOne", learned: 1 },
    { name: "ObjectVal", learned: {} },
    { name: "ArrayVal", learned: [] },
    { name: "NullVal", learned: null },
  ]);

  assert.deepEqual(normalized, [
    { name: "TrueBool", learned: true },
    { name: "FalseBool", learned: false },
    { name: "StringTrue", learned: false },
    { name: "StringFalse", learned: false },
    { name: "NumberOne", learned: false },
    { name: "ObjectVal", learned: false },
    { name: "ArrayVal", learned: false },
    { name: "NullVal", learned: false },
  ]);
});

test("companyTrackers and extractedSkills reject dangerous prototype keys", () => {
  const rawCompanyJson =
    '{"__proto__":{"name":"Evil","skills":["XSS"]},"constructor":{"name":"Bad"},"prototype":{"name":"Bad2"},"Acme":{"name":"Acme","role":"SWE","skills":["JS"]}}';
  const normalizedCompanies = validatePersistedData(
    "companyTrackers",
    JSON.parse(rawCompanyJson)
  );

  assert.deepEqual(Object.keys(normalizedCompanies), ["Acme"]);
  assert.equal(({}).polluted, undefined);
  assert.equal(Object.prototype.hasOwnProperty.call(normalizedCompanies, "__proto__"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(normalizedCompanies, "constructor"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(normalizedCompanies, "prototype"), false);

  const rawExtractedJson =
    '{"__proto__":["Bad"],"constructor":["Bad"],"Web":["React"]}';
  const normalizedExtracted = validatePersistedData(
    "extractedSkills",
    JSON.parse(rawExtractedJson)
  );
  assert.deepEqual(Object.keys(normalizedExtracted), ["Web"]);
  assert.deepEqual(normalizedExtracted.Web, ["React"]);
});

test("savedJobs rejects non-string/non-finite-number id values", () => {
  const normalized = validatePersistedData("savedJobs", [
    { id: { nested: true }, title: "" },
    { id: Infinity, title: "" },
    { id: NaN, title: "" },
    { id: 42, title: "Valid Job" },
    { id: "abc-1", title: "Another Job" },
  ]);

  assert.equal(normalized.length, 2);
  assert.equal(normalized[0].id, "42");
  assert.equal(normalized[1].id, "abc-1");
});
