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

test("storage enforces UTF-8 byte limit on Unicode-heavy payloads (not UTF-16 code units)", () => {
  setStorageScope("uid_unicode");
  // Each 4-byte emoji is 2 UTF-16 code units in JS .length, but 4 UTF-8 bytes
  // 150,000 emojis = 300,000 JS .length (< 524,288) BUT 600,000 UTF-8 bytes (> 524,288)
  const emojiPayload = "🚀".repeat(150_000);
  assert.ok(emojiPayload.length < 512 * 1024);
  assert.ok(Buffer.byteLength(emojiPayload, "utf8") > 512 * 1024);
  assert.equal(saveData("lastJD", emojiPayload), false);

  mockStorage.setItem("prephub:uid_unicode:lastJD", JSON.stringify(emojiPayload));
  assert.equal(getData("lastJD"), null);
});

test("storage rejects oversized company keys and corrupted records independently", () => {
  const longKey = "K".repeat(150);
  const input = {
    [longKey]: { name: "TooLongKey", role: "SWE", skills: ["JS"] },
    "bad-string": "corrupted",
    "bad-array": ["not-an-object"],
    "bad-null": null,
    ValidCorp: { name: "ValidCorp", role: "SWE", skills: ["React"] },
  };

  const result = validatePersistedData("companyTrackers", input);
  assert.deepEqual(Object.keys(result), ["ValidCorp"]);
  assert.equal(result[longKey], undefined);
  assert.equal(result["bad-string"], undefined);
  assert.equal(result["bad-array"], undefined);
  assert.equal(result["bad-null"], undefined);
});

test("storage bounds company count, nested skill count, and extractedSkills", () => {
  const companies = {};
  for (let i = 0; i < 120; i++) {
    companies[`Company-${i}`] = {
      name: `Corp ${i}`,
      role: "SWE",
      skills: Array.from({ length: 130 }, (_, j) => `S-${j}`),
    };
  }

  const normCompanies = validatePersistedData("companyTrackers", companies);
  assert.equal(Object.keys(normCompanies).length, 100);
  assert.equal(normCompanies["Company-0"].skills.length, 100);

  const extracted = {};
  for (let i = 0; i < 20; i++) {
    extracted[`Category-${i}-${"C".repeat(60)}`] = Array.from(
      { length: 60 },
      (_, j) => `Skill-${j}-${"S".repeat(100)}`
    );
  }
  const normExtracted = validatePersistedData("extractedSkills", extracted);
  const cats = Object.keys(normExtracted);
  assert.equal(cats.length, 15);
  assert.ok(cats[0].length <= 40);
  assert.equal(normExtracted[cats[0]].length, 40);
  assert.ok(normExtracted[cats[0]][0].length <= 80);

  // Account switching with bounded records preserves isolation
  setStorageScope("uid_a");
  saveData("companyTrackers", { Acme: { name: "Acme", role: "SWE", skills: ["Go"] } });
  setStorageScope("uid_b");
  assert.equal(getData("companyTrackers"), null);
  saveData("companyTrackers", { Beta: { name: "Beta", role: "FE", skills: ["React"] } });
  assert.deepEqual(Object.keys(getData("companyTrackers")), ["Beta"]);
  setStorageScope("uid_a");
  assert.deepEqual(Object.keys(getData("companyTrackers")), ["Acme"]);
});

test("normalizeSkillsResponse handles unexpected structures, mixed-case unsafe schemes, empty/incomplete output, and huge collections", () => {
  // Unexpected / empty / incomplete outputs
  assert.equal(normalizeSkillsResponse(""), null);
  assert.equal(normalizeSkillsResponse("   "), null);
  assert.equal(normalizeSkillsResponse('{"Web": "not-an-array"}'), null);
  assert.equal(normalizeSkillsResponse('{"Web": [123, null, {}]}'), null);
  assert.equal(normalizeSkillsResponse('{"Web": ["Rea'), null);

  // Mixed-case unsafe schemes and control-character obfuscation
  const mixedCase = JSON.stringify({
    Web: [
      "JaVaScRiPt:alert(1)",
      "dAtA:text/html,xss",
      "VbScRiPt:msgbox(1)",
      "FiLe:///etc/passwd",
      "Re\u0007act",
    ],
  });
  assert.deepEqual(normalizeSkillsResponse(mixedCase), { Web: ["React"] });

  // Excessively large generated collection capped at 15 categories / 40 skills each
  const huge = {};
  for (let i = 0; i < 25; i++) {
    huge[`Cat${i}`] = Array.from({ length: 60 }, (_, j) => `Skill-${i}-${j}`);
  }
  const normalized = normalizeSkillsResponse(JSON.stringify(huge));
  const keys = Object.keys(normalized);
  assert.equal(keys.length, 15);
  assert.equal(normalized[keys[0]].length, 40);
});
