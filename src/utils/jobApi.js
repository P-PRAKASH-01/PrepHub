import { auth } from "../firebase";

const JOBS_SEARCH_ENDPOINT = "/api/jobs/search";

async function getAuthToken() {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error("Please sign in to search job listings.");
  }
  return currentUser.getIdToken();
}

export async function searchJobs({ role = "", location = "", page = 1 } = {}) {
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
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const message =
      data?.error?.message ||
      `Failed to fetch jobs (status ${response.status}).`;
    throw new Error(message);
  }

  if (!Array.isArray(data?.results)) {
    throw new Error("Unexpected response from the job search service.");
  }

  return data.results;
}
