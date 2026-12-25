import { useEffect, useMemo, useRef, useState } from "react";
import { saveData, getData } from "../utils/storage";
import { extractSkills } from "../utils/aiApi";

const SAMPLE_JDS = {
  "Full-Stack": "We are seeking a Full-Stack Engineer skilled in React, TypeScript, Node.js, and PostgreSQL. Experience with Docker, REST APIs, Git, and Cloud deployment (AWS) is required. Strong communication, Agile collaboration, and problem-solving skills are essential.",
  "Frontend": "Looking for a Frontend Specialist proficient in React, Next.js, Tailwind CSS, JavaScript ES6+, HTML5, CSS3, and Responsive UI Design. Familiarity with Web Performance, Jest testing, and Figma to Code workflows is a plus.",
  "Data / AI": "Seeking an AI/ML Intern with strong foundations in Python, PyTorch, Scikit-learn, SQL, and Pandas. Experience with Data Visualization, Prompt Engineering, Git, and statistical modeling is required.",
};

export default function JDAnalyzer() {
  const [jdText, setJdText] = useState(() => getData("lastJD") || "");
  const [skills, setSkills] = useState(() => getData("extractedSkills") || {});
  const [companyName, setCompanyName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [toast, setToast] = useState(null);

  const userSkills = useMemo(() => {
    const stored = getData("skillTracker") || [];
    return stored.map((s) => (typeof s === "string" ? { name: s, learned: false } : s));
  }, [toast]);

  const learnedSkillNames = useMemo(() => {
    return new Set(
      userSkills
        .filter((s) => s && typeof s.name === "string" && s.learned)
        .map((s) => s.name.toLowerCase())
    );
  }, [userSkills]);

  const allExtractedSkills = useMemo(() => {
    if (!skills) return [];
    if (Array.isArray(skills)) return skills.filter((s) => typeof s === "string" || (s && typeof s.name === "string"));
    if (typeof skills !== "object") return [];
    return Object.values(skills)
      .filter(Array.isArray)
      .flat()
      .filter((s) => typeof s === "string" || (s && typeof s.name === "string"));
  }, [skills]);

  const matchMetrics = useMemo(() => {
    if (allExtractedSkills.length === 0) return { matched: 0, missing: 0, pct: 0 };
    let matched = 0;
    allExtractedSkills.forEach((sk) => {
      const name = typeof sk === "string" ? sk : sk?.name;
      if (typeof name === "string" && learnedSkillNames.has(name.toLowerCase())) matched++;
    });
    const missing = allExtractedSkills.length - matched;
    const pct = Math.round((matched / allExtractedSkills.length) * 100);
    return { matched, missing, pct };
  }, [allExtractedSkills, learnedSkillNames]);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const analyzeRequestIdRef = useRef(0);
  const analyzeAbortRef = useRef(null);

  useEffect(() => {
    return () => {
      analyzeAbortRef.current?.abort();
    };
  }, []);

  const handleAnalyze = async () => {
    if (!jdText.trim() || loading) return;

    if (analyzeAbortRef.current) {
      analyzeAbortRef.current.abort();
    }
    const controller = new AbortController();
    analyzeAbortRef.current = controller;

    const requestId = ++analyzeRequestIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const extracted = await extractSkills(jdText, { signal: controller.signal });
      if (requestId !== analyzeRequestIdRef.current) return;
      setSkills(extracted);
      saveData("extractedSkills", extracted);
      saveData("lastJD", jdText);
      showToast("Skills successfully extracted!");
    } catch (err) {
      if (err?.name === "AbortError" || requestId !== analyzeRequestIdRef.current) {
        return;
      }
      setError(
        err?.status
          ? err.message
          : "Failed to analyze job description. Please check your connection and try again."
      );
    } finally {
      if (requestId === analyzeRequestIdRef.current) {
        setLoading(false);
      }
    }
  };

  const handleAddAllToTracker = () => {
    if (allExtractedSkills.length === 0) return;
    const existing = getData("skillTracker") || [];
    const existingNames = new Set(existing.map((s) => (typeof s === "string" ? s.toLowerCase() : s.name.toLowerCase())));

    const newSkillsToAdd = allExtractedSkills
      .map((s) => (typeof s === "string" ? s.trim() : s.name.trim()))
      .filter((name) => !existingNames.has(name.toLowerCase()))
      .map((name) => ({ name, learned: false }));

    const updated = [...existing, ...newSkillsToAdd];
    saveData("skillTracker", updated);
    showToast(`Added ${newSkillsToAdd.length} new skill(s) to your Tracker!`);
  };

  const handleAddToCompanyTracker = () => {
    if (!companyName.trim()) {
      alert("Please provide a company name.");
      return;
    }
    const trackers = getData("companyTrackers") || {};
    const existingKey = Object.keys(trackers).find(
      (k) => trackers[k].name.toLowerCase() === companyName.trim().toLowerCase()
    );

    const companyKey = existingKey || `${companyName.trim()}-${Date.now()}`;
    const existingCompany = trackers[companyKey] || {
      name: companyName.trim(),
      role: "Candidate Target",
      skills: [],
      addedDate: new Date().toISOString(),
    };

    const newSkillNames = allExtractedSkills.map((s) => (typeof s === "string" ? s : s.name));
    existingCompany.skills = [...new Set([...(existingCompany.skills || []), ...newSkillNames])];

    trackers[companyKey] = existingCompany;
    saveData("companyTrackers", trackers);

    const globalSkills = getData("skillTracker") || [];
    const globalNames = new Set(globalSkills.map((s) => (typeof s === "string" ? s.toLowerCase() : s.name.toLowerCase())));
    const additions = newSkillNames
      .filter((n) => !globalNames.has(n.toLowerCase()))
      .map((name) => ({ name, learned: false }));

    saveData("skillTracker", [...globalSkills, ...additions]);
    setCompanyName("");
    showToast(`Synced ${newSkillNames.length} skill(s) to ${existingCompany.name}!`);
  };

  const hasSkills = allExtractedSkills.length > 0;

  return (
    <div className="animate-fade-in" style={containerStyle}>
      {toast && <div style={toastBanner}>{toast}</div>}

      {/* Header */}
      <header style={headerStyle}>
        <div style={tagBadge}>AI Skill Gap Matcher</div>
        <h1 style={titleStyle}>Job Description Analyzer</h1>
        <p style={subtitleStyle}>
          Paste any job description to automatically extract requirements, calculate your profile match rating, and export skill checklists.
        </p>
      </header>

      {/* Responsive Split Workspace */}
      <div className="workspace-split-grid">
        {/* Left: Input Console */}
        <section className="glass-card responsive-card-pad" style={inputCard}>
          <div style={inputTopRow}>
            <label style={inputLabel}>Paste Job Description</label>
            <div style={sampleRow}>
              <span style={sampleLabel}>Try:</span>
              {Object.keys(SAMPLE_JDS).map((roleKey) => (
                <button
                  key={roleKey}
                  type="button"
                  onClick={() => setJdText(SAMPLE_JDS[roleKey])}
                  style={samplePill}
                >
                  {roleKey}
                </button>
              ))}
            </div>
          </div>

          <textarea
            style={textareaStyle}
            placeholder="Paste role description, responsibilities, or technical qualifications here..."
            value={jdText}
            onChange={(e) => setJdText(e.target.value)}
            disabled={loading}
          />

          <div style={inputBottomRow}>
            <span style={charCountText}>{jdText.length} characters</span>
            <button
              onClick={handleAnalyze}
              disabled={loading || !jdText.trim()}
              className="btn-primary"
              style={{ padding: "12px 24px" }}
            >
              {loading ? (
                <>
                  <span style={spinner}></span>
                  Analyzing...
                </>
              ) : (
                <>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon>
                  </svg>
                  Extract Skills
                </>
              )}
            </button>
          </div>

          {error && <div style={errorBanner}>{error}</div>}
        </section>

        {/* Right: Intelligence & Match Results */}
        <section style={resultsCol}>
          {hasSkills ? (
            <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
              {/* Match Score Card */}
              <div className="glass-card responsive-card-pad" style={matchCard}>
                <div style={matchHeader}>
                  <div>
                    <h3 style={matchTitle}>Role Compatibility Match</h3>
                    <p style={matchSub}>Compared against your mastered skills</p>
                  </div>
                  <div style={matchPctBadge(matchMetrics.pct)}>
                    {matchMetrics.pct}% Match
                  </div>
                </div>

                <div style={matchBarBg}>
                  <div style={matchBarFill(matchMetrics.pct)}></div>
                </div>

                <div style={matchSplitRow}>
                  <span style={{ color: "#059669", fontWeight: "600", fontSize: "12.5px" }}>
                    ✓ {matchMetrics.matched} Skills You Have
                  </span>
                  <span style={{ color: "#D97706", fontWeight: "600", fontSize: "12.5px" }}>
                    ⏳ {matchMetrics.missing} Skills to Learn
                  </span>
                </div>
              </div>

              {/* Categorized Skills Cluster */}
              <div className="glass-card responsive-card-pad" style={categoriesWrapper}>
                <div style={clusterHeader}>
                  <h3 style={clusterTitle}>Extracted Competencies ({allExtractedSkills.length})</h3>
                  <button onClick={handleAddAllToTracker} className="btn-secondary" style={{ padding: "6px 12px", fontSize: "12px" }}>
                    + Sync All
                  </button>
                </div>

                <div style={categoriesList}>
                  {!Array.isArray(skills) &&
                    Object.entries(skills).map(([category, list]) => (
                      <div key={category} style={categoryBlock}>
                        <h4 style={categoryName}>{category}</h4>
                        <div style={tagCluster}>
                          {list.map((skillName, idx) => {
                            const isMastered = learnedSkillNames.has(skillName.toLowerCase());
                            return (
                              <span
                                key={idx}
                                style={isMastered ? tagMastered : tagMissing}
                                title={isMastered ? "You have mastered this skill" : "Skill pending in tracker"}
                              >
                                {isMastered ? "✓ " : "• "}
                                {skillName}
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                </div>

                {/* Company Link Integration */}
                <div style={companySyncBox}>
                  <input
                    type="text"
                    placeholder="Link to Company (e.g. Google)..."
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    style={companyInput}
                  />
                  <button onClick={handleAddToCompanyTracker} className="btn-primary" style={{ whiteSpace: "nowrap", padding: "10px 18px", fontSize: "13px" }}>
                    Add to Company
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="glass-card responsive-card-pad" style={emptyPreviewCard}>
              <div style={emptyIcon}>🔍</div>
              <h3 style={emptyTitle}>Awaiting Job Description</h3>
              <p style={emptyDesc}>
                Paste requirements on the left or select a sample role to generate a comprehensive breakdown of technical skills, tools, and soft skills.
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

// Minimalist Light Glass Styling
const containerStyle = {
  display: "flex",
  flexDirection: "column",
  gap: "28px",
  position: "relative",
};

const toastBanner = {
  position: "fixed",
  bottom: "24px",
  right: "24px",
  left: "auto",
  background: "#0F172A",
  color: "#FFFFFF",
  padding: "12px 20px",
  borderRadius: "14px",
  fontSize: "13px",
  fontWeight: "600",
  boxShadow: "0 10px 30px rgba(0, 0, 0, 0.2)",
  zIndex: 9999,
  maxWidth: "calc(100vw - 48px)",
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
  fontSize: "clamp(1.85rem, 4vw, 2.5rem)",
  fontWeight: "800",
  color: "#0F172A",
  letterSpacing: "-0.03em",
  lineHeight: "1.2",
  marginBottom: "8px",
};

const subtitleStyle = {
  fontSize: "14.5px",
  color: "#64748B",
  lineHeight: "1.6",
};

const inputCard = {
  padding: "24px",
  display: "flex",
  flexDirection: "column",
  gap: "16px",
};

const inputTopRow = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  flexWrap: "wrap",
  gap: "8px",
};

const inputLabel = {
  fontSize: "12px",
  fontWeight: "700",
  color: "#0F172A",
  textTransform: "uppercase",
  letterSpacing: "0.04em",
};

const sampleRow = {
  display: "flex",
  alignItems: "center",
  gap: "6px",
  flexWrap: "wrap",
};

const sampleLabel = {
  fontSize: "11.5px",
  color: "#94A3B8",
};

const samplePill = {
  background: "rgba(241, 245, 249, 0.9)",
  border: "1px solid rgba(226, 232, 240, 0.9)",
  color: "#475569",
  borderRadius: "9999px",
  padding: "3px 10px",
  fontSize: "11px",
  fontWeight: "600",
  cursor: "pointer",
  transition: "all 0.2s ease",
};

const textareaStyle = {
  width: "100%",
  minHeight: "260px",
  padding: "16px",
  borderRadius: "14px",
  border: "1px solid rgba(226, 232, 240, 0.8)",
  background: "rgba(255, 255, 255, 0.7)",
  color: "#0F172A",
  fontSize: "14px",
  lineHeight: "1.6",
  outline: "none",
  resize: "vertical",
  fontFamily: "inherit",
  transition: "all 0.2s ease",
};

const inputBottomRow = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  flexWrap: "wrap",
  gap: "10px",
};

const charCountText = {
  fontSize: "12px",
  color: "#94A3B8",
};

const errorBanner = {
  background: "#FEF2F2",
  color: "#DC2626",
  border: "1px solid #FECACA",
  borderRadius: "12px",
  padding: "12px 16px",
  fontSize: "13px",
};

const resultsCol = {
  display: "flex",
  flexDirection: "column",
  gap: "20px",
};

const matchCard = {
  padding: "20px 22px",
  display: "flex",
  flexDirection: "column",
  gap: "12px",
};

const matchHeader = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "flex-start",
  gap: "10px",
};

const matchTitle = {
  fontSize: "15px",
  fontWeight: "700",
  color: "#0F172A",
};

const matchSub = {
  fontSize: "12px",
  color: "#64748B",
  marginTop: "2px",
};

const matchPctBadge = (pct) => ({
  fontSize: "12px",
  fontWeight: "800",
  padding: "3px 10px",
  borderRadius: "9999px",
  background: pct >= 70 ? "#ECFDF5" : pct >= 40 ? "#FFFBEB" : "#FEF2F2",
  color: pct >= 70 ? "#059669" : pct >= 40 ? "#D97706" : "#DC2626",
  border: `1px solid ${pct >= 70 ? "#A7F3D0" : pct >= 40 ? "#FDE68A" : "#FECACA"}`,
  whiteSpace: "nowrap",
});

const matchBarBg = {
  width: "100%",
  height: "7px",
  background: "rgba(226, 232, 240, 0.8)",
  borderRadius: "9999px",
  overflow: "hidden",
};

const matchBarFill = (pct) => ({
  width: `${pct}%`,
  height: "100%",
  background: pct >= 70 ? "#10B981" : pct >= 40 ? "#F59E0B" : "#4F46E5",
  borderRadius: "9999px",
  transition: "width 0.8s cubic-bezier(0.16, 1, 0.3, 1)",
});

const matchSplitRow = {
  display: "flex",
  justifyContent: "space-between",
  flexWrap: "wrap",
  gap: "6px",
};

const categoriesWrapper = {
  padding: "22px",
  display: "flex",
  flexDirection: "column",
  gap: "18px",
};

const clusterHeader = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  gap: "10px",
};

const clusterTitle = {
  fontSize: "15px",
  fontWeight: "700",
  color: "#0F172A",
};

const categoriesList = {
  display: "flex",
  flexDirection: "column",
  gap: "14px",
  maxHeight: "400px",
  overflowY: "auto",
  paddingRight: "6px",
};

const categoryBlock = {
  display: "flex",
  flexDirection: "column",
  gap: "6px",
};

const categoryName = {
  fontSize: "11.5px",
  fontWeight: "700",
  color: "#64748B",
  textTransform: "uppercase",
  letterSpacing: "0.05em",
};

const tagCluster = {
  display: "flex",
  flexWrap: "wrap",
  gap: "6px",
};

const tagMastered = {
  padding: "5px 11px",
  background: "#ECFDF5",
  color: "#059669",
  border: "1px solid #A7F3D0",
  borderRadius: "9999px",
  fontSize: "12px",
  fontWeight: "600",
};

const tagMissing = {
  padding: "5px 11px",
  background: "rgba(255, 255, 255, 0.85)",
  color: "#1E293B",
  border: "1px solid rgba(226, 232, 240, 0.9)",
  borderRadius: "9999px",
  fontSize: "12px",
  fontWeight: "500",
};

const companySyncBox = {
  display: "flex",
  gap: "8px",
  paddingTop: "14px",
  borderTop: "1px solid rgba(226, 232, 240, 0.8)",
  alignItems: "center",
  flexWrap: "wrap",
};

const companyInput = {
  flex: 1,
  minWidth: "180px",
  padding: "9px 12px",
  borderRadius: "10px",
  border: "1px solid rgba(226, 232, 240, 0.8)",
  background: "rgba(255, 255, 255, 0.85)",
  fontSize: "13px",
  color: "#0F172A",
  outline: "none",
};

const emptyPreviewCard = {
  padding: "50px 20px",
  textAlign: "center",
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
};

const emptyIcon = {
  fontSize: "40px",
  marginBottom: "12px",
};

const emptyTitle = {
  fontSize: "16px",
  fontWeight: "700",
  color: "#0F172A",
  marginBottom: "4px",
};

const emptyDesc = {
  fontSize: "13px",
  color: "#64748B",
  maxWidth: "340px",
  lineHeight: "1.5",
};

const spinner = {
  display: "inline-block",
  width: "14px",
  height: "14px",
  border: "2px solid rgba(255, 255, 255, 0.3)",
  borderTopColor: "#FFFFFF",
  borderRadius: "50%",
  animation: "spin 0.6s linear infinite",
};
