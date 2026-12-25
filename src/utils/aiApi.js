import { auth } from "../firebase";

const EXTRACT_SKILLS_ENDPOINT = "/api/ai/extract-skills";

async function getAuthToken() {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error("Please sign in to analyze job descriptions.");
  }
  return currentUser.getIdToken();
}

export async function extractSkills(jdText) {
  const token = await getAuthToken();

  const response = await fetch(EXTRACT_SKILLS_ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ jdText }),
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const message =
      data?.error?.message ||
      `Unable to analyze job description (status ${response.status}).`;
    throw new Error(message);
  }

  if (!data?.skills || typeof data.skills !== "object") {
    throw new Error("Unexpected response from the analysis service.");
  }

  return data.skills;
}
