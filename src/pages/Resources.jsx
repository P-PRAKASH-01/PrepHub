import { useState } from "react";
import { getData } from "../utils/storage";
import { getResourcesForSkill } from "../utils/resources";
import { getSafeExternalUrl } from "../utils/safeUrl";

export default function Resources() {
  const [skills] = useState(() => {
    const storedSkills = getData("skillTracker") || [];
    return storedSkills.map((skill) =>
      typeof skill === "string" ? { name: skill, learned: false } : skill
    );
  });
  const [filter, setFilter] = useState("missing");

  const getFilteredSkills = () => {
    switch (filter) {
      case "missing":
        return skills.filter((skill) => !skill.learned);
      case "learned":
        return skills.filter((skill) => skill.learned);
      default:
        return skills;
    }
  };

  const filteredSkills = getFilteredSkills();
  const skillsWithResources = filteredSkills.filter(
    (skill) => getResourcesForSkill(skill.name).length > 0
  );

  return (
    <div className="animate-fade-in" style={containerLayout}>
      {/* Header */}
      <header style={headerStyle}>
        <div style={tagBadge}>Curated Knowledge Base</div>
        <h1 style={titleStyle}>Learning Resources & Roadmaps</h1>
        <p style={subtitleStyle}>
          Hand-picked courses, verified official documentation, and technical deep-dives mapped directly to your missing skills.
        </p>
      </header>

      {/* Filter Tabs */}
      <section style={controlBar}>
        <div style={filterGroup}>
          {[
            { id: "missing", label: `Missing Skills (${skills.filter((s) => !s.learned).length})` },
            { id: "all", label: `All Skills (${skills.length})` },
            { id: "learned", label: `Mastered (${skills.filter((s) => s.learned).length})` },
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
      </section>

      {/* Resource Sections per Skill */}
      <div style={contentArea}>
        {skillsWithResources.length === 0 ? (
          <div className="glass-card" style={emptyState}>
            <div style={{ fontSize: "40px", marginBottom: "10px" }}>📚</div>
            <h3 style={{ fontSize: "17px", fontWeight: "700", color: "#0F172A", marginBottom: "4px" }}>
              No learning modules found
            </h3>
            <p style={{ fontSize: "13.5px", color: "#64748B", maxWidth: "380px" }}>
              {filter === "missing" && skills.filter((s) => !s.learned).length === 0
                ? "You have mastered all your tracked skills! Add new skills in the analyzer."
                : "Try adding more target skills or switch the filter tab above."}
            </p>
          </div>
        ) : (
          skillsWithResources.map((skill) => {
            const resList = getResourcesForSkill(skill.name);
            return (
              <div key={skill.name} className="glass-card responsive-card-pad" style={skillSectionCard}>
                <div style={sectionHeader}>
                  <div style={skillTitleBadge}>
                    <h3 style={sectionTitle}>{skill.name}</h3>
                    <span style={skill.learned ? badgeMastered : badgeMissing}>
                      {skill.learned ? "Mastered ✓" : "Pending Gap"}
                    </span>
                  </div>
                  <div style={sectionLine}></div>
                </div>

                <div className="resources-responsive-grid">
                  {resList
                    .filter((res) => Boolean(getSafeExternalUrl(res?.url)))
                    .map((res, i) => (
                    <a
                      href={getSafeExternalUrl(res.url)}
                      target="_blank"
                      rel="noopener noreferrer"
                      key={i}
                      className="glass-card"
                      style={resourceCard}
                    >
                      <div style={resTop}>
                        <span style={typeBadge(res.type)}>{res.type}</span>
                        <span style={providerText}>{res.provider}</span>
                      </div>
                      <h4 style={resTitle}>{res.title}</h4>
                      <div style={resLink}>Access Module →</div>
                    </a>
                  ))}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Info Footnotes */}
      <section className="info-responsive-grid">
        <div className="glass-card" style={infoBlock}>
          <span style={infoIcon}>🎯</span>
          <h5 style={infoTitle}>Verified Quality</h5>
          <p style={infoText}>Every link is curated from industry-standard platforms (MDN, freeCodeCamp, Coursera).</p>
        </div>
        <div className="glass-card" style={infoBlock}>
          <span style={infoIcon}>⚡</span>
          <h5 style={infoTitle}>Role Centric</h5>
          <p style={infoText}>Modules focus strictly on what engineering hiring managers test in technical rounds.</p>
        </div>
        <div className="glass-card" style={infoBlock}>
          <span style={infoIcon}>🌐</span>
          <h5 style={infoTitle}>Free & Open</h5>
          <p style={infoText}>Prioritizes high-impact free documentation and open community courses.</p>
        </div>
      </section>
    </div>
  );
}

// Minimalist Light Glass Styling
const containerLayout = {
  display: "flex",
  flexDirection: "column",
  gap: "30px",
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

const controlBar = {
  display: "flex",
  justifyContent: "center",
};

const filterGroup = {
  display: "flex",
  gap: "6px",
  padding: "4px",
  background: "rgba(255, 255, 255, 0.8)",
  borderRadius: "9999px",
  border: "1px solid rgba(226, 232, 240, 0.85)",
  boxShadow: "0 4px 12px -2px rgba(15, 23, 42, 0.04)",
};

const filterBtn = (active) => ({
  padding: "8px 18px",
  borderRadius: "9999px",
  border: "none",
  background: active ? "#4F46E5" : "transparent",
  color: active ? "#FFFFFF" : "#64748B",
  fontSize: "13px",
  fontWeight: "600",
  cursor: "pointer",
  transition: "all 0.2s ease",
});

const contentArea = {
  display: "flex",
  flexDirection: "column",
  gap: "28px",
};

const skillSectionCard = {
  padding: "26px",
  display: "flex",
  flexDirection: "column",
  gap: "20px",
  background: "rgba(255, 255, 255, 0.78)",
};

const sectionHeader = {
  display: "flex",
  alignItems: "center",
  gap: "18px",
};

const skillTitleBadge = {
  display: "flex",
  alignItems: "center",
  gap: "10px",
};

const sectionTitle = {
  fontSize: "20px",
  fontWeight: "800",
  color: "#0F172A",
  letterSpacing: "-0.02em",
};

const badgeMastered = {
  fontSize: "11px",
  fontWeight: "700",
  background: "#ECFDF5",
  color: "#059669",
  border: "1px solid #A7F3D0",
  padding: "2px 8px",
  borderRadius: "9999px",
};

const badgeMissing = {
  fontSize: "11px",
  fontWeight: "700",
  background: "#FFFBEB",
  color: "#D97706",
  border: "1px solid #FDE68A",
  padding: "2px 8px",
  borderRadius: "9999px",
};

const sectionLine = {
  height: "1px",
  flex: 1,
  background: "rgba(226, 232, 240, 0.9)",
};

const resourceGrid = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))",
  gap: "16px",
};

const resourceCard = {
  padding: "18px 20px",
  display: "flex",
  flexDirection: "column",
  gap: "10px",
  textDecoration: "none",
  color: "inherit",
  background: "rgba(255, 255, 255, 0.75)",
  border: "1px solid rgba(226, 232, 240, 0.8)",
  borderRadius: "14px",
};

const resTop = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
};

const typeBadge = (type) => {
  const isVideo = type === "Video";
  const isCourse = type === "Course";
  return {
    fontSize: "10.5px",
    fontWeight: "700",
    textTransform: "uppercase",
    padding: "3px 8px",
    borderRadius: "6px",
    background: isVideo ? "#FEF2F2" : isCourse ? "#EEF2FF" : "#ECFDF5",
    color: isVideo ? "#DC2626" : isCourse ? "#4F46E5" : "#059669",
    border: `1px solid ${isVideo ? "#FECACA" : isCourse ? "#C7D2FE" : "#A7F3D0"}`,
  };
};

const providerText = {
  fontSize: "11.5px",
  color: "#94A3B8",
  fontWeight: "600",
};

const resTitle = {
  fontSize: "15px",
  fontWeight: "700",
  color: "#0F172A",
  lineHeight: "1.4",
};

const resLink = {
  marginTop: "auto",
  fontSize: "12.5px",
  fontWeight: "700",
  color: "#4F46E5",
};

const emptyState = {
  padding: "60px 20px",
  textAlign: "center",
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
};

const infoGrid = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
  gap: "16px",
  marginTop: "16px",
};

const infoBlock = {
  padding: "20px",
  textAlign: "center",
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  gap: "6px",
  background: "rgba(255, 255, 255, 0.75)",
};

const infoIcon = {
  fontSize: "22px",
  marginBottom: "4px",
};

const infoTitle = {
  fontSize: "13px",
  fontWeight: "800",
  color: "#0F172A",
  textTransform: "uppercase",
  letterSpacing: "0.04em",
};

const infoText = {
  fontSize: "12.5px",
  color: "#64748B",
  lineHeight: "1.5",
};
