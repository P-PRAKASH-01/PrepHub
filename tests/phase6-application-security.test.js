import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";

import { normalizeSkillsResponse } from "../api/ai/extract-skills.js";
import {
  clearStorageScope,
  getData,
  saveData,
  setStorageScope,
  validatePersistedData,
} from "../src/utils/storage.js";
import { isSafeExternalUrl } from "../src/utils/safeUrl.js";

function createMockLocalStorage() {
  const store = new Map();
  return {
    get length() {
      return store.size;
    },
    key(i) {
      return Array.from(store.keys())[i] ?? null;
    },
    getItem(k) {
      return store.has(k) ? store.get(k) : null;
    },
    setItem(k, v) {
      store.set(String(k), String(v));
    },
    removeItem(k) {
      store.delete(k);
    },
    clear() {
      store.clear();
    },
  };
}

let mockStorage;

beforeEach(() => {
  mockStorage = createMockLocalStorage();
  globalThis.localStorage = mockStorage;
  clearStorageScope();
});

test("normalizeSkillsResponse rejects dangerous prototype category keys and unsafe schemes", () => {
  const maliciousJson =
    '{"__proto__":["Evil"],"constructor":["Evil2"],"prototype":["Evil3"],"Web":["React","javascript:alert(1)","data:text/html,hi","vbscript:x","Type\\u0000Script"]}';
  const result = normalizeSkillsResponse(maliciousJson);

  assert.deepEqual(Object.keys(result), ["Web"]);
  assert.deepEqual(result.Web, ["React", "TypeScript"]);
  assert.equal(Object.prototype.hasOwnProperty.call(result, "__proto__"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(result, "constructor"), false);
  assert.equal(({}).polluted, undefined);
});

test("normalizeSkillsResponse rejects bullet lists containing only unsafe schemes or control chars", () => {
  const result = normalizeSkillsResponse(
    "- javascript:alert(1)\n- data:text/html,<script>\n- \u0000"
  );
  assert.equal(result, null);
});

test("storage rejects oversized values on save and read", () => {
  setStorageScope("uid_alice");
  const huge = "A".repeat(600 * 1024);
  assert.equal(saveData("lastJD", huge), false);

  // Even if written directly outside saveData, getData rejects oversized payloads
  mockStorage.setItem("prephub:uid_alice:lastJD", JSON.stringify(huge));
  assert.equal(getData("lastJD"), null);
});

test("storage enforces item count and text length bounds", () => {
  const manySkills = Array.from({ length: 650 }, (_, i) => ({
    name: `Skill-${i}-${"x".repeat(200)}`,
    learned: true,
  }));
  const normalizedSkills = validatePersistedData("skillTracker", manySkills);
  assert.equal(normalizedSkills.length, 500);
  assert.ok(normalizedSkills[0].name.length <= 120);

  const manyJobs = Array.from({ length: 250 }, (_, i) => ({
    id: `job-${i}`,
    title: "T".repeat(400),
    description: "D".repeat(6000),
    url: "https://example.com/job",
  }));
  const normalizedJobs = validatePersistedData("savedJobs", manyJobs);
  assert.equal(normalizedJobs.length, 200);
  assert.ok(normalizedJobs[0].title.length <= 200);
  assert.ok(normalizedJobs[0].description.length <= 4000);

  const longJD = validatePersistedData("lastJD", "J".repeat(25000));
  assert.equal(longJD.length, 20000);
});

test("safeUrl handles Unicode and control-character edge cases safely", () => {
  assert.equal(isSafeExternalUrl("https://react.dev/learn/日本語"), true);
  assert.equal(isSafeExternalUrl("java\u0000script:alert(1)"), false);
  assert.equal(isSafeExternalUrl("https://example.com/\u0007bad"), false);
  assert.equal(isSafeExternalUrl("https://bücher.example/path"), true);
});
