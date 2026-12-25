import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";

import {
  fetchWithBoundedRetry,
  getClientIp,
  getOrCreateRequestId,
  readUpstreamJsonWithLimit,
} from "../api/_lib/http.js";
import { clearMemoryRateLimits, enforceRateLimit } from "../api/_lib/rateLimit.js";
import { createExtractSkillsHandler } from "../api/ai/extract-skills.js";
import { createJobSearchHandler } from "../api/jobs/search.js";

const FAKE_PROJECT_ID = "prephub-p4-test";
const FAKE_HF_TOKEN = "hf_P4_TEST_SECRET_TOKEN";
const FAKE_ADZUNA_ID = "ADZUNA_P4_ID";
const FAKE_ADZUNA_KEY = "ADZUNA_P4_KEY";

const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", {
  modulusLength: 2048,
});
const TEST_KID = "p4-key-1";
const TEST_CERTS = {
  [TEST_KID]: publicKey.export({ type: "spki", format: "pem" }),
};

function signJwt(claims = {}) {
  const nowSec = Math.floor(Date.now() / 1000);
  const h = Buffer.from(
    JSON.stringify({ alg: "RS256", typ: "JWT", kid: TEST_KID })
  ).toString("base64url");
  const p = Buffer.from(
    JSON.stringify({
      iss: `https://securetoken.google.com/${FAKE_PROJECT_ID}`,
      aud: FAKE_PROJECT_ID,
      sub: "p4-user-uid",
      iat: nowSec - 10,
      auth_time: nowSec - 10,
      exp: nowSec + 3600,
      ...claims,
    })
  ).toString("base64url");
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(`${h}.${p}`);
  signer.end();
  return `${h}.${p}.${signer.sign(privateKey).toString("base64url")}`;
}

function createMockRes() {
  const headers = new Map();
  let body = "";
  return {
    statusCode: 200,
    setHeader(k, v) {
      headers.set(k.toLowerCase(), String(v));
    },
    getHeader(k) {
      return headers.get(k.toLowerCase());
    },
    end(chunk = "") {
      body += chunk;
    },
    getRawBody() {
      return body;
    },
    getJson() {
      return body ? JSON.parse(body) : null;
    },
  };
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
});

test("getOrCreateRequestId validates safe incoming IDs and replaces invalid ones", () => {
  const res1 = createMockRes();
  const validId = getOrCreateRequestId(
    { headers: { "x-request-id": "req_valid-12345" } },
    res1
  );
  assert.equal(validId, "req_valid-12345");
  assert.equal(res1.getHeader("x-request-id"), "req_valid-12345");

  const res2 = createMockRes();
  const generatedId = getOrCreateRequestId(
    { headers: { "x-request-id": "bad\nheader<script>" } },
    res2
  );
  assert.notEqual(generatedId, "bad\nheader<script>");
  assert.match(generatedId, /^[0-9a-f-]{36}$/i);
  assert.equal(res2.getHeader("x-request-id"), generatedId);
});

test("getClientIp prioritizes Vercel edge-proxy headers over spoofable x-forwarded-for", () => {
  assert.equal(
    getClientIp({
      headers: {
        "x-vercel-forwarded-for": "198.51.100.5, 10.0.0.1",
        "x-real-ip": "203.0.113.9",
        "x-forwarded-for": "1.2.3.4",
      },
    }),
    "198.51.100.5"
  );

  assert.equal(
    getClientIp({
      headers: {
        "x-real-ip": "203.0.113.9",
        "x-forwarded-for": "1.2.3.4",
      },
    }),
    "203.0.113.9"
  );

  assert.equal(
    getClientIp({
      headers: { "x-forwarded-for": "1.2.3.4, 5.6.7.8" },
    }),
    "1.2.3.4"
  );
});

test("readUpstreamJsonWithLimit rejects oversized responses via content-length and body size", async () => {
  await assert.rejects(
    readUpstreamJsonWithLimit(
      {
        headers: { get: (k) => (k === "content-length" ? "999999" : null) },
        text: async () => "{}",
      },
      1024
    ),
    (err) => err.name === "ResponseTooLargeError"
  );

  await assert.rejects(
    readUpstreamJsonWithLimit(
      {
        headers: { get: () => null },
        text: async () => JSON.stringify({ data: "X".repeat(2048) }),
      },
      1024
    ),
    (err) => err.name === "ResponseTooLargeError"
  );
});

test("fetchWithBoundedRetry retries idempotent GET once on 503 and does not retry on 429 or timeout", async () => {
  let calls503 = 0;
  const res503 = await fetchWithBoundedRetry(
    "https://example.com/jobs",
    { method: "GET" },
    {
      maxRetries: 1,
      baseDelayMs: 0,
      fetchImpl: async () => {
        calls503++;
        return calls503 === 1
          ? { ok: false, status: 503 }
          : { ok: true, status: 200 };
      },
    }
  );
  assert.equal(calls503, 2);
  assert.equal(res503.status, 200);

  let calls429 = 0;
  const res429 = await fetchWithBoundedRetry(
    "https://example.com/jobs",
    { method: "GET" },
    {
      maxRetries: 1,
      baseDelayMs: 0,
      fetchImpl: async () => {
        calls429++;
        return { ok: false, status: 429 };
      },
    }
  );
  assert.equal(calls429, 1);
  assert.equal(res429.status, 429);

  let callsTimeout = 0;
  await assert.rejects(
    fetchWithBoundedRetry(
      "https://example.com/jobs",
      { method: "GET" },
      {
        maxRetries: 1,
        baseDelayMs: 0,
        fetchImpl: async () => {
          callsTimeout++;
          const err = new Error("Aborted");
          err.name = "TimeoutError";
          throw err;
        },
      }
    ),
    (err) => err.name === "TimeoutError"
  );
  assert.equal(callsTimeout, 1);
});

test("AI endpoint does not retry expensive POST inference on upstream 500 and includes requestId", async () => {
  let hfCalls = 0;
  const handler = createExtractSkillsHandler({
    env: baseEnv(),
    certsOverride: TEST_CERTS,
    fetchImpl: async () => {
      hfCalls++;
      return { ok: false, status: 500, text: async () => "boom" };
    },
  });

  const res = createMockRes();
  await handler(
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${signJwt()}`,
        "content-type": "application/json",
        "x-request-id": "trace_ai_001",
      },
      body: { jdText: "Software Engineer skilled in React and Node.js." },
    },
    res
  );

  assert.equal(hfCalls, 1);
  assert.equal(res.statusCode, 502);
  assert.equal(res.getHeader("x-request-id"), "trace_ai_001");
  assert.equal(res.getJson().error.requestId, "trace_ai_001");
  assert.ok(!res.getRawBody().includes(FAKE_HF_TOKEN));
});

test("Jobs endpoint retries once on transient 503 and returns requestId on unhandled errors", async () => {
  let adzunaCalls = 0;
  const retryHandler = createJobSearchHandler({
    env: baseEnv(),
    certsOverride: TEST_CERTS,
    retryDelayMs: 0,
    fetchImpl: async () => {
      adzunaCalls++;
      if (adzunaCalls === 1) {
        return { ok: false, status: 503 };
      }
      return {
        ok: true,
        status: 200,
        headers: { get: () => null },
        text: async () =>
          JSON.stringify({
            results: [{ id: 1, title: "SDE", company: { display_name: "Acme" } }],
          }),
      };
    },
  });

  const okRes = createMockRes();
  await retryHandler(
    {
      method: "GET",
      url: "/api/jobs/search?role=SDE&location=India",
      headers: { authorization: `Bearer ${signJwt()}` },
    },
    okRes
  );
  assert.equal(adzunaCalls, 2);
  assert.equal(okRes.statusCode, 200);
  assert.ok(okRes.getHeader("x-request-id"));

  // Force an unexpected internal error (non-stringable throws inside getQueryParams / headers)
  const crashHandler = createJobSearchHandler({
    env: baseEnv(),
    certsOverride: TEST_CERTS,
  });
  const badRes = createMockRes();
  const toxicReq = {
    method: "GET",
    url: "/api/jobs/search?role=SDE",
    get headers() {
      throw new Error(`secret crash ${FAKE_ADZUNA_KEY}`);
    },
  };
  await crashHandler(toxicReq, badRes);
  assert.equal(badRes.statusCode, 500);
  assert.equal(badRes.getJson().error.code, "INTERNAL_ERROR");
  assert.ok(badRes.getJson().error.requestId);
  assert.ok(!badRes.getRawBody().includes(FAKE_ADZUNA_KEY));
  assert.ok(!badRes.getRawBody().includes("secret crash"));
});

test("readUpstreamJsonWithLimit rejects oversized chunked streams without Content-Length and cancels immediately", async () => {
  let cancelled = false;
  let reads = 0;

  const streamResponse = {
    headers: { get: () => null },
    body: {
      getReader() {
        return {
          async read() {
            reads++;
            if (reads <= 5) {
              return { done: false, value: new Uint8Array(600).fill(97) };
            }
            return { done: true, value: undefined };
          },
          async cancel() {
            cancelled = true;
          },
          releaseLock() {},
        };
      },
    },
  };

  await assert.rejects(
    readUpstreamJsonWithLimit(streamResponse, 1024),
    (err) =>
      err.name === "ResponseTooLargeError" &&
      err.code === "UPSTREAM_RESPONSE_TOO_LARGE"
  );
  assert.equal(cancelled, true, "Stream must be cancelled when maxBytes exceeded");
  assert.equal(reads, 2, "Must stop reading as soon as chunk pushes total over 1024 bytes");
});

test("both HF and Adzuna endpoints return UPSTREAM_RESPONSE_TOO_LARGE on oversized streams", async () => {
  const oversizedStream = () => ({
    ok: true,
    status: 200,
    headers: { get: () => null },
    body: {
      getReader() {
        let count = 0;
        return {
          async read() {
            count++;
            if (count === 1) {
              return { done: false, value: new Uint8Array(600 * 1024).fill(65) };
            }
            return { done: true, value: undefined };
          },
          async cancel() {},
          releaseLock() {},
        };
      },
    },
  });

  const aiHandler = createExtractSkillsHandler({
    env: baseEnv(),
    certsOverride: TEST_CERTS,
    fetchImpl: async () => oversizedStream(),
  });
  const aiRes = createMockRes();
  await aiHandler(
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${signJwt()}`,
        "content-type": "application/json",
      },
      body: { jdText: "Software Engineer skilled in React and Node.js." },
    },
    aiRes
  );
  assert.equal(aiRes.statusCode, 502);
  assert.equal(aiRes.getJson().error.code, "UPSTREAM_RESPONSE_TOO_LARGE");

  const jobsHandler = createJobSearchHandler({
    env: baseEnv(),
    certsOverride: TEST_CERTS,
    fetchImpl: async () => oversizedStream(),
  });
  const jobsRes = createMockRes();
  await jobsHandler(
    {
      method: "GET",
      url: "/api/jobs/search?role=SWE&location=India",
      headers: { authorization: `Bearer ${signJwt()}` },
    },
    jobsRes
  );
  assert.equal(jobsRes.statusCode, 502);
  assert.equal(jobsRes.getJson().error.code, "UPSTREAM_RESPONSE_TOO_LARGE");
});

test("fetchWithBoundedRetry rejects unsafe methods with retries and invalid retry config", async () => {
  await assert.rejects(
    fetchWithBoundedRetry(
      "https://example.com/ai",
      { method: "POST" },
      { maxRetries: 1, baseDelayMs: 0, fetchImpl: async () => ({ status: 503 }) }
    ),
    /unsafe HTTP method 'POST'/
  );

  await assert.rejects(
    fetchWithBoundedRetry(
      "https://example.com/item",
      { method: "DELETE" },
      { maxRetries: 1, baseDelayMs: 0, fetchImpl: async () => ({ status: 503 }) }
    ),
    /unsafe HTTP method 'DELETE'/
  );

  // maxRetries: 0 on POST is permitted (single attempt)
  let postCalls = 0;
  await fetchWithBoundedRetry(
    "https://example.com/ai",
    { method: "POST" },
    {
      maxRetries: 0,
      baseDelayMs: 0,
      fetchImpl: async () => {
        postCalls++;
        return { status: 503 };
      },
    }
  );
  assert.equal(postCalls, 1);

  await assert.rejects(
    fetchWithBoundedRetry(
      "https://example.com/jobs",
      { method: "GET" },
      { maxRetries: -1, baseDelayMs: 0, fetchImpl: async () => ({ status: 200 }) }
    ),
    RangeError
  );
  await assert.rejects(
    fetchWithBoundedRetry(
      "https://example.com/jobs",
      { method: "GET" },
      { maxRetries: 10, baseDelayMs: 0, fetchImpl: async () => ({ status: 200 }) }
    ),
    RangeError
  );
  await assert.rejects(
    fetchWithBoundedRetry(
      "https://example.com/jobs",
      { method: "GET" },
      { maxRetries: 1, baseDelayMs: 10000, fetchImpl: async () => ({ status: 200 }) }
    ),
    RangeError
  );
});

test("rate limit resets cleanly after window expires", async () => {
  const start = 1_700_000_000_000;
  const r1 = await enforceRateLimit({
    namespace: "reset-test",
    identifier: "u1",
    limit: 1,
    windowMs: 5000,
    nowMs: start,
  });
  const r2 = await enforceRateLimit({
    namespace: "reset-test",
    identifier: "u1",
    limit: 1,
    windowMs: 5000,
    nowMs: start + 1000,
  });
  const r3 = await enforceRateLimit({
    namespace: "reset-test",
    identifier: "u1",
    limit: 1,
    windowMs: 5000,
    nowMs: start + 6000,
  });

  assert.equal(r1.allowed, true);
  assert.equal(r2.allowed, false);
  assert.equal(r3.allowed, true);
});
