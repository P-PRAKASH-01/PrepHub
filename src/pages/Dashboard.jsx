import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { getData } from "../utils/storage";

export default function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [skills, setSkills] = useState([]);
  const [companies, setCompanies] = useState({});
  const [savedJobs, setSavedJobs] = useState([]);

  useEffect(() => {
    const storedSkills = getData("skillTracker") || [];
    const normalizedSkills = storedSkills.map((s) =>
      typeof s === "string" ? { name: s, learned: false } : s
    );
    setSkills(normalizedSkills);

    const storedCompanies = getData("companyTrackers") || {};
    setCompanies(storedCompanies);

    const storedJobs = getData("savedJobs") || [];
    setSavedJobs(storedJobs);
  }, []);

  const totalSkills = skills.length;
  const learnedSkills = skills.filter((s) => s.learned).length;
  const missingSkills = skills.filter((s) => !s.learned);
  const readinessScore = totalSkills > 0 ? Math.round((learnedSkills / totalSkills) * 100) : 0;

  const companyList = Object.entries(companies).map(([key, data]) => {
    const safeData = data && typeof data === "object" ? data : {};
    const compSkills = Array.isArray(safeData.skills) ? safeData.skills : [];
    const safeName =
      typeof safeData.name === "string" && safeData.name.trim()
        ? safeData.name.trim()
        : key;
    const safeRole =
      typeof safeData.role === "string" && safeData.role.trim()
        ? safeData.role.trim()
        : "Target Role";
    const matched = compSkills.filter((sk) =>
      typeof sk === "string" &&
      skills.some((s) => s.name.toLowerCase() === sk.toLowerCase() && s.learned)
    ).length;
    const compReadiness = compSkills.length > 0 ? Math.round((matched / compSkills.length) * 100) : 0;
    return {
      key,
      name: safeName,
      role: safeRole,
      skillsCount: compSkills.length,
      matchedCount: matched,
      readiness: compReadiness,
    };
  });

  const firstName = user?.displayName ? user.displayName.split(" ")[0] : "Scholar";

  return (
    <div className="animate-fade-in" style={pageWrapper}>
      {/* Hero Welcome Banner */}
      <header className="responsive-header-row">
        <div>
          <div style={taglineBadge}>
            <span style={pulsingDot}></span>
            Career Preparation Intelligence
          </div>
          <h1 style={heroGreeting}>
            Welcome back, <span className="accent-text-gradient">{firstName}</span>
          </h1>
          <p style={heroSub}>
            Here is your preparation trajectory. Track your skill gaps, monitor target companies, and accelerate your internship readiness.
          </p>
        </div>

        <div className="responsive-action-group">
          <button onClick={() => navigate("/analyzer")} className="btn-primary">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
              <polyline points="14 2 14 8 20 8"></polyline>
              <line x1="16" y1="13" x2="8" y2="13"></line>
              <line x1="16" y1="17" x2="8" y2="17"></line>
              <polyline points="10 9 9 9 8 9"></polyline>
            </svg>
            Analyze New JD
          </button>
          <button onClick={() => navigate("/jobs")} className="btn-secondary">
            Browse Jobs
          </button>
        </div>
      </header>

      {/* KPI Metric Bento Cards */}
      <section className="kpi-responsive-grid">
        {/* Metric 1: Readiness Score */}
        <div className="glass-card responsive-card-pad" style={kpiCard}>
          <div style={kpiTop}>
            <span style={kpiLabel}>Overall Readiness</span>
            <span className="badge-mint">{readinessScore}% Ready</span>
          </div>
          <div style={kpiValueGroup}>
            <span style={kpiNumber}>{readinessScore}</span>
            <span style={kpiUnit}>%</span>
          </div>
          <div style={progressBarBg}>
            <div style={progressBarFill(readinessScore, "#10B981")}></div>
          </div>
          <span style={kpiSubtext}>{learnedSkills} of {totalSkills} skills mastered</span>
        </div>

        {/* Metric 2: Skills in Flight */}
        <div className="glass-card responsive-card-pad" style={kpiCard} onClick={() => navigate("/skills")}>
          <div style={kpiTop}>
            <span style={kpiLabel}>Tracked Skills</span>
            <span className="badge-neutral">{totalSkills} Total</span>
          </div>
          <div style={kpiValueGroup}>
            <span style={kpiNumber}>{totalSkills}</span>
          </div>
          <div style={skillStatSplit}>
            <span style={{ color: "#059669", fontWeight: "600", fontSize: "13px" }}>✓ {learnedSkills} Mastered</span>
            <span style={{ color: "#D97706", fontWeight: "600", fontSize: "13px" }}>⏳ {missingSkills.length} Pending</span>
          </div>
          <span style={kpiSubtext}>Manage your competency list →</span>
        </div>

        {/* Metric 3: Target Companies */}
        <div className="glass-card responsive-card-pad" style={kpiCard} onClick={() => navigate("/companies")}>
          <div style={kpiTop}>
            <span style={kpiLabel}>Target Companies</span>
            <span className="badge-neutral">{companyList.length} Active</span>
          </div>
          <div style={kpiValueGroup}>
            <span style={kpiNumber}>{companyList.length}</span>
          </div>
          <div style={progressBarBg}>
            <div style={progressBarFill(
              companyList.length > 0
                ? Math.round(companyList.reduce((acc, c) => acc + c.readiness, 0) / companyList.length)
                : 0,
              "#4F46E5"
            )}></div>
          </div>
          <span style={kpiSubtext}>Company-specific prep lists →</span>
        </div>

        {/* Metric 4: Saved Opportunities */}
        <div className="glass-card responsive-card-pad" style={kpiCard} onClick={() => navigate("/jobs")}>
          <div style={kpiTop}>
            <span style={kpiLabel}>Saved Jobs</span>
            <span className="badge-neutral">{savedJobs.length} Bookmarked</span>
          </div>
          <div style={kpiValueGroup}>
            <span style={kpiNumber}>{savedJobs.length}</span>
          </div>
          <div style={{ height: "6px" }}></div>
          <span style={kpiSubtext}>Explore & apply from your board →</span>
        </div>
      </section>

      {/* Main Bento Core: 2-Column Responsive Layout */}
      <section className="bento-main-grid">
        {/* Left Column: Target Companies Readiness & Fast Tools */}
        <div style={columnFlex}>
          {/* Target Companies Overview */}
          <div className="glass-card responsive-card-pad" style={sectionCard}>
            <div style={cardHeaderRow}>
              <div>
                <h3 style={cardTitle}>Target Company Readiness</h3>
                <p style={cardSubtitle}>Skill alignment with your target employers</p>
              </div>
              <button onClick={() => navigate("/companies")} className="btn-secondary" style={{ padding: "6px 14px", fontSize: "12.5px" }}>
                + Add Company
              </button>
            </div>

            {companyList.length === 0 ? (
              <div style={emptyBox}>
                <div style={emptyIcon}>🏢</div>
                <h4 style={emptyTitle}>No target companies added yet</h4>
                <p style={emptyDesc}>Track companies like Google, Microsoft, or startups to measure your exact role readiness.</p>
                <button onClick={() => navigate("/companies")} className="btn-primary" style={{ marginTop: "12px", fontSize: "13px" }}>
                  Add Your First Company
                </button>
              </div>
            ) : (
              <div style={companyListWrapper}>
                {companyList.slice(0, 4).map((comp) => (
                  <div key={comp.key} style={companyItemRow} onClick={() => navigate("/companies")}>
                    <div style={compAvatar}>{(comp.name || "?").charAt(0).toUpperCase()}</div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={compTitleRow}>
                        <span style={compName}>{comp.name}</span>
                        <span style={compRoleBadge}>{comp.role}</span>
                      </div>
                      <div style={compProgressRow}>
                        <div style={progressBarBg}>
                          <div style={progressBarFill(comp.readiness, comp.readiness >= 75 ? "#10B981" : comp.readiness >= 40 ? "#F59E0B" : "#4F46E5")}></div>
                        </div>
                        <span style={compPctText}>{comp.readiness}%</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Quick Action Bento Launchpads */}
          <div className="launchpad-responsive-grid">
            <div className="glass-card responsive-card-pad" style={launchpadCard} onClick={() => navigate("/analyzer")}>
              <div style={launchpadIconBg}>⚡</div>
              <div>
                <h4 style={launchpadTitle}>Job Description Analyzer</h4>
                <p style={launchpadDesc}>Paste any job posting to extract categorized technical and soft skills with AI.</p>
              </div>
              <span style={launchpadArrow}>→</span>
            </div>

            <div className="glass-card responsive-card-pad" style={launchpadCard} onClick={() => navigate("/resources")}>
              <div style={{ ...launchpadIconBg, background: "rgba(16, 185, 129, 0.1)", color: "#059669" }}>📚</div>
              <div>
                <h4 style={launchpadTitle}>Study Resources</h4>
                <p style={launchpadDesc}>Curated courses, official docs, and videos tailored for your missing skills.</p>
              </div>
              <span style={launchpadArrow}>→</span>
            </div>
          </div>
        </div>

        {/* Right Column: Priority Skill Gaps & Prep Checklist */}
        <div style={columnFlex}>
          {/* Priority Skill Gaps */}
          <div className="glass-card responsive-card-pad" style={sectionCard}>
            <div style={cardHeaderRow}>
              <div>
                <h3 style={cardTitle}>Priority Skill Gaps</h3>
                <p style={cardSubtitle}>Skills to master next</p>
              </div>
              <button onClick={() => navigate("/skills")} className="btn-secondary" style={{ padding: "6px 14px", fontSize: "12.5px" }}>
                View All
              </button>
            </div>

            {missingSkills.length === 0 ? (
              <div style={emptyBox}>
                <div style={emptyIcon}>🎉</div>
                <h4 style={emptyTitle}>All skills mastered!</h4>
                <p style={emptyDesc}>You have no pending skills on your radar. Analyze a new job description to find more requirements.</p>
              </div>
            ) : (
              <div style={skillGapsList}>
                {missingSkills.slice(0, 6).map((skill) => (
                  <div key={skill.name} style={skillGapItem}>
                    <span style={skillGapName}>{skill.name}</span>
                    <button
                      onClick={() => navigate("/resources")}
                      style={studyBtn}
                      title="Find study materials"
                    >
                      Study →
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Daily Interview Prep Pro Tip */}
          <div className="glass-card responsive-card-pad" style={tipCard}>
            <div style={tipHeader}>
              <span style={tipBadge}>PRO TIP</span>
              <span style={{ fontSize: "12px", color: "#64748B" }}>Interview Strategy</span>
            </div>
            <p style={tipText}>
              "When solving coding or architecture interview challenges, articulate your thought process out loud before writing any code. Interviewers evaluate communication and edge-case awareness as much as syntax."
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}

// Minimalist Light Glass Styling
const pageWrapper = {
  display: "flex",
  flexDirection: "column",
  gap: "28px",
};

const taglineBadge = {
  display: "inline-flex",
  alignItems: "center",
  gap: "8px",
  background: "rgba(79, 70, 229, 0.08)",
  color: "#4F46E5",
  fontSize: "12px",
  fontWeight: "700",
  padding: "4px 12px",
  borderRadius: "9999px",
  marginBottom: "10px",
  letterSpacing: "0.02em",
};

const pulsingDot = {
  width: "7px",
  height: "7px",
  borderRadius: "50%",
  background: "#4F46E5",
  boxShadow: "0 0 8px rgba(79, 70, 229, 0.6)",
};

const heroGreeting = {
  fontSize: "clamp(1.85rem, 4vw, 2.75rem)",
  fontWeight: "800",
  color: "#0F172A",
  letterSpacing: "-0.03em",
  lineHeight: "1.15",
  marginBottom: "8px",
};

const heroSub = {
  fontSize: "14.5px",
  color: "#64748B",
  maxWidth: "600px",
  lineHeight: "1.55",
};

const kpiCard = {
  padding: "20px 22px",
  display: "flex",
  flexDirection: "column",
  gap: "8px",
  cursor: "pointer",
};

const kpiTop = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
};

const kpiLabel = {
  fontSize: "12px",
  fontWeight: "700",
  color: "#64748B",
  textTransform: "uppercase",
  letterSpacing: "0.04em",
};

const kpiValueGroup = {
  display: "flex",
  alignItems: "baseline",
  gap: "3px",
  margin: "4px 0",
};

const kpiNumber = {
  fontSize: "32px",
  fontWeight: "800",
  color: "#0F172A",
  lineHeight: "1",
  letterSpacing: "-0.03em",
};

const kpiUnit = {
  fontSize: "18px",
  fontWeight: "700",
  color: "#94A3B8",
};

const progressBarBg = {
  width: "100%",
  height: "6px",
  background: "rgba(226, 232, 240, 0.8)",
  borderRadius: "9999px",
  overflow: "hidden",
};

const progressBarFill = (pct, color = "#4F46E5") => ({
  width: `${Math.min(pct, 100)}%`,
  height: "100%",
  background: color,
  borderRadius: "9999px",
  transition: "width 0.8s cubic-bezier(0.16, 1, 0.3, 1)",
});

const kpiSubtext = {
  fontSize: "12px",
  color: "#94A3B8",
  fontWeight: "500",
};

const skillStatSplit = {
  display: "flex",
  gap: "14px",
  flexWrap: "wrap",
};

const columnFlex = {
  display: "flex",
  flexDirection: "column",
  gap: "20px",
};

const sectionCard = {
  padding: "24px",
  display: "flex",
  flexDirection: "column",
  gap: "18px",
};

const cardHeaderRow = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "flex-start",
  flexWrap: "wrap",
  gap: "10px",
};

const cardTitle = {
  fontSize: "17px",
  fontWeight: "700",
  color: "#0F172A",
  letterSpacing: "-0.02em",
};

const cardSubtitle = {
  fontSize: "13px",
  color: "#64748B",
  marginTop: "2px",
};

const emptyBox = {
  textAlign: "center",
  padding: "36px 16px",
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
};

const emptyIcon = {
  fontSize: "36px",
  marginBottom: "10px",
};

const emptyTitle = {
  fontSize: "15px",
  fontWeight: "700",
  color: "#1E293B",
  marginBottom: "4px",
};

const emptyDesc = {
  fontSize: "13px",
  color: "#64748B",
  maxWidth: "340px",
  lineHeight: "1.5",
};

const companyListWrapper = {
  display: "flex",
  flexDirection: "column",
  gap: "10px",
};

const companyItemRow = {
  display: "flex",
  alignItems: "center",
  gap: "12px",
  padding: "12px 14px",
  borderRadius: "14px",
  background: "rgba(255, 255, 255, 0.65)",
  border: "1px solid rgba(226, 232, 240, 0.8)",
  cursor: "pointer",
  transition: "all 0.2s ease",
};

const compAvatar = {
  width: "36px",
  height: "36px",
  borderRadius: "10px",
  background: "linear-gradient(135deg, #EEF2FF 0%, #E0E7FF 100%)",
  border: "1px solid rgba(199, 210, 254, 0.6)",
  color: "#4F46E5",
  fontSize: "15px",
  fontWeight: "800",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  flexShrink: 0,
};

const compTitleRow = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  marginBottom: "4px",
  gap: "8px",
};

const compName = {
  fontSize: "14px",
  fontWeight: "700",
  color: "#0F172A",
  whiteSpace: "nowrap",
  overflow: "hidden",
  textOverflow: "ellipsis",
};

const compRoleBadge = {
  fontSize: "11px",
  fontWeight: "600",
  color: "#64748B",
  background: "rgba(241, 245, 249, 0.9)",
  padding: "2px 7px",
  borderRadius: "6px",
  whiteSpace: "nowrap",
};

const compProgressRow = {
  display: "flex",
  alignItems: "center",
  gap: "10px",
};

const compPctText = {
  fontSize: "11.5px",
  fontWeight: "700",
  color: "#0F172A",
  minWidth: "28px",
  textAlign: "right",
};

const launchpadCard = {
  padding: "18px 20px",
  display: "flex",
  alignItems: "flex-start",
  gap: "12px",
  cursor: "pointer",
  position: "relative",
};

const launchpadIconBg = {
  width: "38px",
  height: "38px",
  borderRadius: "10px",
  background: "rgba(79, 70, 229, 0.1)",
  color: "#4F46E5",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  fontSize: "17px",
  flexShrink: 0,
};

const launchpadTitle = {
  fontSize: "13.5px",
  fontWeight: "700",
  color: "#0F172A",
  marginBottom: "3px",
};

const launchpadDesc = {
  fontSize: "12px",
  color: "#64748B",
  lineHeight: "1.45",
  paddingRight: "16px",
};

const launchpadArrow = {
  position: "absolute",
  top: "16px",
  right: "14px",
  color: "#94A3B8",
  fontSize: "15px",
  fontWeight: "700",
};

const skillGapsList = {
  display: "flex",
  flexDirection: "column",
  gap: "8px",
};

const skillGapItem = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  padding: "10px 14px",
  borderRadius: "12px",
  background: "rgba(255, 255, 255, 0.65)",
  border: "1px solid rgba(226, 232, 240, 0.7)",
  gap: "8px",
};

const skillGapName = {
  fontSize: "13px",
  fontWeight: "600",
  color: "#1E293B",
};

const studyBtn = {
  background: "rgba(79, 70, 229, 0.08)",
  color: "#4F46E5",
  border: "none",
  borderRadius: "8px",
  padding: "4px 10px",
  fontSize: "11px",
  fontWeight: "700",
  cursor: "pointer",
  whiteSpace: "nowrap",
};

const tipCard = {
  padding: "20px 22px",
  background: "linear-gradient(135deg, rgba(238, 242, 255, 0.7) 0%, rgba(255, 255, 255, 0.8) 100%)",
  border: "1px solid rgba(199, 210, 254, 0.7)",
  display: "flex",
  flexDirection: "column",
  gap: "8px",
};

const tipHeader = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
};

const tipBadge = {
  fontSize: "10px",
  fontWeight: "800",
  background: "#4F46E5",
  color: "#FFFFFF",
  padding: "2px 7px",
  borderRadius: "6px",
  letterSpacing: "0.05em",
};

const tipText = {
  fontSize: "12.5px",
  color: "#334155",
  lineHeight: "1.55",
  fontStyle: "italic",
};
