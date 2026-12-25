import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { getSafeExternalUrl, isSafeExternalUrl } from "../src/utils/safeUrl.js";
import { validatePersistedData } from "../src/utils/storage.js";

const ROOT = path.resolve(import.meta.dirname, "..");

function loadServiceWorkerHarness(initialCaches = []) {
  const listeners = new Map();
  const cacheSet = new Set(initialCaches);
  const deleted = [];
  let claimed = false;

  const context = {
    URL,
    console,
    self: {
      location: { origin: "https://preparationtool.vercel.app" },
      addEventListener(type, fn) {
        listeners.set(type, fn);
      },
      skipWaiting: async () => {},
      clients: {
        claim: async () => {
          claimed = true;
        },
      },
    },
    caches: {
      keys: async () => Array.from(cacheSet),
      delete: async (key) => {
        deleted.push(key);
        return cacheSet.delete(key);
      },
      open: async () => ({
        addAll: async () => {},
        put: async () => {},
      }),
      match: async () => null,
    },
    fetch: async () => ({ ok: true, type: "basic", clone: () => ({}) }),
  };

  const swSource = fs.readFileSync(path.join(ROOT, "public/sw.js"), "utf8");
  vm.runInNewContext(swSource, context, { filename: "public/sw.js" });

  return {
    context,
    listeners,
    getRemainingCaches: () => Array.from(cacheSet),
    getDeletedCaches: () => deleted,
    wasClaimed: () => claimed,
  };
}

test("safeUrl accepts valid https URLs and rejects unsafe protocols, obfuscation, and embedded credentials", () => {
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
    "https://user:pass@example.com/",
    "https://accounts.google.com@evil.example.com/login",
    "https://:secret@example.com/",
    "https://user@example.com/",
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

test("malicious XSS payloads remain escaped in React rendering and rejected as unsafe URLs", () => {
  const xss = '<img src=x onerror="alert(1)"><script>evil()</script>';

  const rendered = renderToStaticMarkup(createElement("span", null, xss));
  assert.ok(!rendered.includes("<script>"));
  assert.ok(!rendered.includes("<img"));
  assert.ok(rendered.includes("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;"));
  assert.ok(rendered.includes("&lt;script&gt;evil()&lt;/script&gt;"));

  const skills = validatePersistedData("skillTracker", [
    { name: xss, learned: true },
  ]);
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

test("service worker isCacheableShellRequest enforces method, origin, API, and auth exclusions", () => {
  const { context } = loadServiceWorkerHarness();
  const origin = "https://preparationtool.vercel.app";
  const check = (req) => context.isCacheableShellRequest(req, origin);
  const noAuth = { has: () => false };
  const withAuth = { has: (h) => h.toLowerCase() === "authorization" };

  // Allowed static shell GET requests
  assert.equal(check({ method: "GET", url: `${origin}/`, headers: noAuth }), true);
  assert.equal(check({ method: "GET", url: `${origin}/index.html`, headers: noAuth }), true);
  assert.equal(check({ method: "GET", url: `${origin}/manifest.json`, headers: noAuth }), true);

  // Blocked requests
  assert.equal(check({ method: "POST", url: `${origin}/`, headers: noAuth }), false);
  assert.equal(check({ method: "GET", url: `${origin}/api/jobs/search?role=SWE`, headers: noAuth }), false);
  assert.equal(check({ method: "GET", url: `${origin}/api/ai/extract-skills`, headers: noAuth }), false);
  assert.equal(check({ method: "GET", url: `${origin}/`, headers: withAuth }), false);
  assert.equal(check({ method: "GET", url: "https://evil.example.com/index.html", headers: noAuth }), false);
  assert.equal(check({ method: "GET", url: `${origin}/dashboard`, headers: noAuth }), false);
});

test("service worker activate deletes only outdated prephub caches and preserves unrelated caches", async () => {
  const harness = loadServiceWorkerHarness([
    "prephub-v1",
    "prephub-shell-v1",
    "prephub-shell-v2",
    "unrelated-app-v1",
    "third-party-cache",
  ]);

  let waitPromise = null;
  const activateListener = harness.listeners.get("activate");
  assert.ok(activateListener, "activate listener must be registered");

  activateListener({
    waitUntil(p) {
      waitPromise = p;
    },
  });
  await waitPromise;

  assert.deepEqual(harness.getDeletedCaches().sort(), [
    "prephub-shell-v1",
    "prephub-v1",
  ]);
  assert.deepEqual(harness.getRemainingCaches().sort(), [
    "prephub-shell-v2",
    "third-party-cache",
    "unrelated-app-v1",
  ]);
  assert.equal(harness.wasClaimed(), true);
});

test("src, public, and index.html contain no unsafe DOM sinks and every target=_blank link uses noopener noreferrer", () => {
  const files = [path.join(ROOT, "index.html")];

  function walk(dir) {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(js|jsx|html)$/.test(entry.name)) files.push(full);
    }
  }
  walk(path.join(ROOT, "src"));
  walk(path.join(ROOT, "public"));

  for (const file of files) {
    const content = fs.readFileSync(file, "utf8");
    const rel = path.relative(ROOT, file);

    assert.ok(!/dangerouslySetInnerHTML/.test(content), `Found dangerouslySetInnerHTML in ${rel}`);
    assert.ok(!/\.innerHTML\s*=/.test(content), `Found innerHTML assignment in ${rel}`);
    assert.ok(!/\.outerHTML\s*=/.test(content), `Found outerHTML assignment in ${rel}`);
    assert.ok(!/document\.write\s*\(/.test(content), `Found document.write in ${rel}`);
    assert.ok(!/window\.open\s*\(/.test(content), `Found window.open in ${rel}`);
    assert.ok(!/\beval\s*\(/.test(content), `Found eval( in ${rel}`);
    assert.ok(!/new\s+Function\s*\(/.test(content), `Found new Function in ${rel}`);

    // Validate each <a ...> tag independently for target="_blank" safety
    const anchorMatches = content.match(/<a\b[^>]*>/gs) || [];
    for (const tag of anchorMatches) {
      if (/target\s*=\s*["']_blank["']/i.test(tag)) {
        const relMatch = tag.match(/rel\s*=\s*["']([^"']+)["']/i);
        assert.ok(relMatch, `target="_blank" missing rel attribute in ${rel}: ${tag}`);
        const tokens = relMatch[1].toLowerCase().split(/\s+/);
        assert.ok(
          tokens.includes("noopener") && tokens.includes("noreferrer"),
          `target="_blank" must include noopener noreferrer in ${rel}: ${tag}`
        );
      }
    }
  }
});
