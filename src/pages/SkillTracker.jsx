import { useState, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { getData, saveData } from "../utils/storage";

export default function SkillTracker() {
  const navigate = useNavigate();
  const [skills, setSkills] = useState(() => {
    const storedSkills = getData("skillTracker") || [];
    return storedSkills.map((skill) =>
      typeof skill === "string" ? { name: skill, learned: false } : skill
    );
  });
  const [newSkill, setNewSkill] = useState("");
  const [filter, setFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");

  const addSkill = () => {
    if (!newSkill.trim()) return;
    const skillExists = skills.some(
      (skill) => skill.name.toLowerCase() === newSkill.trim().toLowerCase()
    );
    if (skillExists) return;

    const updatedSkills = [{ name: newSkill.trim(), learned: false }, ...skills];
    setSkills(updatedSkills);
    saveData("skillTracker", updatedSkills);
    setNewSkill("");
  };

  const toggleSkill = (skillName) => {
    const updatedSkills = skills.map((skill) =>
      skill.name === skillName ? { ...skill, learned: !skill.learned } : skill
    );
    setSkills(updatedSkills);
    saveData("skillTracker", updatedSkills);
  };

  const deleteSkill = (skillName) => {
    const updatedSkills = skills.filter((skill) => skill.name !== skillName);
    setSkills(updatedSkills);
    saveData("skillTracker", updatedSkills);
  };

  const learnedCount = skills.filter((skill) => skill.learned).length;
  const progressPercentage = skills.length > 0 ? Math.round((learnedCount / skills.length) * 100) : 0;

  const filteredSkills = useMemo(() => {
    return skills.filter((skill) => {
      const matchesSearch = skill.name.toLowerCase().includes(searchQuery.toLowerCase().trim());
      if (!matchesSearch) return false;
      if (filter === "learned") return skill.learned;
      if (filter === "unlearned") return !skill.learned;
      return true;
    });
  }, [skills, filter, searchQuery]);

  return (
    <div className="animate-fade-in" style={containerLayout}>
      {/* Header */}
      <header style={headerStyle}>
        <div style={tagBadge}>Skill Mastery Matrix</div>
        <h1 style={titleStyle}>Competency & Skill Tracker</h1>
        <p style={subtitleStyle}>
          Manage your personal learning checklist, track technical milestones, and build proof of readiness for recruiters.
        </p>
      </header>

      {/* Progress & Overview Bento Card */}
      <section className="glass-card responsive-card-pad" style={progressCard}>
        <div style={progressHeader}>
          <div>
            <span style={progressLabel}>Overall Technical Readiness</span>
            <h3 style={progressSubtext}>
              <strong style={{ color: "#0F172A", fontSize: "20px" }}>{learnedCount}</strong> of {skills.length} competencies mastered
            </h3>
          </div>
          <div style={progressScoreBadge}>{progressPercentage}%</div>
        </div>

        <div style={progressBarBg}>
          <div style={progressBarFill(progressPercentage)}></div>
        </div>
      </section>

      {/* Control Bar: Input & Filters */}
      <section style={controlBar}>
        {/* Add Skill Input */}
        <div className="glass-card" style={inputGroup}>
          <input
            type="text"
            placeholder="Add new skill (e.g. Next.js, System Design, Docker)..."
            style={inputStyle}
            value={newSkill}
            onChange={(e) => setNewSkill(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && addSkill()}
          />
          <button onClick={addSkill} className="btn-primary" style={{ padding: "8px 20px", fontSize: "13px" }}>
            + Add Skill
          </button>
        </div>

        {/* Search & Status Filter */}
        <div style={filterAndSearchRow}>
          <input
            type="text"
            placeholder="Search skills..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={searchInputStyle}
          />

          <div style={filterGroup}>
            {[
              { id: "all", label: `All (${skills.length})` },
              { id: "learned", label: `Mastered (${learnedCount})` },
              { id: "unlearned", label: `In Progress (${skills.length - learnedCount})` },
            ].map((f) => (
              <button
                key={f.id}
                onClick={() => setFilter(f.id)}
                style={filterBtn(filter === f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Skills Grid */}
      <div className="skills-responsive-grid">
        {filteredSkills.length === 0 ? (
          <div className="glass-card" style={emptyState}>
            <div style={{ fontSize: "36px", marginBottom: "8px" }}>📂</div>
            <h4 style={{ fontSize: "16px", fontWeight: "700", color: "#0F172A", marginBottom: "4px" }}>
              No skills found
            </h4>
            <p style={{ fontSize: "13px", color: "#64748B" }}>
              {searchQuery ? "Try a different search term" : "Add your first skill above or extract them using the JD Analyzer."}
            </p>
          </div>
        ) : (
          filteredSkills.map((skill) => (
            <div key={skill.name} className="glass-card" style={skillCard(skill.learned)}>
              <div style={skillContent}>
                <div style={skillTop}>
                  <h4 style={skillName}>{skill.name}</h4>
                  <span style={skill.learned ? badgeMastered : badgePending}>
                    {skill.learned ? "Mastered ✓" : "In Progress ⏳"}
                  </span>
                </div>

                <div style={skillFooter}>
                  <div style={actionButtons}>
                    <button
                      onClick={() => toggleSkill(skill.name)}
                      style={skill.learned ? resetBtn : masterBtn}
                    >
                      {skill.learned ? "Mark Pending" : "Mark Mastered"}
                    </button>
                    {!skill.learned && (
                      <button
                        onClick={() => navigate("/resources")}
                        style={studyShortcutBtn}
                        title="Find learning resources"
                      >
                        Study →
                      </button>
                    )}
                  </div>

                  <button
                    onClick={() => deleteSkill(skill.name)}
                    style={deleteBtn}
                    title="Remove skill"
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <polyline points="3 6 5 6 21 6"></polyline>
                      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                    </svg>
                  </button>
                </div>
              </div>
            </div>
          ))
        )}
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
  marginBottom: "10px",
};

const subtitleStyle = {
  fontSize: "15px",
  color: "#64748B",
  lineHeight: "1.6",
};

const progressCard = {
  padding: "26px 30px",
  display: "flex",
  flexDirection: "column",
  gap: "16px",
};

const progressHeader = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "flex-end",
};

const progressLabel = {
  fontSize: "12.5px",
  fontWeight: "700",
  color: "#64748B",
  textTransform: "uppercase",
  letterSpacing: "0.05em",
};

const progressSubtext = {
  fontSize: "15px",
  fontWeight: "500",
  color: "#64748B",
  marginTop: "4px",
};

const progressScoreBadge = {
  fontSize: "28px",
  fontWeight: "800",
  color: "#0F172A",
  letterSpacing: "-0.02em",
};

const progressBarBg = {
  width: "100%",
  height: "8px",
  background: "rgba(226, 232, 240, 0.8)",
  borderRadius: "9999px",
  overflow: "hidden",
};

const progressBarFill = (pct) => ({
  width: `${pct}%`,
  height: "100%",
  background: "linear-gradient(90deg, #4F46E5 0%, #10B981 100%)",
  borderRadius: "9999px",
  transition: "width 0.8s cubic-bezier(0.16, 1, 0.3, 1)",
});

const controlBar = {
  display: "flex",
  flexDirection: "column",
  gap: "14px",
};

const inputGroup = {
  display: "flex",
  padding: "6px 8px 6px 18px",
  borderRadius: "9999px",
  alignItems: "center",
  background: "rgba(255, 255, 255, 0.85)",
};

const inputStyle = {
  flex: 1,
  background: "none",
  border: "none",
  color: "#0F172A",
  fontSize: "14px",
  outline: "none",
  paddingRight: "10px",
};

const filterAndSearchRow = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  flexWrap: "wrap",
  gap: "12px",
};

const searchInputStyle = {
  padding: "9px 16px",
  borderRadius: "9999px",
  border: "1px solid rgba(226, 232, 240, 0.8)",
  background: "rgba(255, 255, 255, 0.75)",
  fontSize: "13px",
  color: "#0F172A",
  outline: "none",
  minWidth: "200px",
};

const filterGroup = {
  display: "flex",
  gap: "6px",
  flexWrap: "wrap",
};

const filterBtn = (active) => ({
  padding: "8px 16px",
  borderRadius: "9999px",
  border: "1px solid",
  borderColor: active ? "#4F46E5" : "rgba(226, 232, 240, 0.8)",
  background: active ? "rgba(79, 70, 229, 0.08)" : "rgba(255, 255, 255, 0.75)",
  color: active ? "#4F46E5" : "#64748B",
  fontSize: "12.5px",
  fontWeight: "600",
  cursor: "pointer",
  transition: "all 0.2s ease",
});

const skillsGrid = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))",
  gap: "16px",
};

const skillCard = (learned) => ({
  padding: "18px 20px",
  background: learned ? "rgba(236, 253, 245, 0.4)" : "rgba(255, 255, 255, 0.75)",
  borderColor: learned ? "rgba(167, 243, 208, 0.7)" : "rgba(226, 232, 240, 0.8)",
});

const skillContent = {
  display: "flex",
  flexDirection: "column",
  gap: "14px",
};

const skillTop = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  gap: "10px",
};

const skillName = {
  fontSize: "15px",
  fontWeight: "700",
  color: "#0F172A",
};

const badgeMastered = {
  fontSize: "11px",
  fontWeight: "700",
  background: "#ECFDF5",
  color: "#059669",
  border: "1px solid #A7F3D0",
  padding: "3px 8px",
  borderRadius: "9999px",
};

const badgePending = {
  fontSize: "11px",
  fontWeight: "700",
  background: "#FFFBEB",
  color: "#D97706",
  border: "1px solid #FDE68A",
  padding: "3px 8px",
  borderRadius: "9999px",
};

const skillFooter = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  paddingTop: "10px",
  borderTop: "1px solid rgba(226, 232, 240, 0.6)",
};

const actionButtons = {
  display: "flex",
  gap: "8px",
  alignItems: "center",
};

const masterBtn = {
  background: "#ECFDF5",
  color: "#059669",
  border: "1px solid #A7F3D0",
  borderRadius: "8px",
  padding: "5px 12px",
  fontSize: "12px",
  fontWeight: "700",
  cursor: "pointer",
  transition: "all 0.2s ease",
};

const resetBtn = {
  background: "rgba(241, 245, 249, 0.9)",
  color: "#64748B",
  border: "1px solid rgba(226, 232, 240, 0.8)",
  borderRadius: "8px",
  padding: "5px 12px",
  fontSize: "12px",
  fontWeight: "600",
  cursor: "pointer",
  transition: "all 0.2s ease",
};

const studyShortcutBtn = {
  background: "rgba(79, 70, 229, 0.08)",
  color: "#4F46E5",
  border: "none",
  borderRadius: "8px",
  padding: "5px 10px",
  fontSize: "12px",
  fontWeight: "600",
  cursor: "pointer",
};

const deleteBtn = {
  background: "none",
  border: "none",
  cursor: "pointer",
  color: "#94A3B8",
  display: "flex",
  alignItems: "center",
  padding: "4px",
  transition: "color 0.2s ease",
};

const emptyState = {
  gridColumn: "1 / -1",
  textAlign: "center",
  padding: "50px 20px",
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
};
