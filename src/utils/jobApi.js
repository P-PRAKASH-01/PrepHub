import { auth } from "../firebase";

const JOBS_SEARCH_ENDPOINT = "/api/jobs/search";

async function getAuthToken() {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error("Please sign in to search job listings.");
  }
  return currentUser.getIdToken();
}

export async function searchJobs(
  { role = "", location = "", page = 1 } = {},
  { signal } = {}
) {
  const token = await getAuthToken();

  const params = new URLSearchParams();
  if (role.trim()) params.set("role", role.trim());
  if (location.trim()) params.set("location", location.trim());
  params.set("page", String(page));

  const response = await fetch(`${JOBS_SEARCH_ENDPOINT}?${params.toString()}`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
    },
    signal,
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const message =
      data?.error?.message ||
      `Failed to fetch jobs (status ${response.status}).`;
    const err = new Error(message);
    err.status = response.status;
    err.code = data?.error?.code || "API_ERROR";
    err.requestId = data?.error?.requestId || response.headers?.get?.("x-request-id") || null;
    throw err;
  }

  if (!Array.isArray(data?.results)) {
    throw new Error("Unexpected response from the job search service.");
  }

  return data.results;
}
