import { auth } from "../firebase";

const EXTRACT_SKILLS_ENDPOINT = "/api/ai/extract-skills";

async function getAuthToken() {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error("Please sign in to analyze job descriptions.");
  }
  return currentUser.getIdToken();
}

export async function extractSkills(jdText, { signal } = {}) {
  const token = await getAuthToken();

  const response = await fetch(EXTRACT_SKILLS_ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ jdText }),
    signal,
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const message =
      data?.error?.message ||
      `Unable to analyze job description (status ${response.status}).`;
    const err = new Error(message);
    err.status = response.status;
    err.code = data?.error?.code || "API_ERROR";
    err.requestId = data?.error?.requestId || response.headers?.get?.("x-request-id") || null;
    throw err;
  }

  if (!data?.skills || typeof data.skills !== "object") {
    throw new Error("Unexpected response from the analysis service.");
  }

  return data.skills;
}
