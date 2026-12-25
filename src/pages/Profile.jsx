import React, { useState, useEffect } from "react";
import { useAuth } from "../context/AuthContext";
import { useNavigate } from "react-router-dom";
import { getData } from "../utils/storage";

export default function Profile() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [isInstallable, setIsInstallable] = useState(false);
  const [imgError, setImgError] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  const [loggingOut, setLoggingOut] = useState(false);

  // Fetch actual metrics safely
  const storedSkills = getData("skillTracker");
  const skills = Array.isArray(storedSkills) ? storedSkills : [];
  const learnedCount = skills.filter((s) => s && typeof s === "object" && Boolean(s.learned)).length;
  const storedCompanies = getData("companyTrackers");
  const companies = storedCompanies && typeof storedCompanies === "object" && !Array.isArray(storedCompanies)
    ? Object.keys(storedCompanies).length
    : 0;
  const storedJobs = getData("savedJobs");
  const savedJobs = Array.isArray(storedJobs) ? storedJobs.length : 0;

  useEffect(() => {
    const handleBeforeInstallPrompt = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setIsInstallable(true);
    };

    const handleAppInstalled = () => {
      setIsInstallable(false);
      setDeferredPrompt(null);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    setDeferredPrompt(null);
    setIsInstallable(false);
  };

  const handleLogout = async () => {
    setLogoutError("");
    setLoggingOut(true);
    const result = await logout();
    setLoggingOut(false);

    if (result && result.ok === false) {
      const msg =
        "Sign-out could not be completed with the server. Local data was cleared—please try again or refresh.";
      setLogoutError(msg);
      navigate("/login", { state: { logoutError: msg } });
      return;
    }

    navigate("/login");
  };

  if (!user) return null;

  const fallbackAvatar = `https://ui-avatars.com/api/?name=${encodeURIComponent(
    user?.displayName || "User"
  )}&background=4F46E5&color=fff&bold=true`;

  return (
    <div className="animate-fade-in" style={containerLayout}>
      {/* Header */}
      <header style={headerStyle}>
        <div style={tagBadge}>Scholar Account</div>
        <h1 style={titleStyle}>Profile & Preferences</h1>
        <p style={subtitleStyle}>
          Manage your credentials, verify synchronization status, and install the desktop progressive web app.
        </p>
      </header>

      {/* Main Dossier Card */}
      <div className="glass-card responsive-card-pad" style={dossierCard}>
        {/* Profile Hero Row */}
        <div style={profileHero}>
          <div style={avatarWrapper}>
            <img
              src={!imgError && user.photoURL ? user.photoURL : fallbackAvatar}
              alt="profile"
              style={avatarImg}
              onError={() => setImgError(true)}
            />
            <div style={statusDot}></div>
          </div>
          <div style={heroMeta}>
            <h2 style={userName}>{user.displayName || "Scholar"}</h2>
            <p style={userEmail}>{user.email}</p>
            <span style={roleBadge}>Verified Candidate</span>
          </div>
        </div>

        {/* Real Dynamic Stats Grid */}
        <div className="profile-stats-responsive">
          <div style={statBox}>
            <span style={statLabel}>Mastered Skills</span>
            <span style={statValue}>{learnedCount} / {skills.length}</span>
          </div>
          <div style={statBox}>
            <span style={statLabel}>Target Companies</span>
            <span style={statValue}>{companies}</span>
          </div>
          <div style={statBox}>
            <span style={statLabel}>Saved Jobs</span>
            <span style={statValue}>{savedJobs}</span>
          </div>
          <div style={statBox}>
            <span style={statLabel}>Account Status</span>
            <span style={{ ...statValue, color: "#059669" }}>Active ✓</span>
          </div>
        </div>

        {logoutError && (
          <div
            role="alert"
            style={{
              background: "#FEF2F2",
              color: "#DC2626",
              border: "1px solid #FECACA",
              borderRadius: "10px",
              padding: "10px 14px",
              fontSize: "13px",
            }}
          >
            {logoutError}
          </div>
        )}

        {/* Action Zone */}
        <div style={actionZone}>
          {isInstallable && (
            <button onClick={handleInstall} className="btn-primary" style={{ flex: 1, padding: "12px 20px" }}>
              📲 Install Desktop App
            </button>
          )}
          <button onClick={handleLogout} disabled={loggingOut} style={logoutBtn}>
            {loggingOut ? "Signing Out..." : "Sign Out"}
          </button>
        </div>
      </div>

      <footer style={profileFooter}>
        <p style={footerText}>PrepHub v2.0 • Light Glassmorphism Architecture</p>
      </footer>
    </div>
  );
}

// Minimalist Light Glass Styling
const containerLayout = {
  maxWidth: "620px",
  margin: "0 auto",
  display: "flex",
  flexDirection: "column",
  gap: "28px",
};

const headerStyle = {
  textAlign: "center",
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
  fontSize: "clamp(2rem, 3.5vw, 2.4rem)",
  fontWeight: "800",
  color: "#0F172A",
  letterSpacing: "-0.03em",
  lineHeight: "1.2",
  marginBottom: "8px",
};

const subtitleStyle = {
  fontSize: "14.5px",
  color: "#64748B",
  lineHeight: "1.55",
};

const dossierCard = {
  padding: "36px",
  display: "flex",
  flexDirection: "column",
  gap: "28px",
  background: "rgba(255, 255, 255, 0.82)",
};

const profileHero = {
  display: "flex",
  alignItems: "center",
  gap: "20px",
  paddingBottom: "24px",
  borderBottom: "1px solid rgba(226, 232, 240, 0.8)",
};

const avatarWrapper = {
  position: "relative",
  width: "80px",
  height: "80px",
  flexShrink: 0,
};

const avatarImg = {
  width: "100%",
  height: "100%",
  borderRadius: "20px",
  objectFit: "cover",
  border: "2px solid #FFFFFF",
  boxShadow: "0 8px 20px -4px rgba(79, 70, 229, 0.25), 0 0 0 1px rgba(199, 210, 254, 0.8)",
};

const statusDot = {
  position: "absolute",
  bottom: "-3px",
  right: "-3px",
  width: "14px",
  height: "14px",
  borderRadius: "50%",
  background: "#10B981",
  border: "2px solid #FFFFFF",
  boxShadow: "0 0 8px rgba(16, 185, 129, 0.5)",
};

const heroMeta = {
  display: "flex",
  flexDirection: "column",
  gap: "4px",
};

const userName = {
  fontSize: "22px",
  fontWeight: "800",
  color: "#0F172A",
  letterSpacing: "-0.02em",
};

const userEmail = {
  fontSize: "13.5px",
  color: "#64748B",
};

const roleBadge = {
  alignSelf: "flex-start",
  fontSize: "11px",
  fontWeight: "700",
  background: "#ECFDF5",
  color: "#059669",
  border: "1px solid #A7F3D0",
  padding: "2px 8px",
  borderRadius: "9999px",
  marginTop: "4px",
};

const statsGrid = {
  display: "grid",
  gridTemplateColumns: "1fr 1fr",
  gap: "14px",
};

const statBox = {
  padding: "16px",
  borderRadius: "14px",
  background: "rgba(248, 250, 252, 0.8)",
  border: "1px solid rgba(226, 232, 240, 0.8)",
  display: "flex",
  flexDirection: "column",
  gap: "4px",
};

const statLabel = {
  fontSize: "11.5px",
  fontWeight: "700",
  color: "#64748B",
  textTransform: "uppercase",
  letterSpacing: "0.04em",
};

const statValue = {
  fontSize: "18px",
  fontWeight: "800",
  color: "#0F172A",
};

const actionZone = {
  display: "flex",
  gap: "12px",
  alignItems: "center",
};

const logoutBtn = {
  flex: 1,
  padding: "12px 20px",
  borderRadius: "9999px",
  background: "#FEF2F2",
  color: "#DC2626",
  border: "1px solid #FECACA",
  fontWeight: "700",
  fontSize: "14px",
  cursor: "pointer",
  transition: "all 0.2s ease",
};

const profileFooter = {
  textAlign: "center",
};

const footerText = {
  fontSize: "12px",
  color: "#94A3B8",
};
