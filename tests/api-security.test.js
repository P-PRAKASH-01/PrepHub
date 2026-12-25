import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";

import {
  createExtractSkillsHandler,
  MAX_JD_LENGTH,
  normalizeSkillsResponse,
} from "../api/ai/extract-skills.js";
import {
  createJobSearchHandler,
  MAX_PAGE,
  RESULTS_PER_PAGE,
} from "../api/jobs/search.js";
import { clearCertCache, verifyFirebaseIdToken } from "../api/_lib/auth.js";
import {
  clearMemoryRateLimits,
  enforceDualRateLimit,
  enforceRateLimit,
  parsePositiveIntConfig,
} from "../api/_lib/rateLimit.js";

// Synthetic test credentials only (never real keys)
const FAKE_PROJECT_ID = "prephub-test-proj";
const FAKE_HF_TOKEN = "hf_TEST_DUMMY_SECRET_TOKEN_99999";
const FAKE_ADZUNA_ID = "ADZUNA_TEST_ID_88888";
const FAKE_ADZUNA_KEY = "ADZUNA_TEST_KEY_SECRET_77777";

// Generate ephemeral RSA keypair for authentic RS256 Firebase ID token tests
const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", {
  modulusLength: 2048,
});
const TEST_KID = "test-key-1";
const TEST_PUBLIC_PEM = publicKey.export({ type: "spki", format: "pem" });
const TEST_CERTS = { [TEST_KID]: TEST_PUBLIC_PEM };

function signTestJwt(claims, options = {}) {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = {
    alg: options.alg || "RS256",
    typ: "JWT",
    kid: options.kid || TEST_KID,
  };
  const payload = {
    iss: `https://securetoken.google.com/${FAKE_PROJECT_ID}`,
    aud: FAKE_PROJECT_ID,
    sub: "verified-user-uid-123",
    email: "student@example.edu",
    email_verified: true,
    iat: nowSec - 10,
    auth_time: nowSec - 10,
    exp: nowSec + 3600,
    ...claims,
  };

  const hB64 = Buffer.from(JSON.stringify(header)).toString("base64url");
  const pB64 = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signingInput = `${hB64}.${pB64}`;

  const signer = crypto.createSign("RSA-SHA256");
  signer.update(signingInput);
  signer.end();
  const sig = signer.sign(options.privateKey || privateKey).toString("base64url");
  return `${signingInput}.${sig}`;
}

function createMockRes() {
  const headers = new Map();
  let body = "";
  const res = {
    statusCode: 200,
    setHeader(name, value) {
      headers.set(name.toLowerCase(), String(value));
    },
    getHeader(name) {
      return headers.get(name.toLowerCase());
    },
    end(chunk = "") {
      body += chunk;
      return res;
    },
    getRawBody() {
      return body;
    },
    getJson() {
      return body ? JSON.parse(body) : null;
    },
  };
  return res;
}

function assertNoSecretsLeaked(rawBody) {
  assert.ok(!rawBody.includes(FAKE_HF_TOKEN), "HF_TOKEN leaked in response!");
  assert.ok(!rawBody.includes(FAKE_ADZUNA_ID), "ADZUNA_APP_ID leaked in response!");
  assert.ok(!rawBody.includes(FAKE_ADZUNA_KEY), "ADZUNA_APP_KEY leaked in response!");
}

function baseEnv(overrides = {}) {
  return {
    NODE_ENV: "development",
    VERCEL_ENV: "development",
    FIREBASE_PROJECT_ID: FAKE_PROJECT_ID,
    HF_TOKEN: FAKE_HF_TOKEN,
    ADZUNA_APP_ID: FAKE_ADZUNA_ID,
    ADZUNA_APP_KEY: FAKE_ADZUNA_KEY,
    RATE_LIMIT_AI_MAX: "10",
    RATE_LIMIT_JOBS_MAX: "20",
    RATE_LIMIT_WINDOW_MS: "60000",
    ...overrides,
  };
}

beforeEach(() => {
  clearMemoryRateLimits();
  clearCertCache();
});

// ---------------------------------------------------------------------------
// 1. Firebase ID Token Verification & Unauthorized Requests
// ---------------------------------------------------------------------------

test("verifyFirebaseIdToken accepts valid RS256 token and extracts uid", async () => {
  const token = signTestJwt({ sub: "alice-uid-42" });
  const verified = await verifyFirebaseIdToken(token, {
    projectId: FAKE_PROJECT_ID,
    certsOverride: TEST_CERTS,
  });
  assert.equal(verified.uid, "alice-uid-42");
  assert.equal(verified.email, "student@example.edu");
});

test("verifyFirebaseIdToken rejects expired, wrong-aud, wrong-iss, forged, invalid iat/exp, and missing/future auth_time tokens", async () => {
  const nowSec = Math.floor(Date.now() / 1000);
  const { privateKey: wrongKey } = crypto.generateKeyPairSync("rsa", {
    modulusLength: 2048,
  });

  const invalidCases = [
    ["expired", signTestJwt({ exp: nowSec - 60 })],
    ["missing exp", signTestJwt({ exp: undefined })],
    ["non-numeric exp", signTestJwt({ exp: "tomorrow" })],
    ["exp <= iat", signTestJwt({ iat: nowSec - 10, exp: nowSec - 10 })],
    ["missing iat", signTestJwt({ iat: undefined })],
    ["non-numeric iat", signTestJwt({ iat: "now" })],
    ["future iat", signTestJwt({ iat: nowSec + 300, exp: nowSec + 3600 })],
    ["missing auth_time", signTestJwt({ auth_time: undefined })],
    ["non-numeric auth_time", signTestJwt({ auth_time: "earlier" })],
    ["future auth_time", signTestJwt({ auth_time: nowSec + 300 })],
    ["zero auth_time", signTestJwt({ auth_time: 0 })],
    ["wrong audience", signTestJwt({ aud: "other-project" })],
    ["wrong issuer", signTestJwt({ iss: "https://securetoken.google.com/other-project" })],
    ["forged signature", signTestJwt({}, { privateKey: wrongKey })],
  ];

  for (const [label, token] of invalidCases) {
    await assert.rejects(
      verifyFirebaseIdToken(token, {
        projectId: FAKE_PROJECT_ID,
        certsOverride: TEST_CERTS,
        nowSec,
      }),
      (err) => err.statusCode === 401,
      `Expected 401 for ${label}`
    );
  }
});

test("both endpoints reject unauthorized requests (missing/malformed token)", async () => {
  const aiHandler = createExtractSkillsHandler({
    env: baseEnv(),
    certsOverride: TEST_CERTS,
  });
  const jobsHandler = createJobSearchHandler({
    env: baseEnv(),
    certsOverride: TEST_CERTS,
  });

  const aiRes = createMockRes();
  await aiHandler(
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: { jdText: "React and Node.js developer with SQL experience." },
    },
    aiRes
  );
  assert.equal(aiRes.statusCode, 401);
  assertNoSecretsLeaked(aiRes.getRawBody());

  const jobsRes = createMockRes();
  await jobsHandler(
    {
      method: "GET",
      url: "/api/jobs/search?role=Software%20Engineer&location=India",
      headers: { authorization: "Basic invalid" },
    },
    jobsRes
  );
  assert.equal(jobsRes.statusCode, 401);
  assertNoSecretsLeaked(jobsRes.getRawBody());
});

// ---------------------------------------------------------------------------
// 2. Missing Server Credentials
// ---------------------------------------------------------------------------

test("AI endpoint returns 503 when HF_TOKEN is missing", async () => {
  const handler = createExtractSkillsHandler({
    env: baseEnv({ HF_TOKEN: "" }),
    certsOverride: TEST_CERTS,
  });
  const res = createMockRes();
  await handler(
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${signTestJwt()}`,
        "content-type": "application/json",
      },
      body: { jdText: "Looking for a React developer with Node.js skills." },
    },
    res
  );
  assert.equal(res.statusCode, 503);
  assert.equal(res.getJson().error.code, "SERVICE_NOT_CONFIGURED");
  assertNoSecretsLeaked(res.getRawBody());
});

test("Jobs endpoint returns 503 when Adzuna credentials are missing", async () => {
  const handler = createJobSearchHandler({
    env: baseEnv({ ADZUNA_APP_ID: "", ADZUNA_APP_KEY: "" }),
    certsOverride: TEST_CERTS,
  });
  const res = createMockRes();
  await handler(
    {
      method: "GET",
      url: "/api/jobs/search?role=Frontend&location=India",
      headers: { authorization: `Bearer ${signTestJwt()}` },
    },
    res
  );
  assert.equal(res.statusCode, 503);
  assert.equal(res.getJson().error.code, "SERVICE_NOT_CONFIGURED");
  assertNoSecretsLeaked(res.getRawBody());
});

// ---------------------------------------------------------------------------
// 3. Invalid Payloads, Content-Type, Origin, Method, Oversized JD
// ---------------------------------------------------------------------------

test("AI endpoint rejects invalid methods, origins, content-type, and payloads", async () => {
  const handler = createExtractSkillsHandler({
    env: baseEnv(),
    certsOverride: TEST_CERTS,
  });
  const token = signTestJwt();

  // Wrong method
  const mRes = createMockRes();
  await handler({ method: "GET", headers: {} }, mRes);
  assert.equal(mRes.statusCode, 405);

  // Disallowed origin
  const oRes = createMockRes();
  await handler(
    {
      method: "POST",
      headers: {
        origin: "https://evil.example.com",
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: { jdText: "React TypeScript Node.js developer" },
    },
    oRes
  );
  assert.equal(oRes.statusCode, 403);

  // Wrong Content-Type
  const ctRes = createMockRes();
  await handler(
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "text/plain",
      },
      body: "React developer",
    },
    ctRes
  );
  assert.equal(ctRes.statusCode, 415);

  // Missing jdText
  const pRes = createMockRes();
  await handler(
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: { wrongField: "hello" },
    },
    pRes
  );
  assert.equal(pRes.statusCode, 400);

  // Too short jdText
  const shortRes = createMockRes();
  await handler(
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: { jdText: "short" },
    },
    shortRes
  );
  assert.equal(shortRes.statusCode, 400);
});

test("AI endpoint rejects oversized job descriptions with 413", async () => {
  const handler = createExtractSkillsHandler({
    env: baseEnv(),
    certsOverride: TEST_CERTS,
  });
  const res = createMockRes();
  await handler(
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${signTestJwt()}`,
        "content-type": "application/json",
      },
      body: { jdText: "A".repeat(MAX_JD_LENGTH + 1) },
    },
    res
  );
  assert.equal(res.statusCode, 413);
  assertNoSecretsLeaked(res.getRawBody());
});

// ---------------------------------------------------------------------------
// 4. Invalid Pagination & Search Validation
// ---------------------------------------------------------------------------

test("Jobs endpoint rejects invalid pagination and empty search criteria", async () => {
  const handler = createJobSearchHandler({
    env: baseEnv(),
    certsOverride: TEST_CERTS,
  });
  const token = signTestJwt();

  for (const badPage of ["0", "-1", String(MAX_PAGE + 1), "abc", "1.5"]) {
    const res = createMockRes();
    await handler(
      {
        method: "GET",
        url: `/api/jobs/search?role=Engineer&page=${encodeURIComponent(badPage)}`,
        headers: { authorization: `Bearer ${token}` },
      },
      res
    );
    assert.equal(res.statusCode, 400, `Expected 400 for page=${badPage}`);
    assert.equal(res.getJson().error.code, "INVALID_PAGE");
  }

  const emptyRes = createMockRes();
  await handler(
    {
      method: "GET",
      url: "/api/jobs/search?role=%20%20&location=",
      headers: { authorization: `Bearer ${token}` },
    },
    emptyRes
  );
  assert.equal(emptyRes.statusCode, 400);
  assert.equal(emptyRes.getJson().error.code, "MISSING_SEARCH_CRITERIA");
});

// ---------------------------------------------------------------------------
// 5. Rate-Limit Enforcement (memory fallback + Upstash Redis mock)
// ---------------------------------------------------------------------------

test("AI endpoint enforces per-user rate limit and returns 429 with headers", async () => {
  const handler = createExtractSkillsHandler({
    env: baseEnv({ RATE_LIMIT_AI_MAX: "2", RATE_LIMIT_WINDOW_MS: "60000" }),
    certsOverride: TEST_CERTS,
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{ message: { content: '{"Web":["React"]}' } }],
      }),
    }),
  });
  const token = signTestJwt({ sub: "rate-limited-user" });

  for (let i = 0; i < 2; i++) {
    const res = createMockRes();
    await handler(
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
        },
        body: { jdText: "React and JavaScript frontend engineering role." },
      },
      res
    );
    assert.equal(res.statusCode, 200);
    assert.equal(res.getHeader("x-ratelimit-limit"), "2");
  }

  const blockedRes = createMockRes();
  await handler(
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: { jdText: "React and JavaScript frontend engineering role." },
    },
    blockedRes
  );
  assert.equal(blockedRes.statusCode, 429);
  assert.ok(Number(blockedRes.getHeader("retry-after")) >= 1);
  assertNoSecretsLeaked(blockedRes.getRawBody());
});

test("enforceRateLimit uses atomic Upstash Redis EVAL and enforces quota under concurrency", async () => {
  const counters = new Map();
  let capturedCommand = null;

  const mockRedisFetch = async (url, init) => {
    assert.equal(url, "https://mock-redis.upstash.io/pipeline");
    const body = JSON.parse(init.body);
    capturedCommand = body[0];
    const key = capturedCommand[3];
    const windowMs = Number(capturedCommand[4]);
    const next = (counters.get(key) || 0) + 1;
    counters.set(key, next);
    return {
      ok: true,
      json: async () => [{ result: [next, windowMs] }],
    };
  };

  const results = await Promise.all(
    Array.from({ length: 5 }, () =>
      enforceRateLimit({
        namespace: "concurrent",
        identifier: "user-burst",
        limit: 3,
        windowMs: 60000,
        env: {
          UPSTASH_REDIS_REST_URL: "https://mock-redis.upstash.io",
          UPSTASH_REDIS_REST_TOKEN: "mock-upstash-token",
        },
        fetchImpl: mockRedisFetch,
      })
    )
  );

  assert.equal(capturedCommand[0], "EVAL");
  assert.equal(results.filter((r) => r.allowed).length, 3);
  assert.equal(results.filter((r) => !r.allowed).length, 2);
  assert.ok(results.every((r) => r.store === "upstash-redis"));
});

test("enforceRateLimit fails closed when Redis is configured but unavailable or malformed", async () => {
  const unavailable = await enforceRateLimit({
    namespace: "test",
    identifier: "user-1",
    limit: 5,
    windowMs: 60000,
    env: {
      UPSTASH_REDIS_REST_URL: "https://mock-redis.upstash.io",
      UPSTASH_REDIS_REST_TOKEN: "mock-upstash-token",
    },
    fetchImpl: async () => {
      throw new Error("Connection refused");
    },
  });
  assert.equal(unavailable.allowed, false);
  assert.equal(unavailable.unavailable, true);
  assert.equal(unavailable.statusCode, 503);

  const malformed = await enforceRateLimit({
    namespace: "test",
    identifier: "user-1",
    limit: 5,
    windowMs: 60000,
    env: {
      UPSTASH_REDIS_REST_URL: "https://mock-redis.upstash.io",
      UPSTASH_REDIS_REST_TOKEN: "mock-upstash-token",
    },
    fetchImpl: async () => ({
      ok: true,
      json: async () => [{ result: "not-an-array" }],
    }),
  });
  assert.equal(malformed.allowed, false);
  assert.equal(malformed.unavailable, true);
  assert.equal(malformed.statusCode, 503);

  const missingWhenRequired = await enforceRateLimit({
    namespace: "test",
    identifier: "user-1",
    limit: 5,
    windowMs: 60000,
    env: {
      REQUIRE_SHARED_RATE_LIMIT: "true",
    },
  });
  assert.equal(missingWhenRequired.allowed, false);
  assert.equal(missingWhenRequired.unavailable, true);
  assert.equal(missingWhenRequired.statusCode, 503);
});

test("enforceDualRateLimit enforces per-IP limits across different users", async () => {
  const env = baseEnv();
  const r1 = await enforceDualRateLimit({
    namespace: "dual",
    userId: "user-a",
    clientIp: "203.0.113.10",
    userLimit: 10,
    ipLimit: 2,
    windowMs: 60000,
    env,
  });
  const r2 = await enforceDualRateLimit({
    namespace: "dual",
    userId: "user-b",
    clientIp: "203.0.113.10",
    userLimit: 10,
    ipLimit: 2,
    windowMs: 60000,
    env,
  });
  const r3 = await enforceDualRateLimit({
    namespace: "dual",
    userId: "user-c",
    clientIp: "203.0.113.10",
    userLimit: 10,
    ipLimit: 2,
    windowMs: 60000,
    env,
  });

  assert.equal(r1.allowed, true);
  assert.equal(r2.allowed, true);
  assert.equal(r3.allowed, false);
  assert.equal(r3.scope, "ip");
});

test("rate limit rejects invalid quota and window configurations safely", async () => {
  assert.throws(() => parsePositiveIntConfig("0", 10, "TEST"), (e) => e.statusCode === 503);
  assert.throws(() => parsePositiveIntConfig("-5", 10, "TEST"), (e) => e.statusCode === 503);
  assert.throws(() => parsePositiveIntConfig("abc", 10, "TEST"), (e) => e.statusCode === 503);
  assert.throws(() => parsePositiveIntConfig("1.5", 10, "TEST"), (e) => e.statusCode === 503);

  await assert.rejects(
    enforceRateLimit({
      namespace: "bad",
      identifier: "u1",
      limit: 0,
      windowMs: 60000,
    }),
    (e) => e.statusCode === 503 && e.code === "INVALID_RATE_LIMIT_CONFIG"
  );

  await assert.rejects(
    enforceRateLimit({
      namespace: "bad",
      identifier: "u1",
      limit: 5,
      windowMs: 500,
    }),
    (e) => e.statusCode === 503 && e.code === "INVALID_RATE_LIMIT_CONFIG"
  );

  const handler = createExtractSkillsHandler({
    env: baseEnv({ RATE_LIMIT_AI_MAX: "0" }),
    certsOverride: TEST_CERTS,
  });
  const res = createMockRes();
  await handler(
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${signTestJwt()}`,
        "content-type": "application/json",
      },
      body: { jdText: "React and Node.js software engineer position." },
    },
    res
  );
  assert.equal(res.statusCode, 503);
  assert.equal(res.getJson().error.code, "INVALID_RATE_LIMIT_CONFIG");
  assertNoSecretsLeaked(res.getRawBody());
});

// ---------------------------------------------------------------------------
// 6. Upstream Provider Failures & Malformed AI Responses
// ---------------------------------------------------------------------------

test("AI endpoint handles Hugging Face failures safely without leaking secrets", async () => {
  const handler = createExtractSkillsHandler({
    env: baseEnv(),
    certsOverride: TEST_CERTS,
    fetchImpl: async () => ({
      ok: false,
      status: 500,
      json: async () => ({
        error: `Internal failure for token ${FAKE_HF_TOKEN}`,
      }),
    }),
  });

  const res = createMockRes();
  await handler(
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${signTestJwt()}`,
        "content-type": "application/json",
      },
      body: { jdText: "Backend engineer skilled in Node.js and PostgreSQL." },
    },
    res
  );
  assert.equal(res.statusCode, 502);
  assertNoSecretsLeaked(res.getRawBody());
});

test("AI endpoint returns 502 for malformed model output", async () => {
  assert.equal(normalizeSkillsResponse(""), null);
  assert.equal(normalizeSkillsResponse("Sorry, I cannot help with that."), null);
  assert.equal(normalizeSkillsResponse('["not","an","object"]'), null);
  assert.deepEqual(
    normalizeSkillsResponse("- React\n- TypeScript\n- React"),
    { "General Skills": ["React", "TypeScript"] }
  );

  const handler = createExtractSkillsHandler({
    env: baseEnv(),
    certsOverride: TEST_CERTS,
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{ message: { content: "totally invalid prose output" } }],
      }),
    }),
  });

  const res = createMockRes();
  await handler(
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${signTestJwt()}`,
        "content-type": "application/json",
      },
      body: { jdText: "Data analyst role with SQL, Python, and Excel." },
    },
    res
  );
  assert.equal(res.statusCode, 502);
  assert.equal(res.getJson().error.code, "INVALID_MODEL_RESPONSE");
  assertNoSecretsLeaked(res.getRawBody());
});

test("Jobs endpoint handles Adzuna failures and timeouts safely", async () => {
  const errorHandler = createJobSearchHandler({
    env: baseEnv(),
    certsOverride: TEST_CERTS,
    fetchImpl: async () => ({
      ok: false,
      status: 403,
      json: async () => ({
        exception: `Invalid app_key=${FAKE_ADZUNA_KEY}`,
      }),
    }),
  });

  const errRes = createMockRes();
  await errorHandler(
    {
      method: "GET",
      url: "/api/jobs/search?role=Backend&location=India",
      headers: { authorization: `Bearer ${signTestJwt()}` },
    },
    errRes
  );
  assert.equal(errRes.statusCode, 502);
  assertNoSecretsLeaked(errRes.getRawBody());

  const timeoutHandler = createJobSearchHandler({
    env: baseEnv(),
    certsOverride: TEST_CERTS,
    fetchImpl: async () => {
      const err = new Error("Aborted");
      err.name = "TimeoutError";
      throw err;
    },
  });

  const tRes = createMockRes();
  await timeoutHandler(
    {
      method: "GET",
      url: "/api/jobs/search?role=Backend&location=India",
      headers: { authorization: `Bearer ${signTestJwt()}` },
    },
    tRes
  );
  assert.equal(tRes.statusCode, 504);
  assertNoSecretsLeaked(tRes.getRawBody());
});

// ---------------------------------------------------------------------------
// 7. Successful AI Extraction & Job Search + Secret Absence Check
// ---------------------------------------------------------------------------

test("AI endpoint extracts and normalizes categorized skills successfully", async () => {
  let capturedAuth = "";
  const handler = createExtractSkillsHandler({
    env: baseEnv(),
    certsOverride: TEST_CERTS,
    fetchImpl: async (_url, init) => {
      capturedAuth = init.headers.Authorization;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          choices: [
            {
              message: {
                content:
                  'Here are the skills: {"Web": ["React", "react", "TypeScript"], "Backend": ["Node.js", 123], "Empty": []}',
              },
            },
          ],
        }),
      };
    },
  });

  const res = createMockRes();
  await handler(
    {
      method: "POST",
      headers: {
        origin: "https://preparationtool.vercel.app",
        authorization: `Bearer ${signTestJwt()}`,
        "content-type": "application/json",
      },
      body: {
        jdText: "Seeking a Full-Stack Engineer skilled in React, TypeScript, and Node.js.",
        userId: "attacker-spoofed-uid",
      },
    },
    res
  );

  assert.equal(res.statusCode, 200);
  assert.equal(capturedAuth, `Bearer ${FAKE_HF_TOKEN}`);
  assert.deepEqual(res.getJson(), {
    skills: {
      Web: ["React", "TypeScript"],
      Backend: ["Node.js"],
    },
  });
  assertNoSecretsLeaked(res.getRawBody());
});

test("Jobs endpoint searches India with server-enforced result limits and sanitized output", async () => {
  let capturedUrl = "";
  const handler = createJobSearchHandler({
    env: baseEnv(),
    certsOverride: TEST_CERTS,
    fetchImpl: async (url) => {
      capturedUrl = url;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          results: [
            {
              id: 101,
              title: "Frontend Engineer",
              company: { display_name: "Acme Tech" },
              location: { display_name: "Bengaluru, India" },
              description: "Build React applications.",
              redirect_url: "https://www.adzuna.in/jobs/101",
              internal_secret_echo: FAKE_ADZUNA_KEY,
            },
          ],
        }),
      };
    },
  });

  const res = createMockRes();
  await handler(
    {
      method: "GET",
      url: "/api/jobs/search?role=Frontend%20Engineer&location=India&page=2&results_per_page=999",
      headers: {
        origin: "https://preparationtool.vercel.app",
        authorization: `Bearer ${signTestJwt()}`,
      },
    },
    res
  );

  assert.equal(res.statusCode, 200);
  assert.ok(capturedUrl.startsWith("https://api.adzuna.com/v1/api/jobs/in/search/2?"));
  assert.ok(capturedUrl.includes(`results_per_page=${RESULTS_PER_PAGE}`));
  assert.ok(!capturedUrl.includes("results_per_page=999"));

  const payload = res.getJson();
  assert.equal(payload.page, 2);
  assert.equal(payload.results.length, 1);
  assert.deepEqual(payload.results[0], {
    id: "101",
    title: "Frontend Engineer",
    company: { display_name: "Acme Tech" },
    location: { display_name: "Bengaluru, India" },
    description: "Build React applications.",
    redirect_url: "https://www.adzuna.in/jobs/101",
  });
  assertNoSecretsLeaked(res.getRawBody());
});
