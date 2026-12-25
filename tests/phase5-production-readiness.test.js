import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { createExtractSkillsHandler } from "../api/ai/extract-skills.js";
import { createJobSearchHandler } from "../api/jobs/search.js";
import { clearMemoryRateLimits } from "../api/_lib/rateLimit.js";
import { safeLog } from "../api/_lib/http.js";

const ROOT = path.resolve(import.meta.dirname, "..");

const FAKE_PROJECT_ID = "prephub-p5-test";
const FAKE_HF_TOKEN = "hf_P5_DUMMY_TOKEN_NEVER_REAL";
const FAKE_ADZUNA_ID = "ADZUNA_P5_DUMMY_ID";
const FAKE_ADZUNA_KEY = "ADZUNA_P5_DUMMY_KEY";
const FAKE_UPSTASH_URL = "https://mock-p5-redis.upstash.io";
const FAKE_UPSTASH_TOKEN = "UPSTASH_P5_DUMMY_TOKEN";

const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", {
  modulusLength: 2048,
});
const TEST_KID = "p5-key-1";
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
      sub: "p5-user-uid",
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
    NODE_ENV: "production",
    VERCEL_ENV: "production",
    FIREBASE_PROJECT_ID: FAKE_PROJECT_ID,
    HF_TOKEN: FAKE_HF_TOKEN,
    ADZUNA_APP_ID: FAKE_ADZUNA_ID,
    ADZUNA_APP_KEY: FAKE_ADZUNA_KEY,
    RATE_LIMIT_AI_MAX: "2",
    RATE_LIMIT_AI_IP_MAX: "5",
    RATE_LIMIT_JOBS_MAX: "2",
    RATE_LIMIT_JOBS_IP_MAX: "5",
    RATE_LIMIT_WINDOW_MS: "60000",
    ...overrides,
  };
}

beforeEach(() => {
  clearMemoryRateLimits();
});

test("both endpoints fail closed with 503 RATE_LIMIT_UNAVAILABLE when REQUIRE_SHARED_RATE_LIMIT=true and Redis is missing", async () => {
  const env = baseEnv({ REQUIRE_SHARED_RATE_LIMIT: "true" });

  const aiHandler = createExtractSkillsHandler({ env, certsOverride: TEST_CERTS });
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
  assert.equal(aiRes.statusCode, 503);
  assert.equal(aiRes.getJson().error.code, "RATE_LIMIT_UNAVAILABLE");
  assert.ok(Number(aiRes.getHeader("retry-after")) >= 1);

  const jobsHandler = createJobSearchHandler({ env, certsOverride: TEST_CERTS });
  const jobsRes = createMockRes();
  await jobsHandler(
    {
      method: "GET",
      url: "/api/jobs/search?role=SWE&location=India",
      headers: { authorization: `Bearer ${signJwt()}` },
    },
    jobsRes
  );
  assert.equal(jobsRes.statusCode, 503);
  assert.equal(jobsRes.getJson().error.code, "RATE_LIMIT_UNAVAILABLE");
  assert.ok(Number(jobsRes.getHeader("retry-after")) >= 1);
});

test("both endpoints fail closed with 503 when shared Redis is configured but unreachable", async () => {
  const env = baseEnv({
    REQUIRE_SHARED_RATE_LIMIT: "true",
    UPSTASH_REDIS_REST_URL: FAKE_UPSTASH_URL,
    UPSTASH_REDIS_REST_TOKEN: FAKE_UPSTASH_TOKEN,
  });

  const failingFetch = async (url) => {
    if (url.startsWith(FAKE_UPSTASH_URL)) {
      throw new Error("ECONNREFUSED");
    }
    throw new Error("Unexpected upstream call — must fail closed before calling provider!");
  };

  const aiRes = createMockRes();
  await createExtractSkillsHandler({
    env,
    certsOverride: TEST_CERTS,
    fetchImpl: failingFetch,
  })(
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${signJwt()}`,
        "content-type": "application/json",
      },
      body: { jdText: "Backend engineer skilled in Go and PostgreSQL." },
    },
    aiRes
  );
  assert.equal(aiRes.statusCode, 503);
  assert.equal(aiRes.getJson().error.code, "RATE_LIMIT_UNAVAILABLE");
  assert.ok(!aiRes.getRawBody().includes(FAKE_UPSTASH_TOKEN));

  const jobsRes = createMockRes();
  await createJobSearchHandler({
    env,
    certsOverride: TEST_CERTS,
    fetchImpl: failingFetch,
  })(
    {
      method: "GET",
      url: "/api/jobs/search?role=SWE&location=India",
      headers: { authorization: `Bearer ${signJwt()}` },
    },
    jobsRes
  );
  assert.equal(jobsRes.statusCode, 503);
  assert.equal(jobsRes.getJson().error.code, "RATE_LIMIT_UNAVAILABLE");
  assert.ok(!jobsRes.getRawBody().includes(FAKE_UPSTASH_TOKEN));
});

test("shared Redis allows normal requests and enforces 429 on quota exhaustion", async () => {
  const counters = new Map();
  const env = baseEnv({
    REQUIRE_SHARED_RATE_LIMIT: "true",
    UPSTASH_REDIS_REST_URL: FAKE_UPSTASH_URL,
    UPSTASH_REDIS_REST_TOKEN: FAKE_UPSTASH_TOKEN,
    RATE_LIMIT_JOBS_MAX: "2",
    RATE_LIMIT_JOBS_IP_MAX: "10",
  });

  const mockFetch = async (url, init) => {
    if (url === `${FAKE_UPSTASH_URL}/pipeline`) {
      const key = JSON.parse(init.body)[0][3];
      const next = (counters.get(key) || 0) + 1;
      counters.set(key, next);
      return {
        ok: true,
        json: async () => [{ result: [next, 60000] }],
      };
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
  };

  const handler = createJobSearchHandler({
    env,
    certsOverride: TEST_CERTS,
    fetchImpl: mockFetch,
  });
  const token = signJwt({ sub: "quota-user" });

  for (let i = 0; i < 2; i++) {
    const res = createMockRes();
    await handler(
      {
        method: "GET",
        url: "/api/jobs/search?role=SWE&location=India",
        headers: { authorization: `Bearer ${token}` },
      },
      res
    );
    assert.equal(res.statusCode, 200);
  }

  const exhaustedRes = createMockRes();
  await handler(
    {
      method: "GET",
      url: "/api/jobs/search?role=SWE&location=India",
      headers: { authorization: `Bearer ${token}` },
    },
    exhaustedRes
  );
  assert.equal(exhaustedRes.statusCode, 429);
  assert.equal(exhaustedRes.getJson().error.code, "RATE_LIMITED");
  assert.ok(Number(exhaustedRes.getHeader("retry-after")) >= 1);
});

test("safeLog redacts bearer tokens, HF tokens, Adzuna query credentials, and sensitive keys", () => {
  const originalError = console.error;
  let captured = "";
  console.error = (line) => {
    captured = line;
  };

  try {
    safeLog("error", "test_redaction", {
      authorization: "Bearer super.secret.jwt",
      apiKey: "secret-key-value",
      detail: `hf_abc123XYZ and app_id=${FAKE_ADZUNA_ID}&app_key=${FAKE_ADZUNA_KEY}`,
    });
  } finally {
    console.error = originalError;
  }

  assert.ok(!captured.includes("super.secret.jwt"));
  assert.ok(!captured.includes("secret-key-value"));
  assert.ok(!captured.includes("hf_abc123XYZ"));
  assert.ok(!captured.includes(FAKE_ADZUNA_ID));
  assert.ok(!captured.includes(FAKE_ADZUNA_KEY));
  assert.ok(captured.includes("[REDACTED]"));
});

test("CSP remains report-only and contains no overly broad wildcards in script-src or connect-src", () => {
  const config = JSON.parse(
    fs.readFileSync(path.join(ROOT, "vercel.json"), "utf8")
  );
  const globalRule = config.headers.find((h) => h.source === "/(.*)");
  const cspEntry = globalRule.headers.find(
    (h) => h.key.toLowerCase() === "content-security-policy-report-only"
  );
  assert.ok(cspEntry, "CSP must remain in Report-Only mode until live preview verification");

  const directives = new Map(
    cspEntry.value
      .split(";")
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const [name, ...values] = part.split(/\s+/);
        return [name, values];
      })
  );

  assert.ok(!directives.get("script-src").includes("*"));
  assert.ok(!directives.get("connect-src").includes("*"));
  assert.ok(!directives.get("default-src").includes("*"));
  assert.deepEqual(directives.get("frame-ancestors"), ["'none'"]);
  assert.deepEqual(directives.get("object-src"), ["'none'"]);
  assert.ok(directives.get("connect-src").includes("https://identitytoolkit.googleapis.com"));
  assert.ok(directives.get("frame-src").includes("https://accounts.google.com"));
});
