import { useState, useMemo } from "react";
import { getData, saveData } from "../utils/storage";
import { useNavigate } from "react-router-dom";

export default function CompanyTracker() {
  const [companies, setCompanies] = useState(() => getData("companyTrackers") || {});
  const [newCompany, setNewCompany] = useState("");
  const [newRole, setNewRole] = useState("");
  const [selectedCompany, setSelectedCompany] = useState(null);
  const [skills] = useState(() => getData("skillTracker") || []);
  const [customSkillInput, setCustomSkillInput] = useState("");
  const navigate = useNavigate();

  const addCompany = () => {
    if (!newCompany.trim() || !newRole.trim()) return;

    const companyKey = `${newCompany.trim()}-${Date.now()}`;
    const updatedCompanies = {
      [companyKey]: {
        name: newCompany.trim(),
        role: newRole.trim(),
        skills: [],
        addedDate: new Date().toISOString(),
      },
      ...companies,
    };

    setCompanies(updatedCompanies);
    saveData("companyTrackers", updatedCompanies);
    setNewCompany("");
    setNewRole("");
  };

  const addSkillToCompany = (companyKey, skillName) => {
    if (!skillName || typeof skillName !== "string" || !skillName.trim()) return;
    if (!companies[companyKey] || typeof companies[companyKey] !== "object") return;
    const cleanName = skillName.trim();
    const existingCompany = companies[companyKey];
    const currentSkills = Array.isArray(existingCompany.skills)
      ? existingCompany.skills.filter((s) => typeof s === "string")
      : [];

    if (!currentSkills.some((s) => s.toLowerCase() === cleanName.toLowerCase())) {
      const updatedCompanies = {
        ...companies,
        [companyKey]: {
          ...existingCompany,
          skills: [...currentSkills, cleanName],
        },
      };
      setCompanies(updatedCompanies);
      saveData("companyTrackers", updatedCompanies);

      // Sync to global tracker safely
      const globalSkills = getData("skillTracker") || [];
      const existsGlobally = globalSkills.some((s) => {
        const name = typeof s === "string" ? s : s?.name;
        return typeof name === "string" && name.toLowerCase() === cleanName.toLowerCase();
      });
      if (!existsGlobally) {
        saveData("skillTracker", [...globalSkills, { name: cleanName, learned: false }]);
      }
    }
    setCustomSkillInput("");
  };

  const removeSkillFromCompany = (companyKey, skillName) => {
    if (!companies[companyKey] || typeof companies[companyKey] !== "object") return;
    const existingCompany = companies[companyKey];
    const currentSkills = Array.isArray(existingCompany.skills)
      ? existingCompany.skills.filter((s) => typeof s === "string")
      : [];
    const updatedCompanies = {
      ...companies,
      [companyKey]: {
        ...existingCompany,
        skills: currentSkills.filter((s) => s !== skillName),
      },
    };
    setCompanies(updatedCompanies);
    saveData("companyTrackers", updatedCompanies);
  };

  const deleteCompany = (companyKey) => {
    if (!window.confirm("Remove this company from your tracker?")) return;
    const updatedCompanies = { ...companies };
    delete updatedCompanies[companyKey];
    setCompanies(updatedCompanies);
    saveData("companyTrackers", updatedCompanies);
    if (selectedCompany === companyKey) setSelectedCompany(null);
  };

  const calculateReadiness = (companySkills) => {
    if (!Array.isArray(companySkills) || companySkills.length === 0) return 0;
    const validSkills = companySkills.filter((name) => typeof name === "string" && name.trim());
    if (validSkills.length === 0) return 0;
    const learnedSkills = validSkills.filter((name) => {
      const s = skills.find((obj) => {
        const skillName = typeof obj === "string" ? obj : obj?.name;
        return typeof skillName === "string" && skillName.toLowerCase() === name.toLowerCase();
      });
      return Boolean(s && typeof s === "object" && s.learned);
    });
    return Math.round((learnedSkills.length / validSkills.length) * 100);
  };

  const getStatusBadge = (ready) => {
    if (ready >= 75) {
      return { label: "Interview Ready", color: "#059669", bg: "#ECFDF5", border: "#A7F3D0" };
    }
    if (ready >= 40) {
      return { label: "Developing", color: "#D97706", bg: "#FFFBEB", border: "#FDE68A" };
    }
    return { label: "High Skill Gap", color: "#DC2626", bg: "#FEF2F2", border: "#FECACA" };
  };

  return (
    <div className="animate-fade-in" style={containerLayout}>
      {/* Header */}
      <header className="responsive-header-row">
        <div>
          <div style={tagBadge}>Application Intelligence</div>
          <h1 style={titleStyle}>Target Enterprise Tracker</h1>
          <p style={subtitleStyle}>
            Map target employers, track required competencies, and measure placement readiness company by company.
          </p>
        </div>

        <div className="responsive-action-group">
          <button className="btn-secondary" onClick={() => navigate("/analyzer")}>
            Analyze JD 🔍
          </button>
          <button className="btn-primary" onClick={() => navigate("/jobs")}>
            Explore Jobs 💼
          </button>
        </div>
      </header>

      {/* Add Company Control Card */}
      <section className="glass-card responsive-card-pad" style={controlCard}>
        <div style={controlTitle}>+ Add Target Company</div>
        <div style={inputRow}>
          <div style={inputGroup}>
            <label style={labelStyle}>Company Name</label>
            <input
              style={inputStyle}
              placeholder="e.g. Google, Stripe, Microsoft"
              value={newCompany}
              onChange={(e) => setNewCompany(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addCompany()}
            />
          </div>
          <div style={inputGroup}>
            <label style={labelStyle}>Target Role</label>
            <input
              style={inputStyle}
              placeholder="e.g. Frontend Engineer, SWE Intern"
              value={newRole}
              onChange={(e) => setNewRole(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addCompany()}
            />
          </div>
          <button className="btn-primary" style={{ padding: "12px 24px", height: "46px" }} onClick={addCompany}>
            Add Company
          </button>
        </div>
      </section>

      {/* Grid of Company Cards */}
      <div className="companies-responsive-grid">
        {Object.keys(companies).length === 0 ? (
          <div className="glass-card" style={emptyState}>
            <div style={{ fontSize: "42px", marginBottom: "12px" }}>🏢</div>
            <h3 style={{ fontSize: "17px", fontWeight: "700", color: "#0F172A", marginBottom: "6px" }}>
              No target companies added
            </h3>
            <p style={{ fontSize: "13.5px", color: "#64748B", maxWidth: "400px" }}>
              Add a target employer above or use the JD Analyzer to import companies along with their required tech stack.
            </p>
          </div>
        ) : (
          Object.entries(companies).map(([key, comp]) => {
            const safeComp = comp && typeof comp === "object" ? comp : {};
            const safeName =
              typeof safeComp.name === "string" && safeComp.name.trim()
                ? safeComp.name.trim()
                : key;
            const safeRole =
              typeof safeComp.role === "string" && safeComp.role.trim()
                ? safeComp.role.trim()
                : "Target Role";
            const companySkills = Array.isArray(safeComp.skills) ? safeComp.skills : [];
            const readiness = calculateReadiness(companySkills);
            const status = getStatusBadge(readiness);
            const isExpanded = selectedCompany === key;

            return (
              <div key={key} className="glass-card" style={companyCard(isExpanded)}>
                {/* Top Card Row */}
                <div style={cardTopRow}>
                  <div style={companyIdentity}>
                    <div style={companyAvatar}>{(safeName || "?").charAt(0).toUpperCase()}</div>
                    <div>
                      <h3 style={companyNameStyle}>{safeName}</h3>
                      <p style={companyRole}>{safeRole}</p>
                    </div>
                  </div>

                  {/* Readiness Circle Badge */}
                  <div style={readinessBadge(status.color, status.bg, status.border)}>
                    {readiness}%
                  </div>
                </div>

                {/* Progress Bar & Status */}
                <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                  <div style={progressBarBg}>
                    <div style={progressBarFill(readiness, status.color)}></div>
                  </div>
                  <div style={statusMetaRow}>
                    <span style={{ fontSize: "11px", fontWeight: "700", color: status.color, background: status.bg, border: `1px solid ${status.border}`, padding: "2px 8px", borderRadius: "9999px" }}>
                      {status.label}
                    </span>
                    <span style={skillCountText}>
                      {companySkills.length} skills tracked
                    </span>
                  </div>
                </div>

                {/* Card Actions */}
                <div style={cardActionRow}>
                  <button
                    onClick={() => setSelectedCompany(isExpanded ? null : key)}
                    style={isExpanded ? hideBtn : manageBtn}
                  >
                    {isExpanded ? "Collapse Details" : "Manage Requirements"}
                  </button>
                  <button
                    onClick={() => deleteCompany(key)}
                    style={deleteIconBtn}
                    title="Delete company tracker"
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <polyline points="3 6 5 6 21 6"></polyline>
                      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                    </svg>
                  </button>
                </div>

                {/* Expanded Skill Management Drawer */}
                {isExpanded && (
                  <div style={expandedDrawer}>
                    <h4 style={drawerTitle}>Required Competencies</h4>

                    {/* Skill Tag Cloud */}
                    {companySkills.length === 0 ? (
                      <p style={{ fontSize: "12.5px", color: "#94A3B8" }}>
                        No skills attached yet. Add from your tracker below or type custom skills.
                      </p>
                    ) : (
                      <div style={skillTagCloud}>
                        {companySkills
                          .filter((skName) => typeof skName === "string" && skName.trim())
                          .map((skName) => {
                            const sObj = skills.find((s) => {
                              const name = typeof s === "string" ? s : s?.name;
                              return typeof name === "string" && name.toLowerCase() === skName.toLowerCase();
                            });
                            const isLearned = Boolean(sObj && typeof sObj === "object" && sObj.learned);

                          return (
                            <span key={skName} style={isLearned ? tagLearned : tagUnlearned}>
                              {isLearned ? "✓ " : "• "}
                              {skName}
                              <button
                                onClick={() => removeSkillFromCompany(key, skName)}
                                style={removeTagBtn}
                                title="Remove requirement"
                              >
                                ×
                              </button>
                            </span>
                          );
                        })}
                      </div>
                    )}

                    {/* Add Custom / Quick Skill Row */}
                    <div style={addSkillInputRow}>
                      <input
                        type="text"
                        placeholder="Add required skill (e.g. Redis, GraphQL)..."
                        value={customSkillInput}
                        onChange={(e) => setCustomSkillInput(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && addSkillToCompany(key, customSkillInput)}
                        style={smallInput}
                      />
                      <button
                        onClick={() => addSkillToCompany(key, customSkillInput)}
                        className="btn-secondary"
                        style={{ padding: "6px 14px", fontSize: "12px", whiteSpace: "nowrap" }}
                      >
                        + Add
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

// Minimalist Light Glass Styles
const containerLayout = {
  display: "flex",
  flexDirection: "column",
  gap: "28px",
};

const headerStyle = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "flex-end",
  flexWrap: "wrap",
  gap: "20px",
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
  maxWidth: "600px",
  lineHeight: "1.55",
};

const headerActions = {
  display: "flex",
  gap: "10px",
};

const controlCard = {
  padding: "24px 26px",
  display: "flex",
  flexDirection: "column",
  gap: "16px",
};

const controlTitle = {
  fontSize: "14px",
  fontWeight: "700",
  color: "#0F172A",
  letterSpacing: "0.02em",
};

const inputRow = {
  display: "flex",
  gap: "16px",
  alignItems: "flex-end",
  flexWrap: "wrap",
};

const inputGroup = {
  flex: 1,
  minWidth: "220px",
  display: "flex",
  flexDirection: "column",
  gap: "6px",
};

const labelStyle = {
  fontSize: "12px",
  fontWeight: "700",
  color: "#64748B",
  textTransform: "uppercase",
  letterSpacing: "0.04em",
};

const inputStyle = {
  padding: "11px 16px",
  borderRadius: "12px",
  background: "rgba(255, 255, 255, 0.85)",
  border: "1px solid rgba(226, 232, 240, 0.85)",
  color: "#0F172A",
  fontSize: "14px",
  outline: "none",
};

const companiesGrid = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fill, minmax(340px, 1fr))",
  gap: "22px",
  alignItems: "start",
};

const companyCard = (expanded) => ({
  padding: "22px 24px",
  display: "flex",
  flexDirection: "column",
  gap: "16px",
  background: "rgba(255, 255, 255, 0.8)",
});

const cardTopRow = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
};

const companyIdentity = {
  display: "flex",
  alignItems: "center",
  gap: "12px",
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

const companyNameStyle = {
  fontSize: "17px",
  fontWeight: "700",
  color: "#0F172A",
};

const companyRole = {
  fontSize: "13px",
  color: "#64748B",
};

const readinessBadge = (color, bg, border) => ({
  fontSize: "14px",
  fontWeight: "800",
  padding: "6px 12px",
  borderRadius: "9999px",
  color: color,
  background: bg,
  border: `1px solid ${border}`,
});

const progressBarBg = {
  width: "100%",
  height: "6px",
  background: "rgba(226, 232, 240, 0.8)",
  borderRadius: "9999px",
  overflow: "hidden",
};

const progressBarFill = (pct, color) => ({
  width: `${pct}%`,
  height: "100%",
  background: color,
  borderRadius: "9999px",
  transition: "width 0.8s cubic-bezier(0.16, 1, 0.3, 1)",
});

const statusMetaRow = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
};

const skillCountText = {
  fontSize: "12px",
  color: "#94A3B8",
};

const cardActionRow = {
  display: "flex",
  gap: "8px",
  alignItems: "center",
};

const manageBtn = {
  flex: 1,
  padding: "8px 14px",
  borderRadius: "10px",
  background: "rgba(241, 245, 249, 0.9)",
  color: "#334155",
  border: "1px solid rgba(226, 232, 240, 0.8)",
  fontSize: "12.5px",
  fontWeight: "600",
  cursor: "pointer",
  transition: "all 0.2s ease",
};

const hideBtn = {
  ...manageBtn,
  background: "rgba(79, 70, 229, 0.08)",
  color: "#4F46E5",
  border: "1px solid rgba(199, 210, 254, 0.9)",
};

const deleteIconBtn = {
  width: "34px",
  height: "34px",
  borderRadius: "10px",
  background: "rgba(254, 242, 242, 0.8)",
  border: "1px solid rgba(254, 202, 202, 0.8)",
  color: "#DC2626",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  cursor: "pointer",
  transition: "all 0.2s ease",
};

const expandedDrawer = {
  display: "flex",
  flexDirection: "column",
  gap: "12px",
  paddingTop: "16px",
  borderTop: "1px solid rgba(226, 232, 240, 0.8)",
};

const drawerTitle = {
  fontSize: "12.5px",
  fontWeight: "700",
  color: "#64748B",
  textTransform: "uppercase",
  letterSpacing: "0.04em",
};

const skillTagCloud = {
  display: "flex",
  flexWrap: "wrap",
  gap: "6px",
};

const tagLearned = {
  display: "inline-flex",
  alignItems: "center",
  gap: "6px",
  padding: "4px 10px",
  background: "#ECFDF5",
  color: "#059669",
  border: "1px solid #A7F3D0",
  borderRadius: "9999px",
  fontSize: "12px",
  fontWeight: "600",
};

const tagUnlearned = {
  display: "inline-flex",
  alignItems: "center",
  gap: "6px",
  padding: "4px 10px",
  background: "rgba(241, 245, 249, 0.9)",
  color: "#475569",
  border: "1px solid rgba(226, 232, 240, 0.9)",
  borderRadius: "9999px",
  fontSize: "12px",
  fontWeight: "500",
};

const removeTagBtn = {
  background: "none",
  border: "none",
  color: "#94A3B8",
  cursor: "pointer",
  fontSize: "14px",
  lineHeight: 1,
  padding: "0 2px",
};

const addSkillInputRow = {
  display: "flex",
  gap: "8px",
  marginTop: "4px",
};

const smallInput = {
  flex: 1,
  padding: "7px 12px",
  borderRadius: "8px",
  border: "1px solid rgba(226, 232, 240, 0.85)",
  background: "rgba(255, 255, 255, 0.9)",
  fontSize: "12.5px",
  outline: "none",
};

const emptyState = {
  gridColumn: "1 / -1",
  textAlign: "center",
  padding: "60px 20px",
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
};
