import { Link, useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useState, useEffect } from "react";

export default function Navbar() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 15);
    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  // Close menu on route change
  useEffect(() => {
    setIsMenuOpen(false);
  }, [location.pathname]);

  const navLinks = [
    { name: "Dashboard", path: "/dashboard" },
    { name: "JD Analyzer", path: "/analyzer" },
    { name: "Skills", path: "/skills" },
    { name: "Companies", path: "/companies" },
    { name: "Jobs", path: "/jobs" },
    { name: "Resources", path: "/resources" },
  ];

  const isActive = (path) => location.pathname === path;

  const fallbackAvatar = `https://ui-avatars.com/api/?name=${encodeURIComponent(user?.displayName || "User")}&background=4F46E5&color=fff&bold=true`;

  return (
    <div style={navWrapper(scrolled)}>
      <nav style={navItems(scrolled)}>
        {/* Brand Logo */}
        <div style={logoContainer} onClick={() => navigate("/dashboard")}>
          <div style={logoIcon}>P</div>
          <div style={logoTextGroup}>
            <span style={logoText}>PrepHub</span>
            <span style={logoBadge} className="desktop-only">PRO</span>
          </div>
        </div>

        {/* Desktop Links */}
        <div style={desktopLinks} className="desktop-only">
          {navLinks.map((link) => {
            const active = isActive(link.path);
            return (
              <Link
                key={link.path}
                to={link.path}
                style={linkStyle(active)}
              >
                {link.name}
              </Link>
            );
          })}
        </div>

        {/* Profile & Mobile Toggle */}
        <div style={actionSection}>
          <div 
            style={profileWrapper} 
            onClick={() => navigate("/profile")}
            title={user?.displayName || "Profile & Settings"}
          >
            <img
              src={!imgError && user?.photoURL ? user.photoURL : fallbackAvatar}
              alt="profile"
              style={profileImage}
              onError={() => setImgError(true)}
            />
          </div>
          
          <button 
            onClick={() => setIsMenuOpen(!isMenuOpen)} 
            style={hamburgerBtn} 
            className="mobile-only"
            aria-label="Toggle navigation menu"
            type="button"
          >
            <div style={hamburgerLine(isMenuOpen, 0)}></div>
            <div style={hamburgerLine(isMenuOpen, 1)}></div>
          </button>
        </div>
      </nav>

      {/* Mobile Glass Menu */}
      {isMenuOpen && (
        <div style={mobileMenu} className="animate-fade-in">
          <div style={mobileMenuContent}>
            {navLinks.map((link) => (
              <Link
                key={link.path}
                to={link.path}
                onClick={() => setIsMenuOpen(false)}
                style={mobileLinkStyle(isActive(link.path))}
              >
                {link.name}
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// Minimalist Light Glass Styles
const navWrapper = (scrolled) => ({
  position: "fixed",
  top: scrolled ? "10px" : "16px",
  left: "50%",
  transform: "translateX(-50%)",
  width: "calc(100% - 28px)",
  maxWidth: "var(--container-max)",
  zIndex: 1000,
  transition: "all 0.3s cubic-bezier(0.16, 1, 0.3, 1)",
});

const navItems = (scrolled) => ({
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  padding: scrolled ? "8px 16px" : "10px 20px",
  borderRadius: "9999px",
  background: "rgba(255, 255, 255, 0.85)",
  backdropFilter: "blur(24px)",
  WebkitBackdropFilter: "blur(24px)",
  border: "1px solid rgba(255, 255, 255, 0.95)",
  boxShadow: scrolled 
    ? "0 14px 34px -8px rgba(15, 23, 42, 0.08), 0 0 0 1px rgba(226, 232, 240, 0.75)"
    : "0 10px 28px -6px rgba(15, 23, 42, 0.05), 0 0 0 1px rgba(226, 232, 240, 0.65)",
  transition: "all 0.3s cubic-bezier(0.16, 1, 0.3, 1)",
});

const logoContainer = {
  display: "flex",
  alignItems: "center",
  gap: "8px",
  cursor: "pointer",
  userSelect: "none",
};

const logoIcon = {
  width: "30px",
  height: "30px",
  background: "linear-gradient(135deg, #4F46E5 0%, #3B82F6 100%)",
  borderRadius: "8px",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  color: "#FFFFFF",
  fontWeight: "800",
  fontSize: "15px",
  boxShadow: "0 4px 10px -2px rgba(79, 70, 229, 0.4)",
  flexShrink: 0,
};

const logoTextGroup = {
  display: "flex",
  alignItems: "center",
  gap: "6px",
};

const logoText = {
  fontSize: "17px",
  fontWeight: "800",
  color: "#0F172A",
  letterSpacing: "-0.03em",
};

const logoBadge = {
  fontSize: "9.5px",
  fontWeight: "700",
  background: "rgba(79, 70, 229, 0.08)",
  color: "#4F46E5",
  padding: "2px 5px",
  borderRadius: "5px",
  letterSpacing: "0.04em",
};

const desktopLinks = {
  display: "flex",
  gap: "2px",
  alignItems: "center",
};

const linkStyle = (active) => ({
  textDecoration: "none",
  color: active ? "#4F46E5" : "#475569",
  fontSize: "13px",
  fontWeight: active ? "700" : "500",
  padding: "7px 13px",
  borderRadius: "9999px",
  transition: "all 0.2s ease",
  background: active ? "rgba(79, 70, 229, 0.08)" : "transparent",
  boxShadow: active ? "0 0 0 1px rgba(79, 70, 229, 0.15)" : "none",
  whiteSpace: "nowrap",
});

const actionSection = {
  display: "flex",
  alignItems: "center",
  gap: "8px",
};

const profileWrapper = {
  cursor: "pointer",
  display: "flex",
  alignItems: "center",
  transition: "transform 0.2s ease",
};

const profileImage = {
  width: "32px",
  height: "32px",
  borderRadius: "50%",
  border: "2px solid rgba(255, 255, 255, 0.9)",
  boxShadow: "0 2px 8px -2px rgba(15, 23, 42, 0.1), 0 0 0 1px rgba(226, 232, 240, 0.8)",
  objectFit: "cover",
};

const hamburgerBtn = {
  display: "flex",
  flexDirection: "column",
  justifyContent: "center",
  gap: "5px",
  background: "rgba(241, 245, 249, 0.9)",
  border: "1px solid rgba(226, 232, 240, 0.8)",
  borderRadius: "8px",
  cursor: "pointer",
  padding: "8px",
  width: "36px",
  height: "36px",
  minWidth: "36px",
};

const hamburgerLine = (isOpen, index) => ({
  width: "18px",
  height: "2px",
  background: "#0F172A",
  borderRadius: "2px",
  transition: "all 0.25s ease",
  transform: isOpen
    ? index === 0
      ? "rotate(45deg) translate(2.5px, 2.5px)"
      : "rotate(-45deg) translate(2.5px, -2.5px)"
    : "none",
});

const mobileMenu = {
  position: "absolute",
  top: "calc(100% + 8px)",
  left: 0,
  right: 0,
  background: "rgba(255, 255, 255, 0.95)",
  backdropFilter: "blur(24px)",
  WebkitBackdropFilter: "blur(24px)",
  borderRadius: "18px",
  padding: "12px",
  border: "1px solid rgba(255, 255, 255, 0.95)",
  boxShadow: "0 20px 40px -10px rgba(15, 23, 42, 0.14), 0 0 0 1px rgba(226, 232, 240, 0.85)",
  maxHeight: "80vh",
  overflowY: "auto",
};

const mobileMenuContent = {
  display: "flex",
  flexDirection: "column",
  gap: "4px",
};

const mobileLinkStyle = (active) => ({
  textDecoration: "none",
  color: active ? "#4F46E5" : "#1E293B",
  fontSize: "14.5px",
  fontWeight: active ? "700" : "500",
  padding: "11px 16px",
  borderRadius: "10px",
  background: active ? "rgba(79, 70, 229, 0.08)" : "transparent",
});
