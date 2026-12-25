import {
  applyOriginGuard,
  fetchWithBoundedRetry,
  getClientIp,
  getOrCreateRequestId,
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

const ADZUNA_BASE_URL = "https://api.adzuna.com/v1/api/jobs";
const COUNTRY = "in";

export const RESULTS_PER_PAGE = 10;
export const MAX_PAGE = 10;
export const MAX_QUERY_LENGTH = 100;
export const MAX_UPSTREAM_RESPONSE_BYTES = 512 * 1024;
export const REQUEST_TIMEOUT_MS = 10000;

function getQueryParams(req) {
  if (req.query && typeof req.query === "object") {
    return req.query;
  }
  try {
    const parsed = new URL(req.url || "/", "http://localhost");
    const params = {};
    for (const [k, v] of parsed.searchParams.entries()) {
      params[k] = v;
    }
    return params;
  } catch {
    return {};
  }
}

function sanitizeJob(job) {
  if (!job || typeof job !== "object") return null;
  const id = job.id !== undefined && job.id !== null ? String(job.id) : "";
  const title = typeof job.title === "string" ? job.title : "Untitled Role";
  const companyName =
    typeof job.company?.display_name === "string"
      ? job.company.display_name
      : "Company";
  const locationName =
    typeof job.location?.display_name === "string"
      ? job.location.display_name
      : "Location not specified";
  const description =
    typeof job.description === "string" ? job.description : "";
  const redirectUrl =
    typeof job.redirect_url === "string" &&
    /^https?:\/\//i.test(job.redirect_url)
      ? job.redirect_url
      : "";

  return {
    id,
    title,
    company: { display_name: companyName },
    location: { display_name: locationName },
    description,
    redirect_url: redirectUrl,
  };
}

export function createJobSearchHandler(deps = {}) {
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

      if (req.method !== "GET") {
        res.setHeader("Allow", "GET, OPTIONS");
        return sendError(res, 405, "METHOD_NOT_ALLOWED", "Only GET is allowed.", { requestId });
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
          env.RATE_LIMIT_JOBS_MAX,
          20,
          "RATE_LIMIT_JOBS_MAX"
        );
        const ipLimit = parsePositiveIntConfig(
          env.RATE_LIMIT_JOBS_IP_MAX,
          40,
          "RATE_LIMIT_JOBS_IP_MAX"
        );
        const rateLimitWindowMs = parsePositiveIntConfig(
          env.RATE_LIMIT_WINDOW_MS,
          60 * 1000,
          "RATE_LIMIT_WINDOW_MS"
        );
        rl = await enforceDualRateLimit({
          namespace: "jobs-search",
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
          route: "/api/jobs/search",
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
          "Too many job search requests. Please try again shortly.",
          { requestId }
        );
      }

      const appId = env.ADZUNA_APP_ID;
      const appKey = env.ADZUNA_APP_KEY;
      if (!appId || !appKey || !String(appId).trim() || !String(appKey).trim()) {
        safeLog("error", "adzuna_missing_credentials", {
          requestId,
          route: "/api/jobs/search",
        });
        return sendError(
          res,
          503,
          "SERVICE_NOT_CONFIGURED",
          "Job search service is currently unavailable.",
          { requestId }
        );
      }

      const query = getQueryParams(req);
      const rawRole = query.role === undefined ? "" : query.role;
      const rawLocation = query.location === undefined ? "" : query.location;
      const rawPage = query.page === undefined ? "1" : query.page;

      if (typeof rawRole !== "string" || typeof rawLocation !== "string") {
        return sendError(
          res,
          400,
          "INVALID_QUERY",
          "Query parameters 'role' and 'location' must be strings.",
          { requestId }
        );
      }

      const role = rawRole.trim();
      const location = rawLocation.trim();

      if (role.length > MAX_QUERY_LENGTH || location.length > MAX_QUERY_LENGTH) {
        return sendError(
          res,
          400,
          "QUERY_TOO_LONG",
          `Search parameters must not exceed ${MAX_QUERY_LENGTH} characters.`,
          { requestId }
        );
      }

      if (!role && !location) {
        return sendError(
          res,
          400,
          "MISSING_SEARCH_CRITERIA",
          "Provide at least a 'role' or 'location' query parameter.",
          { requestId }
        );
      }

      const pageStr = String(rawPage).trim();
      if (!/^\d+$/.test(pageStr)) {
        return sendError(
          res,
          400,
          "INVALID_PAGE",
          `Pagination 'page' must be an integer between 1 and ${MAX_PAGE}.`,
          { requestId }
        );
      }

      const page = Number(pageStr);
      if (!Number.isInteger(page) || page < 1 || page > MAX_PAGE) {
        return sendError(
          res,
          400,
          "INVALID_PAGE",
          `Pagination 'page' must be an integer between 1 and ${MAX_PAGE}.`,
          { requestId }
        );
      }

      const params = new URLSearchParams({
        app_id: appId,
        app_key: appKey,
        results_per_page: String(RESULTS_PER_PAGE),
      });
      if (role) params.set("what", role);
      if (location) params.set("where", location);

      const url = `${ADZUNA_BASE_URL}/${COUNTRY}/search/${page}?${params.toString()}`;

      // Bounded single retry for idempotent GET on transient 502/503/504 or network errors
      try {
        const response = await fetchWithBoundedRetry(
          url,
          {
            method: "GET",
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
          },
          {
            fetchImpl,
            maxRetries: deps.maxRetries ?? 1,
            baseDelayMs: deps.retryDelayMs ?? 150,
          }
        );

        if (!response.ok) {
          safeLog("warn", "adzuna_upstream_error", {
            requestId,
            status: response.status,
            route: "/api/jobs/search",
          });
          const clientStatus = response.status === 429 ? 429 : 502;
          return sendError(
            res,
            clientStatus,
            clientStatus === 429 ? "UPSTREAM_RATE_LIMITED" : "UPSTREAM_ERROR",
            clientStatus === 429
              ? "Job listings provider is busy. Please try again shortly."
              : "Unable to fetch job listings right now. Please try again later.",
            { requestId }
          );
        }

        const data = await readUpstreamJsonWithLimit(
          response,
          MAX_UPSTREAM_RESPONSE_BYTES
        );
        const rawResults = Array.isArray(data?.results) ? data.results : null;
        if (!rawResults) {
          safeLog("warn", "adzuna_malformed_response", {
            requestId,
            route: "/api/jobs/search",
          });
          return sendError(
            res,
            502,
            "INVALID_PROVIDER_RESPONSE",
            "Received an unexpected response from the job listings service.",
            { requestId }
          );
        }

        const results = rawResults
          .slice(0, RESULTS_PER_PAGE)
          .map(sanitizeJob)
          .filter(Boolean);

        return sendJson(res, 200, { results, page });
      } catch (err) {
        const isTooLarge = err?.name === "ResponseTooLargeError";
        const isTimeout =
          err?.name === "TimeoutError" || err?.name === "AbortError";
        safeLog(
          "error",
          isTooLarge
            ? "adzuna_response_too_large"
            : isTimeout
            ? "adzuna_timeout"
            : "adzuna_request_failed",
          {
            requestId,
            route: "/api/jobs/search",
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
            ? "Job search provider response exceeded the allowed size limit."
            : isTimeout
            ? "Job search timed out. Please try again."
            : "Job search service encountered an error. Please try again later.",
          { requestId }
        );
      }
    } catch (err) {
      if (!requestId) {
        requestId = getOrCreateRequestId({ headers: {} }, res);
      }
      safeLog("error", "unhandled_api_error", {
        requestId,
        route: "/api/jobs/search",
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

export default createJobSearchHandler();
