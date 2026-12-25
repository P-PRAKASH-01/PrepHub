import { useState, useEffect } from "react";
import { useAuth } from "../context/AuthContext";
import { useLocation, useNavigate } from "react-router-dom";

export default function LoginPage() {
  const { user, loginWithGoogle, loginWithEmail, registerWithEmail, resetPassword } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [isRegisterMode, setIsRegisterMode] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(() => location.state?.logoutError || "");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (user) navigate("/dashboard");
  }, [user, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setStatus("");

    if (!email || !password) {
      setError("Email and password are required.");
      return;
    }

    setBusy(true);
    try {
      if (isRegisterMode) {
        await registerWithEmail(email, password);
        setStatus("Registration successful. Redirecting to your dashboard...");
      } else {
        await loginWithEmail(email, password);
        setStatus("Login successful. Redirecting...");
      }
    } catch (err) {
      setError(err.message || "Authentication failed. Please verify credentials.");
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    if (!email) {
      setError("Please enter your email address to receive password reset link.");
      return;
    }
    setError("");
    try {
      await resetPassword(email);
      setStatus("Password reset email sent! Check your inbox.");
    } catch (err) {
      setError(err.message || "Failed to send reset email.");
    }
  };

  return (
    <div style={pageContainer}>
      {/* Ambient Refraction Spheres */}
      <div style={glowTop}></div>
      <div style={glowBottom}></div>

      {/* Main Glass Card */}
      <div className="glass-card animate-fade-in" style={authCard}>
        {/* Monogram Badge */}
        <div style={brandHeader}>
          <div style={logoIcon}>P</div>
          <span style={brandTitle}>PrepHub</span>
        </div>

        <h1 style={headingStyle}>
          {isRegisterMode ? "Create an Account" : "Welcome Back"}
        </h1>
        <p style={subheadingStyle}>
          {isRegisterMode
            ? "Accelerate your career preparation and internship readiness."
            : "Sign in to access your dashboard, skill trackers, and target companies."}
        </p>

        {error && <div style={errorBanner}>{error}</div>}
        {status && <div style={statusBanner}>{status}</div>}

        <form onSubmit={handleSubmit} style={formStyle}>
          <div style={fieldGroup}>
            <label style={labelStyle}>Email Address</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@university.edu"
              style={inputStyle}
              required
            />
          </div>

          <div style={fieldGroup}>
            <label style={labelStyle}>Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              style={inputStyle}
              required
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="btn-primary"
            style={{ width: "100%", padding: "14px", borderRadius: "12px", fontSize: "14.5px", marginTop: "6px" }}
          >
            {busy
              ? "Connecting..."
              : isRegisterMode
              ? "Create Candidate Account"
              : "Sign In"}
          </button>
        </form>

        {/* Switch Mode & Forgot Password Links */}
        <div style={linkRow}>
          <button
            onClick={handleReset}
            type="button"
            style={textLink}
          >
            Forgot password?
          </button>
          <button
            onClick={() => {
              setIsRegisterMode((prev) => !prev);
              setError("");
              setStatus("");
            }}
            type="button"
            style={textLinkBold}
          >
            {isRegisterMode ? "Existing user? Sign In" : "New scholar? Create Account"}
          </button>
        </div>

        {/* Divider */}
        <div style={dividerRow}>
          <div style={hrLine}></div>
          <span style={orText}>OR</span>
          <div style={hrLine}></div>
        </div>

        {/* Google OAuth Button */}
        <button
          onClick={loginWithGoogle}
          type="button"
          style={googleBtn}
        >
          <svg width="18" height="18" viewBox="0 0 24 24">
            <path
              fill="#4285F4"
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
            />
            <path
              fill="#34A853"
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
            />
            <path
              fill="#FBBC05"
              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
            />
            <path
              fill="#EA4335"
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
            />
          </svg>
          Continue with Google
        </button>
      </div>
    </div>
  );
}

// Minimalist Light Glass Styles
const pageContainer = {
  minHeight: "100vh",
  width: "100%",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  padding: "40px 20px",
  position: "relative",
  backgroundColor: "#F8FAFC",
  backgroundImage: "radial-gradient(at 0% 0%, rgba(241, 245, 249, 0.8) 0, transparent 50%), radial-gradient(at 100% 100%, rgba(238, 242, 255, 0.6) 0, transparent 50%)",
  overflow: "hidden",
};

const glowTop = {
  position: "fixed",
  top: "5%",
  right: "15%",
  width: "450px",
  height: "450px",
  background: "radial-gradient(circle, rgba(199, 210, 254, 0.5) 0%, transparent 70%)",
  filter: "blur(90px)",
  borderRadius: "50%",
  pointerEvents: "none",
};

const glowBottom = {
  position: "fixed",
  bottom: "5%",
  left: "15%",
  width: "400px",
  height: "400px",
  background: "radial-gradient(circle, rgba(254, 226, 226, 0.45) 0%, transparent 70%)",
  filter: "blur(90px)",
  borderRadius: "50%",
  pointerEvents: "none",
};

const authCard = {
  width: "100%",
  maxWidth: "460px",
  padding: "40px 36px",
  borderRadius: "24px",
  background: "rgba(255, 255, 255, 0.84)",
  backdropFilter: "blur(28px)",
  WebkitBackdropFilter: "blur(28px)",
  border: "1px solid rgba(255, 255, 255, 0.95)",
  boxShadow: "0 20px 45px -10px rgba(15, 23, 42, 0.08), 0 0 0 1px rgba(226, 232, 240, 0.8)",
  position: "relative",
  zIndex: 1,
};

const brandHeader = {
  display: "flex",
  alignItems: "center",
  gap: "10px",
  marginBottom: "20px",
};

const logoIcon = {
  width: "32px",
  height: "32px",
  background: "linear-gradient(135deg, #4F46E5 0%, #3B82F6 100%)",
  borderRadius: "9px",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  color: "#FFFFFF",
  fontWeight: "800",
  fontSize: "16px",
};

const brandTitle = {
  fontSize: "18px",
  fontWeight: "800",
  color: "#0F172A",
  letterSpacing: "-0.03em",
};

const headingStyle = {
  fontSize: "26px",
  fontWeight: "800",
  color: "#0F172A",
  letterSpacing: "-0.03em",
  marginBottom: "6px",
};

const subheadingStyle = {
  fontSize: "14px",
  color: "#64748B",
  lineHeight: "1.5",
  marginBottom: "22px",
};

const errorBanner = {
  background: "#FEF2F2",
  color: "#DC2626",
  border: "1px solid #FECACA",
  borderRadius: "10px",
  padding: "10px 14px",
  fontSize: "13px",
  marginBottom: "16px",
};

const statusBanner = {
  background: "#ECFDF5",
  color: "#059669",
  border: "1px solid #A7F3D0",
  borderRadius: "10px",
  padding: "10px 14px",
  fontSize: "13px",
  marginBottom: "16px",
};

const formStyle = {
  display: "flex",
  flexDirection: "column",
  gap: "14px",
};

const fieldGroup = {
  display: "flex",
  flexDirection: "column",
  gap: "5px",
};

const labelStyle = {
  fontSize: "11.5px",
  fontWeight: "700",
  color: "#64748B",
  textTransform: "uppercase",
  letterSpacing: "0.04em",
};

const inputStyle = {
  width: "100%",
  padding: "11px 16px",
  borderRadius: "12px",
  border: "1px solid rgba(226, 232, 240, 0.85)",
  fontSize: "14.5px",
  backgroundColor: "rgba(255, 255, 255, 0.9)",
  color: "#0F172A",
  outline: "none",
  fontFamily: "inherit",
};

const linkRow = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  marginTop: "16px",
  flexWrap: "wrap",
  gap: "8px",
};

const textLink = {
  border: "none",
  background: "none",
  color: "#64748B",
  fontSize: "12.5px",
  cursor: "pointer",
  padding: 0,
};

const textLinkBold = {
  border: "none",
  background: "none",
  color: "#4F46E5",
  fontSize: "12.5px",
  fontWeight: "700",
  cursor: "pointer",
  padding: 0,
};

const dividerRow = {
  margin: "20px 0",
  display: "flex",
  alignItems: "center",
  gap: "12px",
};

const hrLine = {
  flex: 1,
  height: "1px",
  background: "rgba(226, 232, 240, 0.9)",
};

const orText = {
  fontSize: "11px",
  color: "#94A3B8",
  fontWeight: "700",
};

const googleBtn = {
  width: "100%",
  padding: "11px 16px",
  fontSize: "14px",
  fontWeight: "600",
  background: "#FFFFFF",
  color: "#0F172A",
  border: "1px solid rgba(226, 232, 240, 0.9)",
  borderRadius: "12px",
  cursor: "pointer",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  gap: "10px",
  boxShadow: "0 2px 6px -1px rgba(15, 23, 42, 0.04)",
  transition: "all 0.2s ease",
};
