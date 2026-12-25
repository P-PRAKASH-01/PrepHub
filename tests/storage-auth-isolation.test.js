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
    { id: "job-1", title: "Backend Engineer" },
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
