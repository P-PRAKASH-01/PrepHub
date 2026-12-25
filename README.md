<div align="center">

# 🚀 PrepHub
### Intelligent Student Internship & Career Preparation Portal

[![React 19](https://img.shields.io/badge/React-19.2-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-8.0-646CFF?style=for-the-badge&logo=vite&logoColor=white)](https://vitejs.dev/)
[![Firebase](https://img.shields.io/badge/Firebase-Auth-FFCA28?style=for-the-badge&logo=firebase&logoColor=black)](https://firebase.google.com/)
[![Hugging Face](https://img.shields.io/badge/AI-Llama_3.1-FFD21E?style=for-the-badge&logo=huggingface&logoColor=black)](https://huggingface.co/)
[![PWA Ready](https://img.shields.io/badge/PWA-Ready-5A0FC8?style=for-the-badge&logo=pwa&logoColor=white)](https://web.dev/progressive-web-apps/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=for-the-badge)](LICENSE)

<p align="center">
  A modern, high-clarity <b>Light Glassmorphism</b> career intelligence platform designed to help students and job seekers extract JD competencies, analyze skill gaps, monitor target company roadmaps, and land dream tech internships.
</p>

[Explore Features](#-key-features) • [Design System](#-design-system--ui-architecture) • [Quickstart](#-getting-started) • [Environment Setup](#-environment-variables) • [Project Structure](#-project-structure)

</div>

---

## 🌟 Overview

**PrepHub** bridges the gap between college curricula and industry job requirements. Instead of guessing what technical skills recruiters look for, candidates can analyze any job description with AI, evaluate their real-time profile match score, track requirements company-by-company, and access curated study roadmaps for their missing skills.

Built on **React 19**, **Vite**, and **Firebase**, PrepHub features a **minimalist Light Glassmorphism UI** optimized for mobile, tablet, and desktop devices with full Progressive Web App (PWA) support.

---

## ✨ Key Features

### 1. 📊 Executive Bento-Grid Dashboard
* **Real-Time Readiness Gauge:** Displays an overall career preparation score (%) calculated dynamically from your mastered competencies.
* **Live KPI Bento Cards:** At-a-glance metrics for *Mastered Skills*, *In-Progress Skills*, *Target Companies*, and *Bookmarked Jobs*.
* **Company Readiness Overview:** Interactive progress bars tracking skill alignment against target employers (Google, Microsoft, Stripe, startups).
* **Priority Skill Gaps Widget:** Surfaces high-priority skills pending in your queue with 1-click shortcuts to relevant study modules.

### 2. 🤖 AI Job Description Analyzer & Match Engine
* **Automated Competency Extraction:** Powered by **Meta Llama-3.1-8B-Instruct** via the Hugging Face Router API to parse complex JDs into structured categories (Web, Backend, Cloud/DevOps, Data/AI, Soft Skills).
* **Live Compatibility Rating:** Compares extracted requirements against your personal profile in real time to calculate a **Role Compatibility Match %**.
* **Visual Match Indicator:** Differentiates between *Skills You Have* (Mint) and *Skills to Learn* (Amber/Coral).
* **1-Click Sync:** Push missing competencies directly to your global Skill Tracker or attach them to a target company roadmap.
* **Instant Role Templates:** Built-in sample buttons (`Full-Stack`, `Frontend`, `Data/AI`) for immediate testing.

### 3. 🎯 Competency & Skill Mastery Matrix
* **Interactive Skill Checklist:** Add custom skills, mark items as mastered (`✓`) or in progress (`⏳`), and remove obsolete items.
* **Instant Search & Filtering:** Filter by status (*All*, *Mastered*, *In Progress*) and instantly search competencies in real time.
* **Direct Study Links:** 1-click jump from any pending skill directly to curated learning documentation.

### 4. 🏢 Target Enterprise Tracker
* **Company-Specific Roadmaps:** Track candidate target roles company-by-company.
* **Placement Readiness Status:** Visual health indicators (*Interview Ready*, *Developing*, or *High Gap*) based on required tech stack mastery.
* **Expandable Requirement Drawers:** Add or remove company-specific skills, type custom competencies, and sync them with your global tracker.

### 5. 💼 Live Opportunity Explorer (Job Board)
* **Real-Time Job Integration:** Queries the **Adzuna Job Search API** for active tech internships, graduate roles, and developer openings.
* **Quick Query Filters:** Fast-filter by trending job titles (`Software Engineer`, `Frontend Developer`, `Data Analyst`, etc.).
* **Bookmark Engine:** Save opportunities directly to your local application board for follow-up.

### 6. 📚 Curated Knowledge Base (Resources)
* **Vetted Study Roadmaps:** Over 1,000+ lines of curated courses, official documentation (MDN, Python.org, Oracle), and video tutorials (freeCodeCamp, Traversy Media).
* **Skill-Driven Filtering:** Dynamically displays resources specifically tailored to your missing skills.
* **Format Badges:** Visual indicators for *Video Tutorials*, *In-Depth Courses*, and *Official Docs*.

### 7. 📱 Progressive Web App (PWA) & Responsive Design
* **1-Click Install:** Native desktop and mobile install prompts via `manifest.json` and service worker (`sw.js`).
* **Multi-Device Responsive:** Fluid, breakpoint-tested layout supporting small smartphones (320px+), iPads/tablets, laptops, and ultra-wide displays.

---

## 🎨 Design System & UI Architecture

PrepHub uses a **Minimalist Light Glassmorphism** design system engineered for high cognitive clarity:

```
┌────────────────────────────────────────────────────────┐
│  LIGHT GLASSMORPHISM DESIGN SPECIFICATION              │
├────────────────────────────────────────────────────────┤
│  Canvas Canvas:   #F8FAFC (Slate-50 porcelain)         │
│  Ambient Light:   Pastel mesh spheres (Indigo / Rose)  │
│  Glass Surfaces:  rgba(255, 255, 255, 0.75 - 0.88)     │
│  Blur Filter:     backdrop-filter: blur(20px - 28px)   │
│  Specular Edge:   1px solid rgba(255, 255, 255, 0.95)  │
│  Ambient Shadows: Multi-stop diffused drop shadows     │
└────────────────────────────────────────────────────────┘
```

### Color Palette

| Token | Hex / Value | Role |
| :--- | :--- | :--- |
| **Canvas** | `#F8FAFC` | Warm porcelain background canvas |
| **Deep Slate** | `#0F172A` | Primary typography, headers, and emphasis |
| **Slate Dim** | `#475569` | Body prose, readable secondary text |
| **Slate Muted** | `#94A3B8` | Metadata, captions, and placeholders |
| **Primary Indigo** | `#4F46E5` | Brand accents, primary CTAs, active indicators |
| **Success Mint** | `#10B981` / `#ECFDF5` | Mastered competencies, interview ready status |
| **Warning Amber**| `#D97706` / `#FFFBEB` | Skills in progress, developing status |
| **Danger Rose** | `#DC2626` / `#FEF2F2` | High skill gaps, error alerts |

---

## 🏗️ Architecture & Data Flow

```mermaid
flowchart TD
    A[User lands on Portal] --> B{Firebase Auth Check}
    B -->|Unauthenticated| C[Login / Register Page]
    B -->|Authenticated| D[Protected Layout & Navbar]
    
    D --> E[Dashboard Bento Hub]
    
    E --> F[JD Analyzer]
    F -->|Hugging Face API| G[Llama-3.1-8B Skill Extraction]
    G -->|Calculate Match %| H[Skill Gap Analysis]
    H -->|Sync Skills| I[Skill Tracker]
    H -->|Attach Company| J[Company Tracker]
    
    E --> K[Job Board]
    K -->|Adzuna API| L[Live Job Listings]
    L -->|Save Job| M[Saved Opportunities]
    
    I -->|Filter Missing| N[Curated Learning Resources]
    
    subgraph Client Storage
        I
        J
        M
        H
    end
```

---

## 🛠️ Tech Stack

* **Framework:** [React 19](https://react.dev/)
* **Bundler & Dev Server:** [Vite 8](https://vitejs.dev/)
* **Routing:** [React Router v7](https://reactrouter.com/)
* **Authentication:** [Firebase Authentication](https://firebase.google.com/docs/auth) (Google OAuth & Email/Password)
* **AI Model:** [Meta Llama-3.1-8B-Instruct](https://huggingface.co/meta-llama/Llama-3.1-8B-Instruct) via Hugging Face Chat Completions
* **Job Integration:** [Adzuna Jobs Search API](https://developer.adzuna.com/)
* **Client State & Persistence:** Browser `localStorage` via modular storage abstraction
* **PWA & Offline:** Service Workers, Web App Manifest
* **Code Quality:** ESLint 9

---

## ⚙️ Environment Variables

Copy `.env.example` to `.env` for local development, and configure the **server-only** variables in **Vercel Project Settings → Environment Variables** for production.

```env
# Client-side Firebase Configuration (public browser config)
VITE_FIREBASE_API_KEY=your_firebase_api_key
VITE_FIREBASE_AUTH_DOMAIN=your_project.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your_firebase_project_id
VITE_FIREBASE_STORAGE_BUCKET=your_project.firebasestorage.app
VITE_FIREBASE_MESSAGING_SENDER_ID=your_messaging_sender_id
VITE_FIREBASE_APP_ID=your_firebase_app_id

# Server-only API Credentials (NEVER prefix with VITE_)
HF_TOKEN=hf_your_huggingface_access_token
ADZUNA_APP_ID=your_adzuna_app_id
ADZUNA_APP_KEY=your_adzuna_app_key

# Optional: shared rate limiting via Upstash Redis (recommended in production)
UPSTASH_REDIS_REST_URL=
UPSTASH_REDIS_REST_TOKEN=
```

> **Security Note:** `VITE_HF_TOKEN`, `VITE_ADZUNA_APP_ID`, and `VITE_ADZUNA_APP_KEY` have been removed from the frontend. All Hugging Face and Adzuna calls now go through authenticated Vercel serverless endpoints (`/api/ai/extract-skills` and `/api/jobs/search`).
>
> **Where to get keys:**
> * **Firebase:** Create a project in [Firebase Console](https://console.firebase.google.com/), enable Google & Email Auth.
> * **Hugging Face:** Generate a User Access Token under [Hugging Face Settings](https://huggingface.co/settings/tokens).
> * **Adzuna:** Sign up for developer access at [Adzuna Developer Portal](https://developer.adzuna.com/).

---

## 🚀 Getting Started

### Prerequisites
* **Node.js:** `v18.0.0` or higher recommended
* **Package Manager:** `npm`, `yarn`, or `pnpm`

### Installation

1. **Clone the repository:**
   ```bash
   git clone https://github.com/your-username/student-preparation-portal.git
   cd student-preparation-portal
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Configure environment:**
   Create `.env` using the template above and supply your API keys.

4. **Start local development server:**
   ```bash
   npm run dev
   ```
   Open [http://localhost:5173](http://localhost:5173) in your browser.

5. **Build for production:**
   ```bash
   npm run build
   ```

6. **Preview production build locally:**
   ```bash
   npm run preview
   ```

---

## 📁 Project Structure

```
student-preparation-portal/
├── public/
│   ├── icons/             # PWA app icons and logos
│   ├── manifest.json      # Progressive Web App manifest
│   └── sw.js              # Service Worker for offline/PWA caching
├── src/
│   ├── assets/            # Static media and assets
│   ├── components/
│   │   ├── Layout.jsx     # App shell with ambient refraction spheres
│   │   ├── Navbar.jsx     # Floating frosted glass navigation bar
│   │   └── ProtectedRoute.jsx # Authentication route guard
│   ├── context/
│   │   └── AuthContext.jsx # Firebase Authentication context provider
│   ├── pages/
│   │   ├── Dashboard.jsx  # Bento-Grid executive career hub
│   │   ├── JDAnalyzer.jsx # AI job description parser & match engine
│   │   ├── SkillTracker.jsx # Competency matrix & search checklist
│   │   ├── CompanyTracker.jsx # Target enterprise roadmaps & readiness
│   │   ├── JobBoard.jsx   # Live opportunity search via Adzuna
│   │   ├── Resources.jsx  # Curated tutorials & official docs
│   │   ├── Profile.jsx    # Candidate dossier & PWA installer
│   │   └── LoginPage.jsx  # Frosted glass authentication gateway
│   ├── utils/
│   │   ├── aiApi.js       # Hugging Face Llama-3.1-8B integration
│   │   ├── jobApi.js      # Adzuna job search API client
│   │   ├── resources.js   # 1,000+ curated skill learning resources
│   │   └── storage.js     # Robust localStorage persistence wrapper
│   ├── App.jsx            # Main route declarations
│   ├── firebase.js        # Firebase SDK initialization
│   ├── index.css          # Design system tokens, glassmorphism, responsive CSS
│   └── main.jsx           # React DOM root entry
├── index.html             # HTML entry point
├── package.json           # Scripts and dependencies
└── vite.config.js         # Vite configuration
```

---

## 📱 Responsive Breakpoints

| Device Category | Viewport Width | Layout Behavior |
| :--- | :--- | :--- |
| **Mobile Phones** | `320px - 480px` | Single-column stacks, full-width touch actions, floating hamburger drawer |
| **Tablets / iPads** | `481px - 1024px` | 2-column KPI grids, responsive split-pane stacking |
| **Desktops / Laptops** | `1025px+` | Multi-column Bento grids, floating pill navbar, split workspaces |

---

## 🤝 Contributing

Contributions, feedback, and feature suggestions are welcome!

1. Fork the Project
2. Create your Feature Branch (`git checkout -b feature/AmazingFeature`)
3. Commit your Changes (`git commit -m 'Add some AmazingFeature'`)
4. Push to the Branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

---

## 📄 License

Distributed under the **MIT License**. See `LICENSE` for more information.

<div align="center">
  <sub>Built with ❤️ for aspiring students and software engineers.</sub>
</div>
