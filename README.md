# FocusFlow AI

FocusFlow AI is an intelligent personal productivity workspace designed to bring your tasks, goals, habits, emotional reflection, and AI-powered guidance into a single, cohesive experience.

**Live Application URL:** [https://focus-flow-ai-main.vercel.app/](https://focus-flow-ai-main.vercel.app/)

[![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React_19-20232A?style=flat-square&logo=react&logoColor=61DAFB)](https://react.dev/)
[![Supabase](https://img.shields.io/badge/Supabase-3ECF8E?style=flat-square&logo=supabase&logoColor=white)](https://supabase.com/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS_v4-38B2AC?style=flat-square&logo=tailwind-css&logoColor=white)](https://tailwindcss.com/)
[![TanStack Router](https://img.shields.io/badge/TanStack_Router-FF4154?style=flat-square&logo=react-table&logoColor=white)](https://tanstack.com/router)
[![Google Gemini](https://img.shields.io/badge/Gemini_2.5_Flash-4285F4?style=flat-square&logo=google&logoColor=white)](https://aistudio.google.com/)
[![Vercel](https://img.shields.io/badge/Deployed_on-Vercel-000000?style=flat-square&logo=vercel&logoColor=white)](https://vercel.com/)

---

## Overview & Problem Statement

Productivity often becomes fragmented across multiple apps—a to-do list in one tool, a habit tracker in another, notes in a third, and an AI chat interface somewhere else entirely. This fragmentation causes context switching, manual busywork, and a lack of true insight into where your time and energy go.

**FocusFlow AI** unites these disparate pieces into a centralized, intelligent workspace. By tracking your daily actions in one place, FocusFlow AI calculates an objective **FocusFlow Score**, builds habit consistency, links daily effort to long-term goals, protects your mental wellness, and grounds an intelligent **AI Coach** in your real, verified workload.

---

## Key Features

- 📊 **Executive Dashboard**: Real-time FocusFlow Score (0–100) computed over a 7-day rolling window, tracking productivity, consistency, focus, and wellness ratios alongside recent activity logs.
- ✅ **Task & Subtask Management**: Full task lifecycle with priority tags (Low/Medium/High), due dates, estimated duration chips (Hours & Minutes), and collapsible subtasks.
- 🎯 **Goal Tracking**: Link high-level targets to specific categories or exact activities with real-time progress aggregation.
- 🔁 **Habit Tracking & Streaks**: Pre-seeded catalog of 22 research-backed habits across Learning, Fitness, Health, Productivity, and Mindfulness, with daily completion toggles and animated streak flame counters.
- ⚡ **Natural Language Activity Logging**: 3-tier classification engine (Exact Dataset Lookup $\rightarrow$ Deterministic Keywords $\rightarrow$ Asynchronous Background Gemini Classification) ensuring instantaneous saving.
- 💬 **Grounded AI Coach**: Conversational mentorship powered by Google Gemini 2.5 Flash, strictly grounded in your last 30 days of activity metrics, top distractions, and productivity persona.
- 💖 **Emotional State & Reflection**: Track daily mood across 11 emotions with private reflection notes encrypted at rest using PostgreSQL `pgcrypto` symmetric encryption.
- 🧬 **Productivity DNA**: Algorithmic classification into one of 6 archetypes (*Consistent Grinder, Deep Learner, Focused Builder, Distracted Achiever, Burnout Risk, Balanced Performer*) with month-over-month history.
- 📖 **Life Story Synthesis**: Transform raw productivity numbers into an engaging, literary narrative across weekly, monthly, and yearly intervals.
- 🧪 **AI Productivity Simulator**: What-if scenario testing with interactive sliders to project score, consistency, and DNA shifts (requires 21+ active days).
- 🎁 **FocusFlow Wrapped**: Shareable Spotify-Wrapped-style summary cards for monthly, quarterly, and annual growth, exportable directly as PNG or PDF (requires 30+ active days).
- 📈 **Reports & Growth Timeline**: Interactive visual breakdown of category time distribution and chronological activity feeds.
- 🔐 **Hardened Authentication**: Email verification, session persistence, and password reset flows with intermediate token-landing protection to prevent email scanner burnout.

---

## Visual Product Walkthrough

### 📊 Executive Dashboard
The central command center. See your 7-day FocusFlow Score, consistency ratios, quick actions, and recent activities.
![Dashboard Overview](docs/screenshots/dashboard/overview.png)

### ✅ Task Management
Organize, estimate, and execute tasks with nested subtasks and priority tags.
![Tasks Management](docs/screenshots/tasks/task-list.png)

### 🎯 Goals & Milestones
Connect daily actions directly to overarching objectives with automated progress calculation.
![Goals Progress](docs/screenshots/goals/goal-progress.png)

### 🔁 Habits & Streaks
Cultivate daily routines using the curated habit catalog and build momentum with streak tracking.
![Habits Tracker](docs/screenshots/habits/habit-calendar.png)

### 🤖 Grounded AI Coach
Engage with an intelligent mentor that evaluates your verified logged hours and top distractions.
![AI Coach](docs/screenshots/ai-coach/chat-conversation.png)

### 📈 Reports & Analytics
Explore deep work trends, category breakdowns, and time distribution charts.
![Reports & Analytics](docs/screenshots/reports/weekly-report.png)

### 🔐 Secure Authentication & Recovery
Robust authentication flow with strong password validation, anti-enumeration safeguards, and intermediate verification landing pages.
| Sign In | Sign Up | Password Recovery |
| :---: | :---: | :---: |
| ![Sign In](docs/screenshots/authentication/login.png) | ![Sign Up](docs/screenshots/authentication/registration.png) | ![Forgot Password](docs/screenshots/authentication/forgot-password.png) |

### 👤 Profile & App Settings
Customize your display name, productivity persona, account settings, and switch between Light and Dark themes.
![Profile & Settings](docs/screenshots/settings/preferences.png)

---

## System Architecture

FocusFlow AI employs a modern, full-stack architecture with strict separation between the browser client, serverless server functions, and database services:

```mermaid
graph TD
    subgraph Client ["Client Tier (Browser)"]
        UI["React 19 + Tailwind CSS 4 UI"]
        TRouter["TanStack Router (Type-Safe Client Router)"]
        TQuery["TanStack Query (Cache & State)"]
        AuthAttacher["Client Auth Attacher (Bearer Token Injection)"]
    end

    subgraph Server ["Server Tier (Nitro Engine / TanStack Start)"]
        ServerFns["Server Functions (createServerFn)"]
        AuthMiddleware["requireSupabaseAuth Middleware"]
        ScoringEngine["Scoring & Persona Engine (scoring.ts)"]
        AIProvider["AI Provider Gateway (ai-provider.server.ts)"]
        CryptoPass["Encryption Key Derivation (SHA-256)"]
    end

    subgraph Backend ["Backend-as-a-Service (Supabase)"]
        SupaAuth["Supabase Auth (GoTrue JWT)"]
        PostgREST["PostgREST API Engine"]
        PG["PostgreSQL 16 Database"]
        PG_RLS["Row Level Security (auth.uid() = user_id)"]
        PG_Crypto["pgcrypto Extension (pgp_sym_encrypt)"]
        PG_Procs["Stored Procedures (compute_focusflow_score, streak)"]
    end

    subgraph AI ["External AI Provider"]
        GeminiAPI["Google Gemini 2.5 Flash API"]
    end

    UI --> TRouter
    TRouter --> TQuery
    TQuery --> AuthAttacher
    AuthAttacher -->|HTTP / JSON RPC with Bearer JWT| ServerFns

    ServerFns --> AuthMiddleware
    AuthMiddleware -->|Validate JWT Claims| SupaAuth

    ServerFns --> ScoringEngine
    ServerFns --> CryptoPass
    CryptoPass -->|pgp_sym_encrypt RPC| PG_Crypto

    ServerFns --> AIProvider
    AIProvider -->|Google Generative AI SDK (aiTimeoutSignal: 25s)| GeminiAPI

    ServerFns -->|Authenticated Supabase Client| PostgREST
    PostgREST --> PG_RLS
    PG_RLS --> PG
    PG --> PG_Procs
```

---

## Database Architecture (ERD)

The database schema is defined in `supabase/migrations/20260701000000_initial_schema.sql` and includes 17 tables, Row Level Security policies, stored procedures, and triggers:

```mermaid
erDiagram
    users ||--o| profiles : "has"
    users ||--o{ activities : "logs"
    users ||--o{ goals : "sets"
    users ||--o{ streaks : "maintains"
    users ||--o{ achievements : "earns"
    users ||--o{ ai_insights : "receives"
    users ||--o| productivity_dna : "possesses"
    users ||--o{ dna_history : "tracks"
    users ||--o{ life_stories : "generates"
    users ||--o{ user_habits : "builds"
    users ||--o{ habit_completions : "completes"
    users ||--o{ emotion_entries : "records"
    users ||--o{ tasks : "owns"
    users ||--o{ subtasks : "manages"

    user_habits ||--o{ habit_completions : "logs"
    habit_catalog ||--o{ user_habits : "templates"
    tasks ||--o{ subtasks : "contains"
```

---

## Tech Stack & Dependencies

| Technology | Layer | Purpose |
| :--- | :--- | :--- |
| **React 19** | Frontend | Modern concurrent UI library |
| **TypeScript 5.8** | Full-Stack | End-to-end type safety |
| **TanStack Start & Router** | Framework | Type-safe file-based routing & isomorphic server functions (`createServerFn`) |
| **Vite 7** | Bundler | Rapid HMR development and production asset bundling |
| **Nitro 3** | Server Engine | Universal deployment engine supporting Vercel and Cloudflare presets |
| **Supabase (PostgreSQL 16)** | BaaS | GoTrue authentication, relational tables, RLS, and `pgcrypto` encryption |
| **Tailwind CSS 4** | Styling | Utility-first styling with custom glassmorphism and aurora themes |
| **Google Gemini 2.5 Flash** | AI Core | Direct LLM integration via `@ai-sdk/google` for coaching and classification |
| **Recharts 2.15** | Data Viz | Dynamic charts for category distribution and productivity metrics |
| **html2canvas-pro & jsPDF** | Export Engine | Client-side export of FocusFlow Wrapped cards to PNG and PDF |

---

## Project Structure

```
FocusFlowAI/
├── .wrangler/                  # Cloudflare worker build metadata
├── docs/                       # Documentation, architecture diagrams & visual assets
│   ├── FocusFlowAI_Complete_Project_Journey.md   # Complete 16-chapter engineering narrative
│   ├── FocusFlowAI_Complete_Project_Journey.pdf  # Downloadable executive project journey PDF
│   ├── SCREENSHOT_INDEX.md     # Detailed index of all application visual captures
│   ├── diagrams/               # Source Mermaid diagram files (.mmd)
│   └── screenshots/            # Feature-organized application screenshots
├── scripts/
│   └── fix-nf3-nft.mjs         # Postinstall patch resolving @vercel/nft bundling conflicts
├── src/
│   ├── components/             # Reusable UI primitives (Radix) & AppShell layout
│   ├── hooks/                  # Client hooks (useTheme, useMobile)
│   ├── integrations/supabase/  # Client & server Supabase SDK, auth-middleware, types
│   ├── lib/                    # Isomorphic scoring logic, RPC functions, AI provider
│   │   ├── ai-provider.server.ts # Gemini client gateway with 25s timeout signal
│   │   ├── scoring.ts          # Pure mathematical scoring & persona derivation
│   │   └── *.functions.ts      # Domain-specific TanStack Start server functions
│   ├── routes/                 # File-based routes (15 authenticated views, auth flows)
│   └── styles.css              # Design tokens, CSS variables, glassmorphic styles
├── supabase/
│   ├── config.toml             # Supabase CLI project configuration
│   └── migrations/             # Consolidated, idempotent PostgreSQL 16 schema
├── package.json
└── vite.config.ts              # Nitro preset configuration & path aliases
```

---

## Prerequisites

- **Node.js**: `>= 22.12.0` (Tested on Node.js `v24.16.0`)
- **Package Manager**: `npm` (v10+)
- **Supabase Account**: A free Supabase project for PostgreSQL and Authentication
- **Google AI Studio Key**: A free Gemini API key from [https://aistudio.google.com/apikey](https://aistudio.google.com/apikey)

---

## Installation & Local Development Setup

### 1. Clone Repository & Install Dependencies
```bash
git clone https://github.com/pranavmoff/FocusFlowAI.git
cd FocusFlowAI
npm install
```
*(Note: `npm install` automatically triggers the `postinstall` script `node scripts/fix-nf3-nft.mjs` to ensure clean file tracing).*

### 2. Configure Environment Variables
Create a local `.env` file by copying `.env.example`:
```bash
cp .env.example .env
```
Populate `.env` with your actual credentials:
```env
# Supabase Configuration
SUPABASE_URL="https://your-project.supabase.co"
SUPABASE_PUBLISHABLE_KEY="your-anon-key"
SUPABASE_SERVICE_ROLE_KEY="your-service-role-key"

VITE_SUPABASE_URL="https://your-project.supabase.co"
VITE_SUPABASE_PUBLISHABLE_KEY="your-anon-key"
VITE_SUPABASE_PROJECT_ID="your-project-id"

# Local Development URL
VITE_SITE_URL="http://localhost:8080"

# Google Gemini API
GEMINI_API_KEY="your-gemini-api-key"
GEMINI_MODEL="gemini-2.5-flash"
```

### 3. Database Migration
In your Supabase project dashboard:
1. Navigate to **SQL Editor** $\rightarrow$ **New query**.
2. Paste the contents of `supabase/migrations/20260701000000_initial_schema.sql` and click **Run**.
3. Verify that 17 tables are created, including `profiles`, `activities`, `tasks`, and the pre-seeded `habit_catalog`.

### 4. Supabase Auth Configuration
In Supabase $\rightarrow$ **Authentication** $\rightarrow$ **URL Configuration**:
- **Site URL**: `http://localhost:8080` (or your production Vercel URL).
- **Redirect URLs**: Add:
  - `http://localhost:8080/auth/callback`
  - `http://localhost:8080/auth/recovery`
  - `http://localhost:8080/auth/confirm-email`

In Supabase $\rightarrow$ **Authentication** $\rightarrow$ **Emails** $\rightarrow$ **Templates**:
- Update **Confirm signup** link to: `{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=signup`
- Update **Reset Password** link to: `{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=recovery`

### 5. Start Development Server
```bash
npm run dev
```
Open `http://localhost:8080` in your browser.

---

## Available Scripts & Commands

All commands below exist in `package.json` and are verified:

- `npm run dev` — Starts the local Vite development server with HMR.
- `npm run build` — Compiles the client bundle and generates the default Nitro production build (`dist/`).
- `npm run build:dev` — Builds the application in development mode for debugging.
- `npm run preview` — Previews the production build locally.
- `npm run lint` — Runs ESLint across the codebase.
- `npm run format` — Formats source files using Prettier.
- `npx tsc --noEmit` — Type-checks all TypeScript files (verified with 0 errors).
- `NITRO_PRESET=vercel npm run build` — Compiles a Vercel Build Output API v3 bundle targeting Node.js 24.

---

## Deployment to Vercel

The application is pre-configured for automated Vercel deployments:

1. Import your GitHub repository at [https://vercel.com/new](https://vercel.com/new).
2. Under **Project Settings $\rightarrow$ Environment Variables**, configure all variables from `.env.example`.
3. Deploy. The project automatically detects Vercel's build environment and outputs a serverless lambda (`.vercel/output/functions/__server.func`) running on `nodejs24.x`.
4. Update `VITE_SITE_URL` in Vercel to match your production domain, and add that domain to Supabase Auth's Redirect URLs.

---

## Security Notes & Privacy Guardrails

- **Zero Secret Leakage:** `SUPABASE_SERVICE_ROLE_KEY` and `GEMINI_API_KEY` are isolated in `.server.ts` modules and never sent to browser bundles.
- **Row Level Security:** Strict PostgreSQL RLS guarantees that authenticated users can only read, write, or delete their own rows (`auth.uid() = user_id`).
- **Encrypted Journals:** Emotional reflection notes are encrypted at rest using PostgreSQL `pgcrypto` symmetric encryption with SHA-256 derived keys.
- **Anti-Scanner Tokens:** Verification links land on intermediate pages that require an explicit human click, protecting one-time OTP tokens from automatic email client scanners.
- **AI Timeout Shield:** All Gemini API requests are bounded by a 25-second `AbortSignal` timeout to prevent hanging serverless functions.

---

## Future Roadmap

- 📅 **Bidirectional Calendar Sync**: Native integration with Google Calendar and Outlook via CalDAV/OAuth.
- 📱 **Progressive Web App (PWA)**: Offline-first activity logging with automatic background sync.
- ⏰ **Proactive Coaching Notifications**: Morning schedule briefings and evening habit reminders.
- 👥 **Accountability Pods**: Shared goal tracking with friends without exposing private reflection notes.

---

## Author & Credits

Designed, architected, and built by **Pranav M**.
- **GitHub:** [@pranavmoff](https://github.com/pranavmoff)
- **Project URL:** [https://focus-flow-ai-main.vercel.app/](https://focus-flow-ai-main.vercel.app/)
