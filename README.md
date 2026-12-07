<div align="center">

<img src="public/assets/logos/logo-mark.svg" alt="Scan2Cal logo" width="96" />

# Scan2Cal

**Scan It. Schedule It.**

Turn timetables, deadlines and documents into Google Calendar events — in seconds.

[![Live App](https://img.shields.io/badge/Live_App-scan2cal--production.up.railway.app-2563eb?style=flat-square)](https://scan2cal-production.up.railway.app/home)
[![ILMUcode: Jom Bina Hackathon 2026](https://img.shields.io/badge/ILMUcode-Jom_Bina_Hackathon_2026-7c3aed?style=flat-square)](#hackathon-information)

[![Next.js 14](https://img.shields.io/badge/Next.js-14-black?style=flat-square&logo=next.js)](https://nextjs.org/)
[![React 18](https://img.shields.io/badge/React-18-61dafb?style=flat-square&logo=react)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.6-3178c6?style=flat-square&logo=typescript)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3.4-38bdf8?style=flat-square&logo=tailwindcss)](https://tailwindcss.com/)
[![ILMU Vision](https://img.shields.io/badge/AI-ILMU_Vision_v1.3-7c3aed?style=flat-square)](https://docs.ilmu.ai)
[![Google Calendar API](https://img.shields.io/badge/Google-Calendar_API-4285F4?style=flat-square&logo=googlecalendar&logoColor=white)](https://developers.google.com/calendar)
[![Railway](https://img.shields.io/badge/Deployed_on-Railway-0B071D?style=flat-square&logo=railway)](https://railway.app)
[![Tests](https://img.shields.io/badge/Tests-178_passing-4ade80?style=flat-square)](#testing)
[![PWA](https://img.shields.io/badge/PWA-Installable-5A0FC8?style=flat-square)](https://web.dev/progressive-web-apps/)

**Live application:** <https://scan2cal-production.up.railway.app/home>

</div>

---

## About Scan2Cal

Every semester starts the same way: you receive your timetable as a photo in a class group chat, an exam schedule as a PDF, or a list of assignment deadlines buried in a course outline. Getting all of that into your calendar means typing every single entry by hand — dates, times, venues, week after week. Most people give up halfway, and deadlines slip.

Scan2Cal removes that work entirely. Snap a photo or upload an image/PDF of any timetable, exam schedule, assignment list, event poster or work roster. AI reads the document, extracts every date, time and venue, and turns them into calendar events you can review, edit and sync straight into **your own** Google Calendar — or export as an `.ics` file for any other calendar app.

**No accounts. No database.** You connect your Google account only when you want to save events, and everything lands in your calendar, not ours.

## Problem statement

- **Manual data entry is slow and error-prone.** A weekly university timetable can contain 15–20 sessions; typing each one into a calendar takes the better part of an hour, and one mistyped time can mean a missed class.
- **Schedules arrive in unstructured formats.** Photos in group chats, printed notices, PDF posters and screenshots — none of them are calendar-readable.
- **Existing solutions don't understand real documents.** Generic OCR gives you raw text, not structured events with dates, times, recurrence and venues.
- **Students and workers in Malaysia juggle mixed formats.** Documents mix English and Bahasa Melayu, and date formats like `15 Mac 2026`, `8.30 pagi` and `2.30 petang` are common.

## Our solution

Scan2Cal is a focused, end-to-end pipeline from **paper to calendar**:

1. **Capture** — camera, file upload or drag-and-drop; crop and rotate in the browser; PDFs are converted to images on-device.
2. **Understand** — ILMU Vision reads the document and returns structured events, tuned for Malaysian formats and both English and Bahasa Melayu.
3. **Review** — every extracted event is shown for confirmation; uncertain fields are flagged, duplicates and calendar conflicts are highlighted.
4. **Sync** — events land in the user's own Google Calendar with colours, reminders and weekly recurrence — or export as `.ics`.

The AI is instructed to extract **only what is visibly present** and to flag anything it is unsure about, so nothing is invented without the user seeing it.

## Key features

| Feature | Detail |
|---|---|
| Camera, upload & drag-and-drop | Capture with the device camera, or upload up to 8 images (JPG/PNG/WEBP) per scan |
| PDF support | PDFs up to 20 MB / 30 pages, converted to images **in the browser** — never on the server |
| Image editor | Crop and rotate before scanning, for off-angle photos |
| AI extraction via ILMU Vision | Structured events with title, date, times, venue, category and confidence |
| English & Bahasa Melayu | Malaysian date/time formats (`15 Mac 2026`, `8.30 pagi`, `2.30 petang`) |
| Recurring events | Weekly/daily/monthly recurrence, semester end dates and excluded dates (e.g. study breaks) |
| Review & edit | Edit any field, select/deselect events, set colours and reminders before saving |
| Duplicate & conflict detection | Warns when a similar event already exists or overlaps another |
| Google Calendar sync | OAuth 2.0 + PKCE sign-in, calendar picker, per-event sync results with links |
| ICS export | Download a standard `.ics` file for Apple Calendar, Outlook and others |
| Installs as a PWA | Add to home screen on mobile; light/dark themes; fully responsive |
| Privacy-first | No database, no stored images; tokens in signed httpOnly cookies; in-app privacy page |

## How it works

1. **Upload or photograph** a timetable, schedule or poster on the Scan page (PDFs become images automatically).
2. **AI scans the document** — ILMU Vision extracts every event, infers years for year-less dates, and marks uncertain fields.
3. **Review the results** — check flagged fields, edit anything, set reminders and colours, deselect what you don't need.
4. **Connect Google** (one click) and **sync** — events are created in the calendar you choose, with duplicate protection.
5. Or **export an `.ics` file** and import it into any calendar app instead.

## Technology stack

| Layer | Technology | Role |
|---|---|---|
| Framework | [Next.js 14](https://nextjs.org/) (App Router) | Full-stack web application — pages and API routes in one codebase |
| UI | [React 18](https://react.dev/), [Tailwind CSS](https://tailwindcss.com/), [Framer Motion](https://www.framer.com/motion/), [Lucide](https://lucide.dev/) | Component UI, styling, motion and iconography |
| Calendar view | [FullCalendar](https://fullcalendar.io/) | In-app calendar preview of extracted events |
| PDF processing | [pdf.js](https://mozilla.github.io/pdf.js/) | Client-side PDF-to-image conversion |
| AI scanning | **ILMU Vision** (`ilmu-vision-v1.3`) | Core extraction engine — reads uploaded images and returns structured events |
| Calendar integration | [Google Calendar API v3](https://developers.google.com/calendar) | OAuth 2.0 + PKCE sign-in and event creation in the user's calendar |
| Language | [TypeScript](https://www.typescriptlang.org/) | Type safety across the entire codebase |
| Testing | [Vitest](https://vitest.dev/) | 178 automated tests across 13 files (mocked external APIs) |
| Deployment | [Railway](https://railway.app) | Hosting and CI/CD with health checks (`/api/health`) |
| Design | [Figma](https://www.figma.com/) | UI/UX design — clean, minimal, mobile-first |

## How ILMU AI powers Scan2Cal

Scan2Cal was built with, and runs on, ILMU AI end to end:

- **ILMUcode (GLM 5.3)** — the AI coding assistant used throughout development: architecture and code generation, implementation, debugging, security hardening and problem-solving. The entire codebase in this repository was developed with ILMUcode as the pair-programming partner.
- **ILMU Vision (`ilmu-vision-v1.3`)** — the core AI scanning technology. It analyses uploaded images via the ILMU API (`api.ilmu.ai/v1`, OpenAI-compatible), recognises timetable information and extracts structured scheduling details — titles, dates, times, venues, categories and weekly recurrence — in English and Bahasa Melayu. A strict system prompt forbids inventing dates and requires uncertain values to be flagged, which drives the review step.
- **Google Calendar API** — turns the extracted events into real calendar entries in the user's own calendar.

## System architecture and workflow

Scan2Cal is deliberately **database-free**: images are processed in the browser, validated on the server, passed to ILMU Vision in memory, and never stored. Reviewed events survive the OAuth redirect via `sessionStorage`; Google tokens live in a signed, httpOnly session cookie.

```mermaid
flowchart TD
    A[User uploads photo / PDF] --> B[Browser: crop, rotate,<br/>PDF converted to images via pdf.js]
    B --> C[POST /api/scan<br/>images as base64 data URLs]
    C --> D{Server-side validation<br/>mime, size, count, rate limit}
    D -- rejected --> E[4xx error with<br/>actionable message]
    D -- accepted --> F[ILMU Vision API<br/>model: ilmu-vision-v1.3]
    F --> G[Structured JSON events<br/>dates, times, venues, recurrence,<br/>uncertain fields flagged]
    G --> H[Server-side response validation<br/>schema + anti-hallucination checks]
    H --> I[Review page: user confirms,<br/>edits, sets reminders & colours]
    I --> J{Sync or export?}
    J -- Google Calendar --> K[Google OAuth 2.0 + PKCE]
    K --> L[Duplicate & conflict check<br/>against existing events]
    L --> M[Google Calendar API v3<br/>events.created in user's calendar]
    M --> N[Per-event sync results<br/>with links to created events]
    J -- Export --> O[.ics file download<br/>for any calendar app]
```

<details>
<summary><strong>Project structure</strong></summary>

```
src/
  app/
    home/ scan/ review/ settings/ privacy/    # pages (Next.js App Router)
    api/scan|auth|calendar|health/            # backend routes
  components/
    scanner/ calendar/ navigation/ layout/ ui/
  services/
    ilmu/          # ILMU Vision API client
    google/        # Google OAuth + Calendar API client
  hooks/ utils/ types/ config/ styles/
tests/             # Vitest suite (mocked external APIs)
public/            # PWA manifest, service worker, icons, pdf.js worker
railway.json       # Railway build/deploy + healthcheck config
```

</details>

## Application screenshots

> **[SCREENSHOT PLACEHOLDER — Home page]** — landing page with Google account status and scan entry point
>
> **[SCREENSHOT PLACEHOLDER — Scan page]** — upload/dropzone, camera capture and image editor
>
> **[SCREENSHOT PLACEHOLDER — Review page]** — extracted events with edit modal, flagged fields and conflict warnings
>
> **[SCREENSHOT PLACEHOLDER — Sync results]** — per-event Google Calendar sync summary
>
> **[SCREENSHOT PLACEHOLDER — Settings]** — language, timezone, calendar picker and account management

UI mockups from the Figma design phase are kept locally in the `design/` folder (not committed to this repository). Take screenshots of the live app above and commit them here to replace these placeholders.

## Demo video

> **[VIDEO PLACEHOLDER]** — link a screen recording of the full flow: upload a timetable → AI extraction → review/edit → connect Google → sync → verify events in Google Calendar.

## Local installation and setup

**Requirements:** Node.js 18+ (20 recommended), an ILMU API key, and a Google Cloud project with the Calendar API enabled.

```bash
# 1. Clone and install
git clone https://github.com/YOUR-USERNAME/scan2cal.git
cd scan2cal
npm install

# 2. Configure environment
cp .env.example .env

# 3. Run
npm run dev
# → http://localhost:3000
```

Setup steps for the two external services:

<details>
<summary><strong>ILMU Vision (AI scanning)</strong></summary>

1. Create an API key in your ILMU console dashboard (API Keys section).
2. Add to `.env`:
   ```env
   ILMU_API_KEY=sk-your-key-here
   ILMU_BASE_URL=https://api.ilmu.ai/v1
   ILMU_VISION_MODEL=ilmu-vision-v1.3
   ```
3. Verify at `http://localhost:3000/api/health` — `ilmuConfigured` should be `true`.

</details>

<details>
<summary><strong>Google Calendar (OAuth + sync)</strong></summary>

1. At [console.cloud.google.com](https://console.cloud.google.com), create a project and **enable the Google Calendar API**.
2. Configure the OAuth consent screen (External; add yourself as a test user).
3. Create an **OAuth client ID** (Web application) with redirect URI
   `http://localhost:3000/api/auth/google/callback`.
4. Add to `.env`:
   ```env
   GOOGLE_CLIENT_ID=xxxx.apps.googleusercontent.com
   GOOGLE_CLIENT_SECRET=xxxx
   GOOGLE_REDIRECT_URI=http://localhost:3000/api/auth/google/callback
   ```

Requested scopes are the minimum needed: `calendar.events`, `calendar.readonly`, `userinfo.email`, `userinfo.profile`.

</details>

### Environment variables

| Variable | Required | Description |
|---|---|---|
| `ILMU_API_KEY` | Yes | ILMU API key for the Vision scanning service |
| `ILMU_BASE_URL` | No | Defaults to `https://api.ilmu.ai/v1` |
| `ILMU_VISION_MODEL` | No | Defaults to `ilmu-vision-v1.3` |
| `GOOGLE_CLIENT_ID` | Yes* | Google OAuth client ID |
| `GOOGLE_CLIENT_SECRET` | Yes* | Google OAuth client secret |
| `GOOGLE_REDIRECT_URI` | Yes* | e.g. `http://localhost:3000/api/auth/google/callback` |
| `AUTH_SECRET` | Yes | Long random string used to sign session cookies — generate with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `APP_URL` | No | App's public base URL, e.g. `http://localhost:3000` |

\* Only needed for Google sign-in and sync; the app runs and shows honest error messages without them. **Never commit `.env`** — it is listed in `.gitignore`.

### Other commands

```bash
npm run build        # production build
npm run start        # run the production build (binds 0.0.0.0, uses $PORT)
npm run test         # 178 automated tests (mocked AI + Google responses)
npm run typecheck    # TypeScript type checking
```

Deployment on [Railway](https://railway.app) is configured via `railway.json` (Nixpacks build, `/api/health` health check). Set the environment variables above in the Railway dashboard, generate a domain, and update `APP_URL` / `GOOGLE_REDIRECT_URI` accordingly.

## Testing

The automated suite (178 tests, 13 files) covers Malaysian/English date and time parsing, recurrence expansion with semester breaks and excluded dates, AI-response validation (malformed JSON, invented values, injection attempts), duplicate and conflict detection, ICS export escaping, session sealing and tampering, rate limiting, upload size guards, and the ILMU/Google service request formats — all against **mocked** external APIs.

```bash
npm run test && npm run typecheck && npm run build
```

## Real-world use case

A university student receives their semester timetable as a photo in a class WhatsApp group: ten subjects across five days, some with weekly lab sessions at different venues, plus an exam schedule PDF and an assignment deadline list. With Scan2Cal, they open the app on their phone, take a photo of each page, and let ILMU Vision extract every session. They review the flagged fields (a smudged room number, one missing end time), set their semester end date so weekly classes stop correctly, and sync everything to their Google Calendar in under a minute — with reminders enabled. The same flow works for a retail worker photographing a shift roster, or anyone adding an event poster's details to their calendar.

## Limitations and future improvements

**Current limitations**

- Extraction quality depends on image quality — blurry, dark or angled photos reduce accuracy (the crop/rotate editor and flagged-field review mitigate this).
- Requires a Google account for calendar sync (ICS export is the alternative for other calendars).
- Optimised for English and Bahasa Melayu documents; other languages are not explicitly tuned.
- Scans are rate-limited (10/minute) and capped at 8 images / 15 MB per image to protect the lowest Railway resource tier.
- Google OAuth is currently in testing mode, so public release requires Google's verification process for the `calendar.events` scope.

**Future improvements**

- Semester-date detection from academic calendars, to set recurrence end dates automatically.
- Multi-page timetable stitching and automatic page ordering.
- Support for more calendar providers (Outlook/Microsoft Graph, Apple via ICS refinement).
- Batch history so users can re-sync past scans without re-photographing.
- Additional document types (trainings, fixture lists, festival programmes).

## Hackathon information

**Scan2Cal** was built for the **ILMUcode: Jom Bina Hackathon 2026**, organised by **YTL AI Labs**.

The project was developed using **ILMUcode** — the AI coding assistant that generated, implemented, debugged and problem-solved the entire codebase — and runs its core scanning on **ILMU Vision**. It is a working, deployed product with a real integration (Google Calendar API), a tested codebase (178 automated tests), and a privacy-first architecture with no database. The aim was a tool that solves a genuinely repetitive problem for students and workers, with a design (Figma) that keeps the experience clean, intuitive and minimal.

## Acknowledgements and credits

- **[YTL AI Labs](https://www.ytl.com/)** — organiser of the ILMUcode: Jom Bina Hackathon 2026.
- **[ILMUcode (GLM 5.3)](https://ilmu.ai)** — AI coding assistant used for all code generation, implementation, debugging and problem-solving throughout development.
- **[ILMU Vision](https://docs.ilmu.ai)** (`ilmu-vision-v1.3`) — core AI scanning technology for analysing images and extracting schedule data.
- **[Google Calendar API](https://developers.google.com/calendar)** — calendar integration and event creation.
- **[Figma](https://www.figma.com/)** — UI/UX design.
- **[Railway](https://railway.app)** — deployment and hosting.
- **Open-source libraries:** [Next.js](https://nextjs.org/), [React](https://react.dev/), [TypeScript](https://www.typescriptlang.org/), [Tailwind CSS](https://tailwindcss.com/), [FullCalendar](https://fullcalendar.io/), [pdf.js](https://mozilla.github.io/pdf.js/) (Mozilla), [Framer Motion](https://www.framer.com/motion/), [Lucide](https://lucide.dev/), [Vitest](https://vitest.dev/), [clsx](https://github.com/lukeed/clsx).

---

<div align="center">

**Scan It. Schedule It.** — built with ILMUcode for Jom Bina Hackathon 2026.

</div>
