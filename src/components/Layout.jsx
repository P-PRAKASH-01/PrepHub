import Navbar from "./Navbar";

export default function Layout({ children }) {
  return (
    <div style={layoutWrapper}>
      {/* Luminous Ambient Refraction Spheres for Light Glassmorphism */}
      <div style={ambientOrbTopRight}></div>
      <div style={ambientOrbTopLeft}></div>
      <div style={ambientOrbBottomLeft}></div>
      
      <Navbar />
      <main className="main-layout-container">
        {children}
      </main>
    </div>
  );
}

const layoutWrapper = {
  position: "relative",
  minHeight: "100vh",
  width: "100%",
  backgroundColor: "#F8FAFC",
  backgroundImage: "radial-gradient(at 0% 0%, rgba(241, 245, 249, 0.8) 0, transparent 50%), radial-gradient(at 100% 100%, rgba(238, 242, 255, 0.6) 0, transparent 50%)",
  overflowX: "hidden",
};

const ambientOrbTopRight = {
  position: "fixed",
  top: "-8%",
  right: "-4%",
  width: "45vw",
  height: "45vw",
  maxWidth: "650px",
  maxHeight: "650px",
  background: "radial-gradient(circle, rgba(199, 210, 254, 0.5) 0%, rgba(224, 231, 255, 0.15) 50%, transparent 75%)",
  filter: "blur(90px)",
  borderRadius: "50%",
  zIndex: 0,
  pointerEvents: "none",
};

const ambientOrbTopLeft = {
  position: "fixed",
  top: "10%",
  left: "-8%",
  width: "40vw",
  height: "40vw",
  maxWidth: "550px",
  maxHeight: "550px",
  background: "radial-gradient(circle, rgba(254, 226, 226, 0.4) 0%, rgba(254, 242, 242, 0.1) 50%, transparent 75%)",
  filter: "blur(100px)",
  borderRadius: "50%",
  zIndex: 0,
  pointerEvents: "none",
};

const ambientOrbBottomLeft = {
  position: "fixed",
  bottom: "-5%",
  left: "20%",
  width: "45vw",
  height: "45vw",
  maxWidth: "600px",
  maxHeight: "600px",
  background: "radial-gradient(circle, rgba(224, 242, 254, 0.45) 0%, rgba(240, 249, 255, 0.1) 50%, transparent 75%)",
  filter: "blur(110px)",
  borderRadius: "50%",
  zIndex: 0,
  pointerEvents: "none",
};
