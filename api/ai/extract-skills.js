import {
  applyOriginGuard,
  getClientIp,
  getOrCreateRequestId,
  isJsonContentType,
  readJsonBody,
  readUpstreamJsonWithLimit,
  safeLog,
  sendError,
  sendJson,
  setSecurityHeaders,
} from "../_lib/http.js";
import { authenticateRequest } from "../_lib/auth.js";
import {
  enforceDualRateLimit,
  parsePositiveIntConfig,
  setRateLimitHeaders,
} from "../_lib/rateLimit.js";

const HF_ROUTER_URL = "https://router.huggingface.co/v1/chat/completions";
const MODEL = "meta-llama/Llama-3.1-8B-Instruct";

export const MAX_JD_LENGTH = 15000;
export const MIN_JD_LENGTH = 10;
export const MAX_BODY_BYTES = 32 * 1024;
export const MAX_OUTPUT_TOKENS = 800;
export const MAX_UPSTREAM_RESPONSE_BYTES = 256 * 1024;
export const REQUEST_TIMEOUT_MS = 15000;

const MAX_CATEGORIES = 15;
const MAX_SKILLS_PER_CATEGORY = 40;
const MAX_SKILL_LENGTH = 80;
const MAX_CATEGORY_LENGTH = 40;

const DANGEROUS_CATEGORY_KEYS = new Set([
  "__proto__",
  "constructor",
  "prototype",
  "__defineGetter__",
  "__defineSetter__",
  "__lookupGetter__",
  "__lookupSetter__",
]);

const UNSAFE_SCHEME_PATTERN = /^(javascript|data|vbscript|file):/i;

function sanitizeGeneratedSkill(raw) {
  if (typeof raw !== "string") return null;
  // Strip ASCII control characters and collapse whitespace
  // eslint-disable-next-line no-control-regex
  const skill = raw.replace(/[\u0000-\u001F\u007F]/g, "").trim().replace(/\s+/g, " ");
  if (skill.length < 2 || skill.length > MAX_SKILL_LENGTH) return null;
  if (UNSAFE_SCHEME_PATTERN.test(skill)) return null;
  return skill;
}

const SYSTEM_PROMPT = `You are an expert HR recruiter. Extract technical and soft skills from the job description.
Categorize them into logical groups such as: 'Web', 'Backend', 'Mobile', 'AIML', 'Cloud/DevOps', 'Data Science', 'Soft Skills', 'Tools/Other'.
Return ONLY a clean JSON object where keys are category names and values are arrays of skill strings.
Example: { "Web": ["React", "HTML"], "Soft Skills": ["Leadership"] }`;

function extractFirstJsonObject(text) {
  const start = text.indexOf("{");
  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === "\\") {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (!inString) {
      if (ch === "{") depth++;
      else if (ch === "}") {
        depth--;
        if (depth === 0) {
          return text.slice(start, i + 1);
        }
      }
    }
  }

  return null;
}

export function normalizeSkillsResponse(rawText) {
  if (typeof rawText !== "string" || !rawText.trim()) {
    return null;
  }

  const jsonCandidate = extractFirstJsonObject(rawText);
  if (jsonCandidate) {
    try {
      const parsed = JSON.parse(jsonCandidate);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const normalized = {};
        let categoryCount = 0;

        for (const [rawKey, rawVal] of Object.entries(parsed)) {
          if (categoryCount >= MAX_CATEGORIES) break;
          const category = String(rawKey || "").trim().slice(0, MAX_CATEGORY_LENGTH);
          if (
            !category ||
            DANGEROUS_CATEGORY_KEYS.has(category) ||
            !Array.isArray(rawVal)
          ) {
            continue;
          }

          const seen = new Set();
          const cleanedSkills = [];
          for (const item of rawVal) {
            if (cleanedSkills.length >= MAX_SKILLS_PER_CATEGORY) break;
            const skill = sanitizeGeneratedSkill(item);
            if (skill && !seen.has(skill.toLowerCase())) {
              seen.add(skill.toLowerCase());
              cleanedSkills.push(skill);
            }
          }

          if (cleanedSkills.length > 0) {
            normalized[category] = cleanedSkills;
            categoryCount++;
          }
        }

        if (Object.keys(normalized).length > 0) {
          return normalized;
        }
      }
    } catch {
      // Fall through to safe line-based fallback below
    }
  }

  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => /^[-*•]\s+|^\d+[.)]\s+/.test(line))
    .map((line) => sanitizeGeneratedSkill(line.replace(/^[-*•]\s+|^\d+[.)]\s+/, "")))
    .filter(Boolean);

  if (lines.length > 0) {
    const unique = [...new Set(lines)].slice(0, MAX_SKILLS_PER_CATEGORY);
    return { "General Skills": unique };
  }

  return null;
}

export function createExtractSkillsHandler(deps = {}) {
  return async function handler(req, res) {
    const env = deps.env || process.env;
    const fetchImpl = deps.fetchImpl || fetch;
    let requestId = null;

    try {
      requestId = getOrCreateRequestId(req, res);
      setSecurityHeaders(res);

      const originCheck = applyOriginGuard(req, res, env);
      if (!originCheck.allowed) {
        return sendError(res, 403, "FORBIDDEN_ORIGIN", "Origin not allowed.", { requestId });
      }

      if (req.method === "OPTIONS") {
        res.statusCode = 204;
        return res.end();
      }

      if (req.method !== "POST") {
        res.setHeader("Allow", "POST, OPTIONS");
        return sendError(res, 405, "METHOD_NOT_ALLOWED", "Only POST is allowed.", { requestId });
      }

      let authUser;
      try {
        authUser = await authenticateRequest(req, {
          projectId: env.FIREBASE_PROJECT_ID || env.VITE_FIREBASE_PROJECT_ID,
          fetchImpl,
          verifyToken: deps.verifyToken,
          certsOverride: deps.certsOverride,
          nowSec: deps.nowSec,
        });
      } catch (err) {
        return sendError(
          res,
          err.statusCode || 401,
          err.code || "UNAUTHORIZED",
          err.message || "Authentication required.",
          { requestId }
        );
      }

      let rl;
      try {
        const userLimit = parsePositiveIntConfig(
          env.RATE_LIMIT_AI_MAX,
          10,
          "RATE_LIMIT_AI_MAX"
        );
        const ipLimit = parsePositiveIntConfig(
          env.RATE_LIMIT_AI_IP_MAX,
          20,
          "RATE_LIMIT_AI_IP_MAX"
        );
        const rateLimitWindowMs = parsePositiveIntConfig(
          env.RATE_LIMIT_WINDOW_MS,
          60 * 1000,
          "RATE_LIMIT_WINDOW_MS"
        );
        rl = await enforceDualRateLimit({
          namespace: "ai-extract-skills",
          userId: authUser.uid,
          clientIp: getClientIp(req),
          userLimit,
          ipLimit,
          windowMs: rateLimitWindowMs,
          env,
          fetchImpl,
          nowMs: deps.nowMs,
        });
      } catch (err) {
        safeLog("error", "rate_limit_config_error", {
          requestId,
          route: "/api/ai/extract-skills",
        });
        return sendError(
          res,
          err.statusCode || 503,
          err.code || "INVALID_RATE_LIMIT_CONFIG",
          "Service rate-limiting configuration is invalid.",
          { requestId }
        );
      }
      setRateLimitHeaders(res, rl);
      if (!rl.allowed) {
        if (rl.unavailable) {
          return sendError(
            res,
            503,
            "RATE_LIMIT_UNAVAILABLE",
            "Service is temporarily unavailable. Please try again shortly.",
            { requestId }
          );
        }
        return sendError(
          res,
          429,
          "RATE_LIMITED",
          "Too many skill extraction requests. Please try again shortly.",
          { requestId }
        );
      }

      if (!isJsonContentType(req)) {
        return sendError(
          res,
          415,
          "UNSUPPORTED_MEDIA_TYPE",
          "Content-Type must be application/json.",
          { requestId }
        );
      }

      const hfToken = env.HF_TOKEN;
      if (!hfToken || typeof hfToken !== "string" || !hfToken.trim()) {
        safeLog("error", "ai_missing_credentials", {
          requestId,
          route: "/api/ai/extract-skills",
        });
        return sendError(
          res,
          503,
          "SERVICE_NOT_CONFIGURED",
          "AI extraction service is currently unavailable.",
          { requestId }
        );
      }

      let body;
      try {
        body = await readJsonBody(req, MAX_BODY_BYTES);
      } catch (err) {
        return sendError(
          res,
          err.statusCode || 400,
          err.code || "INVALID_BODY",
          err.message || "Invalid request payload.",
          { requestId }
        );
      }

      if (!body || typeof body !== "object" || typeof body.jdText !== "string") {
        return sendError(
          res,
          400,
          "INVALID_PAYLOAD",
          "Request body must include a string 'jdText' field.",
          { requestId }
        );
      }

      const jdText = body.jdText.trim();
      if (jdText.length < MIN_JD_LENGTH) {
        return sendError(
          res,
          400,
          "JD_TOO_SHORT",
          `Job description must be at least ${MIN_JD_LENGTH} characters.`,
          { requestId }
        );
      }

      if (jdText.length > MAX_JD_LENGTH) {
        return sendError(
          res,
          413,
          "JD_TOO_LARGE",
          `Job description exceeds maximum length of ${MAX_JD_LENGTH} characters.`,
          { requestId }
        );
      }

      // No automatic retries for POST AI inference to avoid cost amplification
      try {
        const response = await fetchImpl(HF_ROUTER_URL, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${hfToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: MODEL,
            messages: [
              { role: "system", content: SYSTEM_PROMPT },
              { role: "user", content: jdText },
            ],
            max_tokens: MAX_OUTPUT_TOKENS,
            temperature: 0,
          }),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });

        if (!response.ok) {
          safeLog("warn", "hf_upstream_error", {
            requestId,
            status: response.status,
            route: "/api/ai/extract-skills",
          });
          const clientStatus = response.status === 429 ? 429 : 502;
          return sendError(
            res,
            clientStatus,
            clientStatus === 429 ? "UPSTREAM_RATE_LIMITED" : "UPSTREAM_ERROR",
            clientStatus === 429
              ? "AI provider is busy. Please try again in a moment."
              : "Failed to analyze job description. Please try again later.",
            { requestId }
          );
        }

        const data = await readUpstreamJsonWithLimit(
          response,
          MAX_UPSTREAM_RESPONSE_BYTES
        );
        const rawContent = data?.choices?.[0]?.message?.content;
        const skills = normalizeSkillsResponse(rawContent);

        if (!skills) {
          safeLog("warn", "hf_malformed_response", {
            requestId,
            route: "/api/ai/extract-skills",
          });
          return sendError(
            res,
            502,
            "INVALID_MODEL_RESPONSE",
            "Could not extract structured skills from the AI response. Please try again.",
            { requestId }
          );
        }

        return sendJson(res, 200, { skills });
      } catch (err) {
        const isTooLarge = err?.name === "ResponseTooLargeError";
        const isTimeout =
          err?.name === "TimeoutError" || err?.name === "AbortError";
        safeLog(
          "error",
          isTooLarge
            ? "hf_response_too_large"
            : isTimeout
            ? "hf_timeout"
            : "hf_request_failed",
          {
            requestId,
            route: "/api/ai/extract-skills",
            errorName: err?.name || "Error",
          }
        );
        return sendError(
          res,
          isTimeout ? 504 : 502,
          isTooLarge
            ? "UPSTREAM_RESPONSE_TOO_LARGE"
            : isTimeout
            ? "UPSTREAM_TIMEOUT"
            : "UPSTREAM_ERROR",
          isTooLarge
            ? "AI provider response exceeded the allowed size limit."
            : isTimeout
            ? "AI analysis timed out. Please try again."
            : "AI extraction service encountered an error. Please try again later.",
          { requestId }
        );
      }
    } catch (err) {
      if (!requestId) {
        requestId = getOrCreateRequestId({ headers: {} }, res);
      }
      safeLog("error", "unhandled_api_error", {
        requestId,
        route: "/api/ai/extract-skills",
        errorName: err?.name || "Error",
      });
      return sendError(
        res,
        500,
        "INTERNAL_ERROR",
        "An unexpected server error occurred.",
        { requestId }
      );
    }
  };
}

export default createExtractSkillsHandler();
