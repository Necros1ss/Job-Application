# Job Application & Recruitment Platform

[![CI](https://github.com/Necros1ss/Job-Application/actions/workflows/ci.yml/badge.svg)](https://github.com/Necros1ss/Job-Application/actions/workflows/ci.yml)

Full-stack Applicant Tracking System (ATS) and recruitment workflow platform built with **React 18 + Vite**, **Express.js**, **PostgreSQL 16**, and **Google Gemini AI**.

---

## Overview

Supports the full hiring lifecycle across **5 roles**:

| Role | Capabilities |
| :--- | :--- |
| **Candidate** | Search & filter jobs, save jobs, apply with PDF/DOC/DOCX CV upload, track pipeline status, accept/decline offers, message recruiters, view onboarding tasks & employee portal |
| **Recruiter** | Create/manage job posts, inspect applications with CV preview & notes/timeline, run on-demand AI CV screening, schedule interviews, extend offers, view live recruitment analytics, convert hires to employees |
| **HR Manager** | Oversee company jobs & moderation approvals, track recruiter performance, inspect hiring reports |
| **Interviewer** | View assigned upcoming/past interviews and submit structured candidate evaluations |
| **Admin** | View platform metrics, lock/unlock/soft-delete users, hide/unhide/delete job posts |

---

## Architecture

```mermaid
flowchart LR
    Browser["Browser (React 18 + Vite)"] -->|HTTP / SSE| Nginx["Nginx Reverse Proxy"]
    Nginx -->|/api/*| API["Express.js API"]
    Nginx -->|/api/notifications/stream| API

    API --> DB[("PostgreSQL 16")]
    API --> FS["Local Uploads (/uploads)"]
    API --> Gemini["Google Gemini API"]
    API --> SMTP["Nodemailer (SMTP)"]
```

- **Backend**: `backend/src/` (`routes/`, `controllers/`, `services/`, `repositories/`, `validators/`, `middlewares/`, `utils/`, `config/`)
- **Migrations**: `backend/migrations/001..014_*.sql` (single source of truth, run transactionally per file via `backend/scripts/migrate.js`)
- **Frontend**: `frontend/src/` (`Pages/`, `Components/`, `hooks/`, `lib/api/`, `store/`, `utils/`)

---

## Key Engineering Highlights

- **Real PostgreSQL ACID transactions**: All multi-step workflows (`signup`, `resetPassword`, `changePassword`, `scheduleInterview`, `updateInterview`, `deleteInterview`, `submitEvaluation`, `sendMessage`, `applyForJob`, `offer`, `acceptOffer`, `declineOffer`) pass a shared `client` inside `BEGIN`/`COMMIT`/`ROLLBACK` and use `SELECT ... FOR UPDATE` on password reset and refresh tokens to prevent race conditions.
- **Explicit Application Pipeline State Machine**: `applied` → `reviewed` → `scheduled_interview` → `offer` → `accepted` / `declined` (plus `rejected`). Candidates can only accept/decline when status is `'offer'` (`409 Conflict` otherwise).
- **Auth Token Hardening**: Short-lived in-memory JWT access tokens paired with `httpOnly` refresh cookies (configurable via `COOKIE_SECURE` / `COOKIE_SAMESITE`; defaults to `"lax"` for same-origin/Docker and supports `"none"` + `secure` for cross-origin production). Both refresh tokens and password reset tokens are stored as **SHA-256 hashes** in PostgreSQL with token rotation on refresh, revocation on logout/password change, and `is_locked`/`is_deleted` enforcement (`403`). Separate rate limiters protect `/api/auth` vs `/api/auth/refresh`, and frontend API client deduplicates concurrent `401` refreshes via a single-flight promise.
- **One-Time SSE Notification Tickets**: Clients request a 30-second single-use ticket via `POST /api/notifications/ticket` (Bearer auth) instead of exposing JWTs in URL query strings, capped at 5 concurrent streams per user with safe heartbeat cleanup and dedicated Nginx unbuffered proxying.
- **CV Upload & AI Screening Safeguards**: Upload validates extension, MIME type, and file magic bytes (`%PDF-`, `PK\x03\x04`, OLE2) and cleans up disk files on validation/DB failure. AI screening runs strictly on demand via `POST /api/applications/recruiter/:id/ai-screen` (never on `GET`), enforces `CV_UPLOAD_DIR` path-traversal containment with `fs.stat`, wraps candidate text in XML delimiters with `systemInstruction` against prompt injection, applies a 20s timeout via `AbortController`, and destroys `PDFParse` resources in `finally`.
- **Automated CI**: GitHub Actions (`.github/workflows/ci.yml`) runs migrations and Vitest integration/unit tests against `postgres:16-alpine` plus the Vite production build on every push and PR.

---

## Screenshots

![Job Search](docs/screenshots/job-search.png)
![Recruiter Dashboard & Analytics](docs/screenshots/recruiter-dashboard.png)
![Application Detail & AI Screening](docs/screenshots/ai-screening.png)
![Candidate Offer Flow](docs/screenshots/candidate-offer.png)

---

## Local Setup

### Prerequisites
- Node.js 20+ (CI uses Node 22)
- Docker Desktop (for PostgreSQL 16)

### Steps

```bash
# 1. Install workspace dependencies
npm install

# 2. Create environment files (replace <username>:<password> in backend/.env DATABASE_URL, e.g. postgres:postgres123 for local Docker DB)
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env

# 3. Start PostgreSQL (port 5433 -> 5432, DB name: job_tracker)
npm run db:up

# 4. Run migrations
npm run migrate

# 5. (Optional, local dev only) Seed demo accounts & sample jobs
npm run seed-demo --prefix backend
npm run seed-jobs --prefix backend

# 6. Start backend (5000) and frontend (5173)
npm run dev
```

#### Demo Accounts (local dev after running `seed-demo`)

| Role | Email | Password |
| :--- | :--- | :--- |
| **Candidate** | `candidate.demo@example.com` | `Password123` |
| **Recruiter** | `recruiter.demo@example.com` | `Password123` |
| **Admin** | `admin.demo@example.com` | `Password123` |
| **HR Manager** | `hr.demo@example.com` | `Password123` |
| **Interviewer** | `interviewer.demo@example.com` | `Password123` |

Health check: `http://localhost:5000/api/health` (executes `SELECT 1` against PostgreSQL; returns `503` if DB is unreachable).

---

## Environment Variables

### `backend/.env` (from `backend/.env.example`)
```env
DATABASE_URL=postgresql://<username>:<password>@localhost:5433/job_tracker
JWT_SECRET=your_jwt_access_secret_here
JWT_REFRESH_SECRET=your_jwt_refresh_secret_here
PORT=5000
NODE_ENV=development
CLIENT_ORIGIN=http://localhost:5173
RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX=100
MAIL_HOST=smtp.gmail.com
MAIL_PORT=587
MAIL_USER=your_smtp_username
MAIL_PASS=your_smtp_password
MAIL_FROM=Job Tracker <noreply@example.com>
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-2.5-flash
MAX_FILE_SIZE_MB=20
```

### `frontend/.env` (from `frontend/.env.example`)
```env
VITE_API_URL=http://localhost:5000/api
```

---

## Docker Compose

```bash
docker compose up --build
```

| Service | Host Port | Description |
| :--- | :---: | :--- |
| `db` | `5433` | PostgreSQL 16 (`job_tracker`) with persistent `pg_data` volume |
| `backend` | `5000` | Express API (`npm ci --omit=dev` from `backend/package-lock.json`, runs `scripts/migrate.js` automatically on boot with fail-fast migrations and graceful shutdown) |
| `frontend` | `5173` | Nginx serving Vite build with `/api/` and unbuffered `/api/notifications/stream` proxy |

> For static frontend hosting on Vercel, `vercel.json` lives at the repo root (SPA fallback rewrite to `/index.html`). Keep Vercel's **Root Directory** as `.` or place a matching `vercel.json` inside `frontend/` if overriding Root Directory.

---

## Testing & Verification

```bash
# Run backend unit & PostgreSQL integration tests (Vitest + Supertest)
npm test

# Lint frontend (ESLint)
npm run lint:frontend

# Production build frontend
cd frontend && npm run build
```

> Integration tests require a migrated PostgreSQL database reachable via `backend/.env` `DATABASE_URL` (e.g. `npm run db:up && npm run migrate`). AI screening unit tests mock `@google/generative-ai` and require no external API key.

---

## API Overview

| Base Route | Description |
| :--- | :--- |
| `/api/auth` | Signup, login, refresh token rotation, logout, forgot/reset password, change password |
| `/api/users` | Profile, avatar/logo upload, notification preferences, account deletion |
| `/api/job-posts` | Public search/filter/pagination (active jobs only), recruiter CRUD |
| `/api/saved-jobs` | Candidate saved job bookmarking |
| `/api/applications` | Candidate apply/track/accept/decline offer; recruiter pipeline, notes, rating, CV download, on-demand AI screening, analytics |
| `/api/interviews` | Scheduling, updates, cancellation, interviewer listing & evaluations |
| `/api/messages` | Recruiter-to-candidate messaging & candidate inbox |
| `/api/notifications` | One-time ticket issuance (`POST /ticket`) & SSE stream (`GET /stream`) |
| `/api/onboarding` | Accepted-application onboarding checklists |
| `/api/employees` | Candidate-to-employee conversion, attendance & leave requests |
| `/api/hr-manager` | HR Manager dashboard, job moderation, recruiter metrics & reports |
| `/api/admin` | Platform stats, user lock/unlock/soft-delete, job moderation |
