# Scan2Cal — Scan It. Schedule It.

Turn timetables, deadlines and documents into Google Calendar events in seconds.

Scan2Cal is a full-stack web app: take a photo (or upload images/PDFs) of a university
timetable, exam schedule, assignment list or event poster, let AI extract every date,
time and venue, review and edit the events, then sync them straight into **your own**
Google Calendar — or export an `.ics` file instead.

**No accounts. No database.** You only connect your Google account when you want to
save events, and everything lands in your calendar, not ours.

---

## Table of contents

1. [What's inside](#whats-inside)
2. [Requirements](#requirements)
3. [1. Install dependencies](#1-install-dependencies)
4. [2. Run the project in VS Code](#2-run-the-project-in-vs-code)
5. [3. Obtain an ILMU API key](#3-obtain-an-ilmu-api-key)
6. [4. Configure ILMU Vision](#4-configure-ilmu-vision)
7. [5. Create a Google Cloud project](#5-create-a-google-cloud-project)
8. [6. Enable the Google Calendar API](#6-enable-the-google-calendar-api)
9. [7. Configure Google OAuth](#7-configure-google-oauth)
10. [8. Configure environment variables](#8-configure-environment-variables)
11. [9. Push the project to GitHub](#9-push-the-project-to-github)
12. [10. Deploy to Railway](#10-deploy-to-railway)
13. [11. Configure the Railway domain](#11-configure-the-railway-domain)
14. [12. Configure Google OAuth redirect URLs](#12-configure-google-oauth-redirect-urls)
15. [13. Troubleshooting common errors](#13-troubleshooting-common-errors)
16. [14. Preparing Google OAuth verification for public release](#14-preparing-google-oauth-verification-for-public-release)
17. [Testing](#testing)
18. [Project structure](#project-structure)
19. [Privacy — how documents are processed](#privacy--how-documents-are-processed)

---

## What's inside

| Feature | Status |
|---|---|
| Camera capture, multi-image & PDF upload, drag & drop, crop & rotate | ✅ Working |
| AI extraction via ILMU Vision (`ilmu-vision-v1.3` by default) | ✅ Working — needs `ILMU_API_KEY` |
| English + Bahasa Melayu, Malaysian date/time formats | ✅ Working |
| Recurring weekly/daily/monthly events with semester end dates & excluded dates | ✅ Working |
| Event review: edit, select, colours, reminders, duplicates & conflict detection | ✅ Working |
| Google sign-in (OAuth 2.0 + PKCE), calendar picker, sync, account switch | ✅ Working — needs Google credentials |
| ICS export | ✅ Working |
| PWA (installable on mobile), light/dark, mobile responsive | ✅ Working |

**Cannot be tested without credentials:** real AI scanning (needs `ILMU_API_KEY`) and
real Google sign-in/sync (needs `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`). Everything
else works out of the box, and the app shows honest error messages when credentials
are missing. The automated test suite uses **mocked** API responses — mocks are clearly
labelled in the test files and are never presented as real functionality.

---

## Requirements

- **Node.js 18 or newer** (Node 20+ recommended) — check with `node --version`
- A **GitHub** account (for source control & Railway deployment)
- A free **ILMU** account (for the AI scanner)
- A free **Google Cloud** account (for Calendar access)
- A **Railway** account (for hosting)

---

## 1. Install dependencies

Open a terminal in the project folder and run:

```bash
npm install
```

That's it — this installs Next.js, React, Tailwind CSS, the Google/ILMU service code,
FullCalendar and everything else defined in `package.json`.

## 2. Run the project in VS Code

1. Open the `Scan2Cal` folder in VS Code (**File → Open Folder**).
2. Recommended extensions: the **ESLint** and **Tailwind CSS IntelliSense** extensions
   (VS Code will suggest them).
3. Open a terminal inside VS Code (**Terminal → New Terminal**).
4. Create your local environment file (see [section 8](#8-configure-environment-variables)
   for what goes in it — you can start with just `AUTH_SECRET` to explore the UI):
   ```bash
   cp .env.example .env
   ```
5. Start the development server:
   ```bash
   npm run dev
   ```
6. Open **http://localhost:3000** in your browser. You'll be redirected to the Home page.

Other useful commands:

| Command | What it does |
|---|---|
| `npm run build` | Creates the production build |
| `npm run start` | Runs the production build locally |
| `npm run test` | Runs the automated test suite (92 tests, mocked APIs) |
| `npm run typecheck` | Checks TypeScript types |

## 3. Obtain an ILMU API key

1. Go to the ILMU platform and sign up / log in (see your ILMU console dashboard).
2. Open the **API Keys** section of your dashboard.
3. Click **Create API key**, give it a name (e.g. "scan2cal") and copy the key.
4. Store it somewhere safe — it's shown only once.

The API follows the official ILMU documentation at **docs.ilmu.ai**: it is
OpenAI-compatible, with base URL `https://api.ilmu.ai/v1`. Vision-capable models accept
images as base64 data URLs inside `image_url` content parts (limit: 20 MB per image,
25 MB per request). This app uses **`ilmu-vision-v1.3`** by default (OCR-specialised);
`ilmu-vision-v2.2` or the multimodal `ilmu-mini-v3.3`/`ilmu-v3.1` can be set via
`ILMU_VISION_MODEL`.

## 4. Configure ILMU Vision

Add to your `.env`:

```env
ILMU_API_KEY=sk-your-key-here
ILMU_BASE_URL=https://api.ilmu.ai/v1
ILMU_VISION_MODEL=ilmu-vision-v1.3
```

Verify it works: restart `npm run dev`, then open
**http://localhost:3000/api/health** — `"ilmuConfigured"` should now be `true`.
Then scan any timetable image from the Scan page.

## 5. Create a Google Cloud project

1. Go to **https://console.cloud.google.com** and sign in with your Google account.
2. At the top, click the project dropdown → **New project**.
3. Name it (e.g. "Scan2Cal") → **Create**.
4. Make sure the new project is selected in the dropdown.

## 6. Enable the Google Calendar API

1. In the Cloud Console, open the menu → **APIs & Services → Library**.
2. Search for **"Google Calendar API"**.
3. Click it → **Enable**.

## 7. Configure Google OAuth

1. Go to **APIs & Services → OAuth consent screen** (or the newer "Google Auth Platform"
   → "Branding" page).
2. Choose **External** → fill in the app name ("Scan2Cal"), your email as support email,
   and your email as a test user. Save.
   - While in *testing* mode, Google shows an "unverified app" warning only to users who
     aren't listed as test users — add your own email as a test user (see
     [section 14](#14-preparing-google-oauth-verification-for-public-release) before
     going public).
3. Go to **APIs & Services → Credentials → Create credentials → OAuth client ID**.
4. Application type: **Web application**.
5. Under **Authorized redirect URIs**, add:
   ```
   http://localhost:3000/api/auth/google/callback
   ```
   (You'll add the Railway URL later in [section 12](#12-configure-google-oauth-redirect-urls).)
6. Click **Create** and copy the **Client ID** and **Client Secret**.

Scan2Cal requests only these scopes (the minimum needed):
`calendar.events`, `calendar.readonly`, `userinfo.email`, `userinfo.profile`.

## 8. Configure environment variables

Edit `.env` (localhost values):

```env
# ILMU Vision (AI scanning)
ILMU_API_KEY=sk-your-key-here
ILMU_BASE_URL=https://api.ilmu.ai/v1
ILMU_VISION_MODEL=ilmu-vision-v1.3

# Google OAuth
GOOGLE_CLIENT_ID=xxxx.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=xxxx
GOOGLE_REDIRECT_URI=http://localhost:3000/api/auth/google/callback

# Security — generate a long random string, e.g. with:
#   node -e "console.log(require('crypto').randomBytes(32).toString('hex')"
AUTH_SECRET=your-long-random-secret-at-least-32-chars
APP_URL=http://localhost:3000
```

Restart `npm run dev` after changing `.env`.

> **Never commit `.env` to GitHub.** It's already listed in `.gitignore`.

## 9. Push the project to GitHub

1. Create a new repository on **https://github.com/new** (name it e.g. `scan2cal`,
   leave it empty — no README/license, we already have ours).
2. In the project folder:
   ```bash
   git init
   git add .
   git commit -m "Scan2Cal initial release"
   git branch -M main
   git remote add origin https://github.com/YOUR-USERNAME/scan2cal.git
   git push -u origin main
   ```
3. Double-check: **Settings → Secrets is not needed** — your secrets live only in `.env`
   (never committed) and later in Railway variables.

## 10. Deploy to Railway

1. Go to **https://railway.app** and sign in with GitHub.
2. **New Project → Deploy from GitHub repo** → pick your `scan2cal` repository.
3. Railway detects Next.js automatically (the repo includes `railway.json` with the
   build/start commands and a `/api/health` health check).
4. Before the first deploy succeeds, set the environment variables:
   **Variables → New Variable**, add every variable from your `.env`:
   - `ILMU_API_KEY`, `ILMU_BASE_URL`, `ILMU_VISION_MODEL`
   - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`
   - `AUTH_SECRET` (generate a fresh one for production)
   - `APP_URL` = your Railway domain from step 11 (see below)
5. Click **Deploy** / wait for the automatic deployment.

Notes about how the app runs on Railway:

- The start command is `npm run start`, which binds to **0.0.0.0** and respects
  Railway's dynamic `PORT`.
- A **health check** hits `/api/health` (reports config status, no auth needed).
- There is **no database** — sessions are signed cookies, settings live in the
  browser, events live in `sessionStorage` during a scan.
- The service is tuned for the **lowest resource tier**: PDFs are converted to images
  **in the browser** (never on the server), scans are capped at 8 images / 15 MB per
  image, and no files are written to disk.

## 11. Configure the Railway domain

1. In your Railway service, open **Settings → Networking → Generate Domain**
   (or attach a custom domain under **Custom Domains**).
2. You'll get a URL like `https://scan2cal-production-xxxx.up.railway.app`.
3. Set (or update) the `APP_URL` and `GOOGLE_REDIRECT_URI` variables to use this URL
   — see the next section.
4. Changing variables triggers a redeploy automatically.

## 12. Configure Google OAuth redirect URLs

1. Back in **Google Cloud Console → Credentials → your OAuth client**.
2. Under **Authorized redirect URIs**, add your Railway callback URL:
   ```
   https://YOUR-RAILWAY-DOMAIN/api/auth/google/callback
   ```
3. Keep `http://localhost:3000/api/auth/google/callback` too, so local development
   still works.
4. In Railway, set:
   ```env
   APP_URL=https://YOUR-RAILWAY-DOMAIN
   GOOGLE_REDIRECT_URI=https://YOUR-RAILWAY-DOMAIN/api/auth/google/callback
   ```
5. If you use a custom domain, repeat with that exact URL (https, no trailing slash).

## 13. Troubleshooting common errors

| Problem | Likely cause / fix |
|---|---|
| "The scanning service is not configured" | `ILMU_API_KEY` missing in the running environment. Set it and redeploy/restart. |
| "The scanning service rejected its API key" | Wrong or revoked ILMU key. Create a new one in the ILMU dashboard. |
| "The scanning service is busy (rate limited)" | ILMU API usage limit reached — wait a minute and retry. |
| Scan finds no events | Photo too blurry/dark, or the page is not a schedule. Retake, crop closer, improve lighting. Uncertain fields are highlighted for you to confirm. |
| "Google sign-in failed: redirect_uri_mismatch" | `GOOGLE_REDIRECT_URI` doesn't exactly match the URI registered in Google Cloud (check https vs http, trailing slash, domain spelling). |
| "Sign-in verification failed (invalid state)" | OAuth cookies were blocked or expired (>10 min). Retry the sign-in. |
| "Your Google session has expired" | Session is older than the token lifetime and can't be refreshed — click Connect again. |
| Events synced as duplicates | The duplicate guard compares title + start time; edit the title or start time of the new event, or untick "check duplicates" behaviour by editing the event. |
| "app not verified" warning from Google | Expected while your OAuth consent screen is in *testing* mode — add your users as test users, or complete verification (next section). |
| Railway deploy fails at build | Check **Deployments → View Logs**. Usually a missing env var or Node version issue (Railway default is fine). |
| App is slow on Railway / memory warnings | You're likely above the lowest tier: keep scans ≤ 8 images, restart the service (Settings → Restart). PDF→image conversion already happens in the browser, not on the server. |
| "Too many scans / syncs" | Built-in rate limiting (10/min per IP). Wait a minute. |
| Port errors on Railway | Handled automatically — the start script binds `0.0.0.0` and uses `$PORT`. Don't hardcode ports. |

## 14. Preparing Google OAuth verification for public release

While your consent screen is in **Testing** mode, only users you add under
**Audience → Test users** can sign in, and refresh tokens expire after 7 days. To open
Scan2Cal to everyone:

1. Switch the OAuth consent screen to **In production** (Google Auth Platform →
   Audience).
2. Because Scan2Cal uses the `calendar.events` scope (a *sensitive* scope), Google
   requires **verification**:
   - Submit the OAuth verification form from the Cloud Console
     (**APIs & Services → OAuth consent screen → Submit for verification**).
   - Prepare: your app's homepage (Railway URL), privacy policy (Scan2Cal ships one at
     `/privacy` — link it), a short demo video (a screen recording of: connect Google →
     scan a document → review events → sync to calendar), and justification text for
     each scope ("Scan2Cal adds the events the user scanned to their own calendar").
   - Google typically responds within a few days to weeks.
3. Alternatively, stay in Testing mode and just add users as **test users** — fine for
   personal use or a small class/team.

---

## Testing

```bash
npm run test        # 92 automated tests (mocked AI + Google responses)
npm run typecheck   # TypeScript
npm run build       # production build
```

The test suite covers: Malaysian/English date & time parsing (`8.30 pagi`, `2.30
petang`, `15 Mac 2026`), recurrence expansion (weekly classes, semester breaks,
excluded dates), AI-response validation (malformed JSON, invented values, injection
attempts), duplicate & conflict detection, ICS export escaping, session
sealing/tampering, rate limiting, and the ILMU/Google service request formats using
mocked fetch.

Manual test checklist (needs real credentials): camera capture → scan → edit → sync →
verify events in Google Calendar; ICS export; account switch/disconnect; PWA install
on Android/iOS.

## Project structure

```
public/
  assets/            # logos, icons, images, illustrations (replace with your Figma exports)
  pdfjs/             # pdf.js worker (served statically)
  manifest.json, sw.js, robots.txt
src/
  app/
    home/ scan/ review/ settings/ privacy/    # pages
    api/scan|auth|calendar|health/            # backend routes
  components/
    layout/ navigation/ scanner/ calendar/ ui/
  services/
    ilmu/            # ILMU Vision API client
    google/          # Google OAuth + Calendar API client
  hooks/ utils/ types/ config/ styles/
tests/               # Vitest suite (mocked)
scripts/             # PWA icon generator
railway.json, .env.example, README.md
```

## Privacy — how documents are processed

When you scan: images are processed in your browser (crop/rotate, PDF→image), sent
over HTTPS to the ILMU Vision API with your timezone/language, validated on our server
and returned to your browser. **Images are never stored** — they exist only in memory
during the request. Google tokens live in a signed httpOnly session cookie for at most
7 days; reviewed events live in your browser's sessionStorage. Full details are on the
in-app **/privacy** page.

Scan2Cal never adds anything to your calendar without your explicit confirmation, and
the AI is instructed never to invent dates — uncertain values are flagged for you to
verify.
