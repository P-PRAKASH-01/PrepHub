import { useRef, useState } from "react";
import { searchJobs } from "../utils/jobApi";
import { saveData, getData } from "../utils/storage";
import { getSafeExternalUrl } from "../utils/safeUrl";

const POPULAR_ROLES = ["Software Engineer", "Frontend Developer", "Backend Intern", "Data Analyst", "AI Engineer"];

export default function JobBoard() {
  const [role, setRole] = useState("Software Engineer");
  const [location, setLocation] = useState("India");
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [searched, setSearched] = useState(false);
  const [savedIds, setSavedIds] = useState(() => {
    const saved = getData("savedJobs") || [];
    return new Set(saved.map((j) => j.id));
  });

  const searchRequestIdRef = useRef(0);
  const searchAbortRef = useRef(null);

  const handleSearch = async (overrideRole) => {
    const targetRole = overrideRole !== undefined ? overrideRole : role;
    if (!targetRole.trim() && !location.trim()) return;

    if (searchAbortRef.current) {
      searchAbortRef.current.abort();
    }
    const controller = new AbortController();
    searchAbortRef.current = controller;

    const requestId = ++searchRequestIdRef.current;
    setLoading(true);
    setError(null);
    setSearched(true);
    try {
      const results = await searchJobs(
        { role: targetRole, location },
        { signal: controller.signal }
      );
      if (requestId !== searchRequestIdRef.current) return;
      setJobs(results);
    } catch (err) {
      if (err?.name === "AbortError" || requestId !== searchRequestIdRef.current) {
        return;
      }
      setError("Unable to reach job listings service right now. Please check your connection or search again.");
    } finally {
      if (requestId === searchRequestIdRef.current) {
        setLoading(false);
      }
    }
  };

  const handleSaveJob = (job) => {
    const saved = getData("savedJobs") || [];
    if (saved.find((j) => j.id === job.id)) return;

    const updated = [
      ...saved,
      {
        id: job.id,
        title: job.title,
        company: job.company?.display_name || "Company",
        location: job.location?.display_name || "Remote",
        description: job.description,
        url: job.redirect_url,
      },
    ];
    saveData("savedJobs", updated);
    setSavedIds(new Set([...savedIds, job.id]));
  };

  return (
    <div className="animate-fade-in" style={containerLayout}>
      {/* Header */}
      <header style={headerStyle}>
        <div style={tagBadge}>Live Job Integration</div>
        <h1 style={titleStyle}>Opportunity Explorer</h1>
        <p style={subtitleStyle}>
          Discover verified internships, junior developer roles, and enterprise opportunities matched to your skill profile.
        </p>
      </header>

      {/* Floating Glass Search Nexus */}
      <section className="glass-card responsive-card-pad" style={searchCard}>
        <div className="job-search-box">
          <div style={inputGroup}>
            <label style={labelStyle}>Target Role</label>
            <input
              style={inputStyle}
              placeholder="e.g. Frontend Developer, SDE Intern"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSearch()}
            />
          </div>

          <div className="job-search-divider"></div>

          <div style={inputGroup}>
            <label style={labelStyle}>Location / Scope</label>
            <input
              style={inputStyle}
              placeholder="e.g. Bangalore, Remote, India"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSearch()}
            />
          </div>

          <button onClick={() => handleSearch()} disabled={loading} className="btn-primary" style={{ padding: "14px 28px", height: "48px", borderRadius: "9999px" }}>
            {loading ? "Searching..." : "Search Opportunities"}
          </button>
        </div>

        {/* Quick Suggestion Pills */}
        <div style={suggestionsRow}>
          <span style={suggestLabel}>Popular Queries:</span>
          {POPULAR_ROLES.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => {
                setRole(r);
                handleSearch(r);
              }}
              style={suggestPill(role === r)}
            >
              {r}
            </button>
          ))}
        </div>
      </section>

      {/* Job Listings Engine */}
      <div style={resultsGrid}>
        {error && <div style={errorMsg}>{error}</div>}

        {!searched && !loading && (
          <div className="glass-card" style={emptyState}>
            <div style={{ fontSize: "40px", marginBottom: "10px" }}>💼</div>
            <h3 style={{ fontSize: "17px", fontWeight: "700", color: "#0F172A", marginBottom: "4px" }}>
              Find your next career opportunity
            </h3>
            <p style={{ fontSize: "13.5px", color: "#64748B", maxWidth: "380px" }}>
              Choose a role above or click one of the popular queries to fetch real-time listings.
            </p>
          </div>
        )}

        {searched && !loading && jobs.length === 0 && !error && (
          <div className="glass-card" style={emptyState}>
            <div style={{ fontSize: "40px", marginBottom: "10px" }}>🔍</div>
            <h3 style={{ fontSize: "17px", fontWeight: "700", color: "#0F172A", marginBottom: "4px" }}>
              No listings matched your criteria
            </h3>
            <p style={{ fontSize: "13.5px", color: "#64748B" }}>
              Try a broader role name or wider geographic scope.
            </p>
          </div>
        )}

        {jobs.map((job) => {
          const isSaved = savedIds.has(job.id);
          const compName = job.company?.display_name || "Employer";
          const locName = job.location?.display_name || "Location not specified";

          return (
            <div key={job.id} className="glass-card" style={jobCard}>
              <div style={jobTopRow}>
                <div style={jobTitleGroup}>
                  <div style={companyAvatar}>{compName.charAt(0).toUpperCase()}</div>
                  <div>
                    <h3 style={jobTitle}>{job.title}</h3>
                    <p style={companyNameText}>{compName}</p>
                  </div>
                </div>
                <span style={locationBadge}>📍 {locName}</span>
              </div>

              <p style={jobDescription}>
                {job.description ? job.description.slice(0, 220) : "No description provided."}...
              </p>

              <div style={jobTagRow}>
                <span style={jobTag}>Full-time / Internship</span>
                <span style={jobTag}>Direct Hiring</span>
                <span style={jobTag}>Verified Listing</span>
              </div>

              <div style={cardFooter}>
                <button
                  onClick={() => handleSaveJob(job)}
                  disabled={isSaved}
                  style={isSaved ? savedBtn : saveBtn}
                >
                  {isSaved ? "✓ Saved to Tracker" : "+ Save Opportunity"}
                </button>
                {getSafeExternalUrl(job.redirect_url) ? (
                  <a
                    href={getSafeExternalUrl(job.redirect_url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-primary"
                    style={{ textDecoration: "none", padding: "10px 20px", fontSize: "13px" }}
                  >
                    Apply on Adzuna →
                  </a>
                ) : (
                  <span style={{ fontSize: "12px", color: "#94A3B8" }}>
                    Link unavailable
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// Minimalist Light Glass Styling
const containerLayout = {
  display: "flex",
  flexDirection: "column",
  gap: "28px",
};

const headerStyle = {
  textAlign: "center",
  maxWidth: "700px",
  margin: "0 auto",
};

const tagBadge = {
  display: "inline-block",
  fontSize: "12px",
  fontWeight: "700",
  background: "rgba(79, 70, 229, 0.08)",
  color: "#4F46E5",
  padding: "4px 12px",
  borderRadius: "9999px",
  marginBottom: "10px",
};

const titleStyle = {
  fontSize: "clamp(2rem, 3.5vw, 2.5rem)",
  fontWeight: "800",
  color: "#0F172A",
  letterSpacing: "-0.03em",
  lineHeight: "1.2",
  marginBottom: "8px",
};

const subtitleStyle = {
  fontSize: "15px",
  color: "#64748B",
  lineHeight: "1.6",
};

const searchCard = {
  padding: "20px 24px",
  display: "flex",
  flexDirection: "column",
  gap: "16px",
};

const searchRow = {
  display: "flex",
  alignItems: "center",
  gap: "16px",
  flexWrap: "wrap",
};

const inputGroup = {
  flex: 1,
  minWidth: "220px",
  display: "flex",
  flexDirection: "column",
  gap: "4px",
};

const labelStyle = {
  fontSize: "11px",
  fontWeight: "700",
  color: "#64748B",
  textTransform: "uppercase",
  letterSpacing: "0.05em",
};

const inputStyle = {
  border: "none",
  background: "none",
  color: "#0F172A",
  fontSize: "14.5px",
  fontWeight: "500",
  outline: "none",
  padding: "4px 0",
};

const divider = {
  width: "1px",
  height: "36px",
  background: "rgba(226, 232, 240, 0.9)",
};

const suggestionsRow = {
  display: "flex",
  alignItems: "center",
  gap: "8px",
  flexWrap: "wrap",
  paddingTop: "12px",
  borderTop: "1px solid rgba(226, 232, 240, 0.7)",
};

const suggestLabel = {
  fontSize: "12px",
  color: "#94A3B8",
};

const suggestPill = (active) => ({
  background: active ? "rgba(79, 70, 229, 0.1)" : "rgba(241, 245, 249, 0.85)",
  border: "1px solid",
  borderColor: active ? "#4F46E5" : "rgba(226, 232, 240, 0.9)",
  color: active ? "#4F46E5" : "#475569",
  borderRadius: "9999px",
  padding: "4px 12px",
  fontSize: "12px",
  fontWeight: active ? "700" : "500",
  cursor: "pointer",
  transition: "all 0.2s ease",
});

const resultsGrid = {
  display: "flex",
  flexDirection: "column",
  gap: "16px",
};

const jobCard = {
  padding: "24px",
  display: "flex",
  flexDirection: "column",
  gap: "16px",
  background: "rgba(255, 255, 255, 0.8)",
};

const jobTopRow = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "flex-start",
  gap: "14px",
};

const jobTitleGroup = {
  display: "flex",
  gap: "14px",
  alignItems: "center",
};

const companyAvatar = {
  width: "44px",
  height: "44px",
  borderRadius: "12px",
  background: "linear-gradient(135deg, #EEF2FF 0%, #E0E7FF 100%)",
  border: "1px solid rgba(199, 210, 254, 0.7)",
  color: "#4F46E5",
  fontSize: "18px",
  fontWeight: "800",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
};

const jobTitle = {
  fontSize: "17px",
  fontWeight: "700",
  color: "#0F172A",
};

const companyNameText = {
  fontSize: "13px",
  color: "#4F46E5",
  fontWeight: "600",
};

const locationBadge = {
  fontSize: "12px",
  fontWeight: "500",
  color: "#64748B",
  background: "rgba(241, 245, 249, 0.9)",
  padding: "4px 12px",
  borderRadius: "9999px",
  border: "1px solid rgba(226, 232, 240, 0.8)",
  whiteSpace: "nowrap",
};

const jobDescription = {
  fontSize: "14px",
  color: "#475569",
  lineHeight: "1.6",
};

const jobTagRow = {
  display: "flex",
  gap: "8px",
  flexWrap: "wrap",
};

const jobTag = {
  fontSize: "11.5px",
  fontWeight: "500",
  color: "#64748B",
  background: "rgba(241, 245, 249, 0.8)",
  padding: "3px 10px",
  borderRadius: "6px",
  border: "1px solid rgba(226, 232, 240, 0.8)",
};

const cardFooter = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  paddingTop: "14px",
  borderTop: "1px solid rgba(226, 232, 240, 0.7)",
};

const saveBtn = {
  padding: "8px 16px",
  borderRadius: "9999px",
  background: "rgba(241, 245, 249, 0.9)",
  border: "1px solid rgba(226, 232, 240, 0.9)",
  color: "#334155",
  fontSize: "12.5px",
  fontWeight: "600",
  cursor: "pointer",
  transition: "all 0.2s ease",
};

const savedBtn = {
  ...saveBtn,
  background: "#ECFDF5",
  color: "#059669",
  border: "1px solid #A7F3D0",
  cursor: "default",
};

const emptyState = {
  textAlign: "center",
  padding: "60px 20px",
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
};

const errorMsg = {
  background: "#FEF2F2",
  color: "#DC2626",
  padding: "14px 20px",
  borderRadius: "12px",
  border: "1px solid #FECACA",
  fontSize: "13.5px",
  textAlign: "center",
};
