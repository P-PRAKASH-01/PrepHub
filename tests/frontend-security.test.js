import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { getSafeExternalUrl, isSafeExternalUrl } from "../src/utils/safeUrl.js";
import { validatePersistedData } from "../src/utils/storage.js";

const ROOT = path.resolve(import.meta.dirname, "..");

test("safeUrl accepts valid https URLs and rejects unsafe protocols and obfuscation", () => {
  assert.equal(isSafeExternalUrl("https://react.dev/"), true);
  assert.equal(isSafeExternalUrl("https://www.adzuna.in/jobs/123?a=1"), true);
  assert.equal(getSafeExternalUrl("https://example.com/path"), "https://example.com/path");

  // Default rejects http: unless allowHttp is explicitly enabled
  assert.equal(isSafeExternalUrl("http://example.com"), false);
  assert.equal(isSafeExternalUrl("http://example.com", { allowHttp: true }), true);

  const unsafeInputs = [
    "javascript:alert(1)",
    "JaVaScRiPt:alert(document.cookie)",
    "  javascript:alert(1)",
    "java\nscript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "vbscript:msgbox(1)",
    "file:///etc/passwd",
    "//evil.example.com/phish",
    "/relative/path",
    "",
    null,
    undefined,
    { toString: () => "https://example.com" },
  ];

  for (const input of unsafeInputs) {
    assert.equal(isSafeExternalUrl(input), false, `Should reject: ${String(input)}`);
    assert.equal(getSafeExternalUrl(input), null);
  }
});

test("malicious XSS payloads in persisted data are preserved as inert strings or rejected as URLs", () => {
  const xss = '<img src=x onerror="alert(1)"><script>evil()</script>';

  const skills = validatePersistedData("skillTracker", [
    { name: xss, learned: true },
  ]);
  // Stored as plain string value (React escapes on render; zero dangerouslySetInnerHTML)
  assert.equal(skills[0].name, xss);

  const jobs = validatePersistedData("savedJobs", [
    {
      id: "xss-1",
      title: xss,
      company: xss,
      url: "javascript:alert(1)",
    },
  ]);
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].url, "");
});

test("vercel.json configures required security headers including report-only CSP", () => {
  const raw = fs.readFileSync(path.join(ROOT, "vercel.json"), "utf8");
  const config = JSON.parse(raw);

  assert.ok(Array.isArray(config.headers));
  const globalRule = config.headers.find((h) => h.source === "/(.*)");
  const apiRule = config.headers.find((h) => h.source === "/api/(.*)");
  assert.ok(globalRule, "Missing global /(.*) header rule");
  assert.ok(apiRule, "Missing /api/(.*) header rule");

  const globalMap = new Map(
    globalRule.headers.map((h) => [h.key.toLowerCase(), h.value])
  );
  assert.ok(globalMap.has("content-security-policy-report-only"));
  const csp = globalMap.get("content-security-policy-report-only");
  assert.ok(csp.includes("frame-ancestors 'none'"));
  assert.ok(csp.includes("object-src 'none'"));
  assert.ok(csp.includes("https://accounts.google.com"));
  assert.ok(csp.includes("https://identitytoolkit.googleapis.com"));
  assert.ok(globalMap.get("strict-transport-security").includes("max-age="));
  assert.equal(globalMap.get("x-frame-options"), "DENY");
  assert.equal(globalMap.get("x-content-type-options"), "nosniff");
  assert.ok(globalMap.has("referrer-policy"));
  assert.ok(globalMap.has("permissions-policy"));

  const apiMap = new Map(
    apiRule.headers.map((h) => [h.key.toLowerCase(), h.value])
  );
  assert.ok(apiMap.get("cache-control").includes("no-store"));
  assert.equal(apiMap.get("x-content-type-options"), "nosniff");
});

test("service worker excludes API, authenticated, non-GET, and cross-origin requests from cache", () => {
  const swSource = fs.readFileSync(path.join(ROOT, "public/sw.js"), "utf8");

  assert.ok(swSource.includes('request.method !== "GET"'));
  assert.ok(swSource.includes("url.origin !== currentOrigin"));
  assert.ok(swSource.includes('url.pathname.startsWith("/api/")'));
  assert.ok(swSource.includes('request.headers.has("authorization")'));
  assert.ok(swSource.includes('addEventListener("activate"'));
  assert.ok(swSource.includes("caches.delete"));
  // Never cache arbitrarily via cache.match(e.request) without guard
  assert.ok(swSource.includes("isCacheableShellRequest"));
});

test("frontend source contains no dangerous DOM injection sinks or unsafe target=_blank links", () => {
  const srcDir = path.join(ROOT, "src");
  const files = [];

  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(js|jsx)$/.test(entry.name)) files.push(full);
    }
  }
  walk(srcDir);

  for (const file of files) {
    const content = fs.readFileSync(file, "utf8");
    const rel = path.relative(ROOT, file);
    assert.ok(!/dangerouslySetInnerHTML/.test(content), `Found dangerouslySetInnerHTML in ${rel}`);
    assert.ok(!/\.innerHTML\s*=/.test(content), `Found innerHTML assignment in ${rel}`);
    assert.ok(!/document\.write\s*\(/.test(content), `Found document.write in ${rel}`);
    assert.ok(!/window\.open\s*\(/.test(content), `Found window.open in ${rel}`);

    if (content.includes('target="_blank"')) {
      assert.ok(
        content.includes('rel="noopener noreferrer"'),
        `target="_blank" missing rel="noopener noreferrer" in ${rel}`
      );
    }
  }
});
