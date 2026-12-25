import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { applyOriginGuard, getAllowedOrigins } from "../api/_lib/http.js";
import { enforceRateLimit } from "../api/_lib/rateLimit.js";

const ROOT = path.resolve(import.meta.dirname, "..");

function createMockRes() {
  const headers = new Map();
  return {
    setHeader(k, v) {
      headers.set(k.toLowerCase(), String(v));
    },
    getHeader(k) {
      return headers.get(k.toLowerCase());
    },
  };
}

test("applyOriginGuard rejects HTTP same-host downgrade in production and accepts HTTPS", () => {
  const prodEnv = { NODE_ENV: "production", VERCEL_ENV: "production" };

  const httpRes = createMockRes();
  const httpCheck = applyOriginGuard(
    {
      headers: {
        origin: "http://preparationtool.vercel.app",
        host: "preparationtool.vercel.app",
      },
    },
    httpRes,
    prodEnv
  );
  assert.equal(httpCheck.allowed, false);

  const httpsRes = createMockRes();
  const httpsCheck = applyOriginGuard(
    {
      headers: {
        origin: "https://preparationtool.vercel.app",
        host: "preparationtool.vercel.app",
      },
    },
    httpsRes,
    prodEnv
  );
  assert.equal(httpsCheck.allowed, true);
  assert.equal(
    httpsRes.getHeader("access-control-allow-origin"),
    "https://preparationtool.vercel.app"
  );
});

test("getAllowedOrigins normalizes trailing slashes in ALLOWED_ORIGINS", () => {
  const origins = getAllowedOrigins({
    ALLOWED_ORIGINS: "https://preview.example.com/, https://app.example.com///",
  });
  assert.deepEqual(origins, [
    "https://preview.example.com",
    "https://app.example.com",
  ]);
});

test("enforceRateLimit rejects credential-bearing Upstash URLs and trims valid HTTPS URLs", async () => {
  const credResult = await enforceRateLimit({
    namespace: "p7-cred",
    identifier: "u1",
    limit: 5,
    windowMs: 60000,
    env: {
      NODE_ENV: "production",
      UPSTASH_REDIS_REST_URL: "https://user:pass@redis.upstash.io",
      UPSTASH_REDIS_REST_TOKEN: "dummy-token",
    },
    fetchImpl: async () => {
      throw new Error("Must not call fetch for credential-bearing URL");
    },
  });
  assert.equal(credResult.allowed, false);
  assert.equal(credResult.unavailable, true);
  assert.equal(credResult.statusCode, 503);

  let calledUrl = "";
  let calledAuth = "";
  const trimResult = await enforceRateLimit({
    namespace: "p7-trim",
    identifier: "u1",
    limit: 5,
    windowMs: 60000,
    env: {
      NODE_ENV: "production",
      UPSTASH_REDIS_REST_URL: "  https://mock.upstash.io/  ",
      UPSTASH_REDIS_REST_TOKEN: "  dummy-token  ",
    },
    fetchImpl: async (url, init) => {
      calledUrl = url;
      calledAuth = init.headers.Authorization;
      return {
        ok: true,
        json: async () => [{ result: [1, 60000] }],
      };
    },
  });
  assert.equal(trimResult.allowed, true);
  assert.equal(calledUrl, "https://mock.upstash.io/pipeline");
  assert.equal(calledAuth, "Bearer dummy-token");
});

test("vercel.json includes Cross-Origin-Opener-Policy same-origin-allow-popups", () => {
  const config = JSON.parse(
    fs.readFileSync(path.join(ROOT, "vercel.json"), "utf8")
  );
  const globalRule = config.headers.find((h) => h.source === "/(.*)");
  const map = new Map(
    globalRule.headers.map((h) => [h.key.toLowerCase(), h.value])
  );
  assert.equal(
    map.get("cross-origin-opener-policy"),
    "same-origin-allow-popups"
  );
});

test("applyOriginGuard enforces HTTPS for allowlisted origins in production while preserving dev HTTP localhost", () => {
  const prodEnv = {
    NODE_ENV: "production",
    VERCEL_ENV: "production",
    ALLOWED_ORIGINS: "http://insecure.example.com,https://trusted.example.com/",
  };

  // HTTP explicitly allowlisted origin MUST still be rejected in production
  const httpAllowlisted = applyOriginGuard(
    { headers: { origin: "http://insecure.example.com", host: "api.example.com" } },
    createMockRes(),
    prodEnv
  );
  assert.equal(httpAllowlisted.allowed, false);

  // HTTPS allowlisted origin (with trailing slash in config) MUST be accepted
  const httpsRes = createMockRes();
  const httpsAllowlisted = applyOriginGuard(
    { headers: { origin: "https://trusted.example.com", host: "api.example.com" } },
    httpsRes,
    prodEnv
  );
  assert.equal(httpsAllowlisted.allowed, true);
  assert.equal(
    httpsRes.getHeader("access-control-allow-origin"),
    "https://trusted.example.com"
  );

  // Development HTTP localhost MUST remain accepted
  const devEnv = { NODE_ENV: "development", VERCEL_ENV: "development" };
  const devRes = createMockRes();
  const devLocal = applyOriginGuard(
    { headers: { origin: "http://localhost:5173", host: "localhost:3000" } },
    devRes,
    devEnv
  );
  assert.equal(devLocal.allowed, true);
});

test("enforceRateLimit fails closed with 503 for whitespace-only Upstash env vars in production", async () => {
  const result = await enforceRateLimit({
    namespace: "p7-whitespace",
    identifier: "u1",
    limit: 5,
    windowMs: 60000,
    env: {
      NODE_ENV: "production",
      VERCEL_ENV: "production",
      UPSTASH_REDIS_REST_URL: "   ",
      UPSTASH_REDIS_REST_TOKEN: "   ",
    },
    fetchImpl: async () => {
      throw new Error("Must not call fetch for whitespace-only Redis config");
    },
  });
  assert.equal(result.allowed, false);
  assert.equal(result.unavailable, true);
  assert.equal(result.statusCode, 503);
});
