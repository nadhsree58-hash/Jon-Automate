# JobPilot — Production Node.js + Playwright Worker

Full-stack starter project pairing the **JobPilot** n8n-style UI with a real **Node.js + Express + Playwright** automation backend, persistent browser sessions, and JD-based resume tailoring.

## Quick Start

1. **Install dependencies & Playwright Chromium:**
   ```bash
   npm install
   npm run install-browsers
   cp .env.example .env
   ```

2. **Save your logged-in portal sessions (one-time, no hardcoded passwords):**
   ```bash
   npm run login
   # or a single portal:
   node scripts/save-sessions.js linkedin
   node scripts/save-sessions.js naukri
   ```
   A visible browser opens so you can log in (including OTP/2FA). Press `ENTER` in the terminal to save `sessions/<portal>.json`.

3. **Start the server & UI:**
   ```bash
   npm start
   ```
   Open `http://localhost:3000`.

## API Endpoints

- `GET  /api/health` — Server status, `DRY_RUN` mode, and detected saved sessions.
- `GET  /api/stream` — Live Server-Sent Events (SSE) execution log stream.
- `GET  /api/applications` — Stored application history & daily per-portal counts.
- `POST /api/resume/upload` — Multipart upload (`resume` field) for master resume.
- `POST /api/resume/tailor` — Generates a JD-tailored resume (uses `OPENAI_API_KEY` if set, otherwise built-in keyword optimizer).
- `POST /api/workflow/execute` — Runs the Playwright worker across selected portals.

## Safety & Compliance

- **`DRY_RUN=true` is enabled by default** in `.env.example` so you can verify screenshots in `logs/` and confirm DOM selectors safely before setting `DRY_RUN=false`.
- Keep `MIN_DELAY_MS` / `MAX_DELAY_MS` generous and respect daily portal limits (`PORTAL_LINKEDIN_LIMIT`, `PORTAL_NAUKRI_LIMIT`).
- Automated applying may violate portal Terms of Service—review screening questions and keep human-in-the-loop oversight enabled.
- Never commit `sessions/*.json`, `uploads/`, or `.env` to Git.

## Supabase Setup (Phone-Friendly, 3 Minutes)

1. Open [supabase.com](https://supabase.com/dashboard) on your phone and tap **New Project** (Free Tier).
2. Go to **SQL Editor → New Query**, paste `supabase/schema.sql`, and tap **Run**.
3. Go to **Storage → New Bucket** and create a **private** bucket named `resumes`.
4. Copy **Project URL** and **Service Role Key** from **Project Settings → API** into your `.env` (or Render/Railway environment variables). The worker automatically syncs applications to Supabase when those variables are set.
