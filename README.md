<div align="center">

<img src="public/assets/logos/logo-mark.svg" alt="Scan2Cal logo" width="96" />

# Scan2Cal

**Scan It. Schedule It.**

Turn timetables, screenshots, deadlines, and PDFs into Google Calendar events — natively inside [Anna](https://anna.partners).

[![Anna App](https://img.shields.io/badge/Anna_App-%40zxokam%2Fscan2cal-1d50d6?style=flat-square)](https://anna.partners)
[![React 18](https://img.shields.io/badge/React-18-61dafb?style=flat-square&logo=react)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.6-3178c6?style=flat-square&logo=typescript)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3.4-38bdf8?style=flat-square&logo=tailwindcss)](https://tailwindcss.com/)
[![Google Calendar API](https://img.shields.io/badge/Google-Calendar_API-4285F4?style=flat-square&logo=googlecalendar&logoColor=white)](https://developers.google.com/calendar)
[![Tests](https://img.shields.io/badge/Tests-183_passing-4ade80?style=flat-square)](#testing)

</div>

---

## About Scan2Cal

Every semester starts the same way: your timetable arrives as a screenshot in a class group chat, an exam schedule comes as a PDF, or assignment deadlines are buried inside a course outline. Typing every date, time, and venue into your calendar by hand is slow and easy to get wrong.

**Scan2Cal for Anna** removes that manual work completely. Upload an image, PDF, or take a photo of any timetable, exam schedule, assignment list, event poster, or work roster. Anna's built-in vision models extract every date, time, venue, and recurrence rule into structured events you can review, edit, and sync straight to **your own** Google Calendar — or export as an `.ics` file for any calendar app.

Built natively for **Anna** (`@zxokam/scan2cal`), Scan2Cal runs with **zero external backend servers**: hosting, AI vision, centralized Google authorization, and cross-device persistent storage are all powered directly by Anna.

## Problem statement

- **Manual entry is slow and error-prone.** A weekly university timetable can have 15–20 sessions; typing each one by hand takes nearly an hour, and one mistyped time can mean a missed class.
- **Schedules arrive in unstructured formats.** Photos in group chats, printed notices, PDF posters, and screenshots aren't calendar-readable.
- **Generic OCR isn't enough.** Raw text still leaves you parsing dates, time ranges, venues, and weekly repetition manually.
- **Malaysian schedules mix languages and formats.** Documents commonly blend English and Bahasa Melayu with formats like `15 Mac 2026`, `8.30 pagi`, `2.30 petang`, and `"Setiap Isnin"`.

## How it works

1. **Connect Google once in Anna** — authorize your Google account(s) in Anna **Settings → Authorizations → Google** (or skip this step and export `.ics` files).
2. **Capture or upload** — use your camera, browse files, or drag and drop up to 8 images or PDF pages (PDFs convert to images locally in your browser; crop and rotate before scanning).
3. **Extract with Anna AI Vision** — Anna's vision models read the document using your own Anna credits, infer years when omitted, and flag any uncertain fields instead of guessing.
4. **Review & edit** — verify flagged fields, check duplicate/overlap warnings, preview events on a calendar grid, and configure reminders, colors, or semester recurrence rules.
5. **Sync or export** — push confirmed events directly into your chosen Google Calendar (with duplicate protection) or download a standard `.ics` file.

## Key features

| Feature | Detail |
|---|---|
| Native Anna AI Vision | Uses `anna.llm.complete` with automatic vision-model selection (or choose your preferred model in Settings), billed to each user's own Anna credits |
| Centralized Google OAuth | Powered by Anna Platform Authorization (`Settings → Authorizations → Google`) with multi-account support and zero per-app OAuth setup |
| Bundled Calendar Executa | Zero-dependency Node 22 Executa (`scan2cal-calendar`) handles Google Calendar API v3 sync, duplicate checks, conflict warnings, `.ics` export, and headless chat scanning |
| Camera, upload & PDF support | Capture via device camera or upload JPG/PNG/WEBP/PDF (up to 8 pages); PDFs convert to images locally via `pdf.js` |
| Image editor | Crop and rotate off-angle photos before scanning |
| English & Bahasa Melayu | Tuned for Malaysian date/time formats (`15 Mac 2026`, `8.30 pagi`, `2.30 petang`) |
| Recurring events | Weekly/daily/monthly recurrence, semester end dates, and excluded dates (e.g. study breaks) |
| Review & calendar preview | Edit any field, filter selection, inspect conflicts/duplicates, and preview on a FullCalendar grid |
| Cross-device persistence | Preferences, active event drafts, and recent sync history persist privately in Anna Persistent Storage (APS) |
| Desktop & mobile ready | Responsive Anna UI supporting light/dark themes synced with Anna, 44 px touch targets, and safe-area insets |
| Standard `.ics` export | Export RFC 5545 `.ics` files for Apple Calendar, Outlook, and any other calendar app |

## Architecture

Scan2Cal for Anna lives in [`anna/`](anna/) as a static SPA UI bundle plus a bundled stdio JSON-RPC 2.0 Executa (`scan2cal-calendar`), reusing the core React components, domain validation, conflict detection, and `.ics` generator from [`src/`](src/).

```mermaid
flowchart TD
    A[User uploads photo / PDF in Anna window] --> B[Browser: crop, rotate,<br/>PDF to images via pdf.js]
    B --> C[Anna Host API: anna.llm.complete<br/>native Vision on user's Anna credits]
    C --> D[Validation & anti-hallucination checks<br/>uncertain fields flagged]
    D --> E[Review UI + FullCalendar preview<br/>drafts saved in Anna Persistent Storage]
    E --> F{Sync or export?}
    F -- Google Calendar --> G[Bundled Executa: scan2cal-calendar<br/>credentials/getToken via Anna Auth]
    G --> H[Duplicate & conflict check]
    H --> I[Google Calendar API v3<br/>events created + sync history in APS]
    F -- Export --> J[.ics file download<br/>for any calendar app]
```

## Privacy

- **No external backend or developer database.** Scan2Cal runs entirely inside Anna's environment and never sends your documents, events, or tokens to any external developer-hosted server.
- **Local pre-processing.** Cropping, rotation, and PDF-to-image conversion happen locally in your browser.
- **No stored source images.** Page images are sent only to your selected Anna vision model during extraction and are not saved to persistent storage.
- **Centralized Google authorization.** Google refresh tokens remain encrypted inside Anna (`Settings → Authorizations → Google`); the bundled `scan2cal-calendar` Executa requests short-lived access tokens only when listing calendars or syncing events you explicitly confirm.
- **Private user storage.** Settings, active review drafts, and recent sync summaries stay in your own private per-app Anna Persistent Storage (APS) bucket and can be cleared anytime.

## Application screenshots

| Home | Scan — add a document |
|:---:|:---:|
| ![Home page](docs/screenshots/home.png) | ![Scan page](docs/screenshots/scan-empty.png) |

| Scan — document queued | Review — extracted events & sync |
|:---:|:---:|
| ![Scan queued](docs/screenshots/scan-with-document.png) | ![Review page](docs/screenshots/review.png) |

| Settings — scan & event defaults |
|:---:|
| ![Settings defaults](docs/screenshots/settings-defaults.png) |

## Demo video & design

- **Walkthrough video:** [youtu.be/FpbO5Zjph7s](https://youtu.be/FpbO5Zjph7s) — upload a document → AI extraction → review & edit → Google Calendar sync.
- **UI/UX design:** [Scan2Cal Figma file](https://www.figma.com/design/Mjqt99OgVNOPVx0tQIx8cy/Scan2Cal-%C2%B7-Website-redesign?node-id=23-5729&t=PBgbVZNQuLyM43xK-1).
- **Real user feedback:** [Google Drive folder](https://drive.google.com/drive/folders/1ZR54JAKzNsHnCQr7jZosT24PZjG_OScv?usp=sharing).

## Technology stack

| Layer | Technology | Purpose |
|---|---|---|
| Platform | [Anna](https://anna.partners) (`@anna-ai/cli`, `@anna-ai/app-runtime`) | App hosting, native Vision LLM API, centralized Google OAuth, APS storage |
| Bundled Executa | Node.js 22 (zero external runtime dependencies) | JSON-RPC 2.0 v2 plugin for Google Calendar v3, headless vision scan, and `.ics` export |
| Frontend | [React 18](https://react.dev/), [Vite](https://vitejs.dev/), [TypeScript](https://www.typescriptlang.org/), [Tailwind CSS](https://tailwindcss.com/) | Static SPA bundle for Anna desktop & mobile windows |
| Calendar preview | [FullCalendar](https://fullcalendar.io/) | Visual preview of extracted events |
| PDF processing | [pdf.js](https://mozilla.github.io/pdf.js/) | Client-side PDF-to-image conversion |
| Testing | [Vitest](https://vitest.dev/) | 183 automated tests (178 core + 5 Anna/Executa) |
| Design | [Figma](https://www.figma.com/design/Mjqt99OgVNOPVx0tQIx8cy/Scan2Cal-%C2%B7-Website-redesign?node-id=23-5729&t=PBgbVZNQuLyM43xK-1) | Component system and responsive light/dark layouts |

## Project structure

```text
anna/                                   # Native Anna App + bundled Executa
  app.json                              # Anna App Store listing metadata & bundled_executas
  manifest.json                         # Anna App manifest (schema 4, desktop + mobile, camera)
  src/
    anna/                               # Anna runtime, Vision LLM, and Calendar Executa adapters
    pages/ components/ hooks/ styles/   # SPA views matching the Scan2Cal Figma design
  executas/scan2cal-calendar/           # Zero-dependency Node 22 JSON-RPC 2.0 v2 Executa
    plugin.mjs executa.json manifest.json lib/ bin/
  scripts/package-executa.mjs           # Builds universal 0755 tar.gz archive for Anna CDN
  tests/                                # Executa subprocess & Anna adapter tests
src/                                    # Shared UI components, domain utils & standalone web app
tests/                                  # Core domain test suite (178 tests)
public/                                 # Logos, icons, and pdf.js worker
```

## Local development (Anna)

**Requirements:** Node.js 22+ and `uv` (for `anna-app dev`'s local runtime bridge).

```bash
# Install shared dependencies at repo root
npm install

# Build, test, and strictly validate the Anna bundle
cd anna
npm run build
npm test && npm run typecheck
npm run validate

# Run inside Anna's local dev harness (http://localhost:5180)
npx @anna-ai/cli login --host https://anna.partners
npm run dev:aps
```

### Packaging & publishing to Anna

```bash
cd anna
npm run build
npm run package:executa
npx @anna-ai/cli apps publish --profile binary
```

<details>
<summary><strong>Standalone web version (optional)</strong></summary>

The original standalone Next.js web app still lives untouched in [`src/`](src/) and can run independently outside Anna (`npm run dev` at the repo root with your own vision API key and Google OAuth credentials in `.env`). See [`.env.example`](.env.example) for standalone environment variables.

</details>

## Testing

The automated test suite (**183 tests** across root + `anna/`) covers Malaysian/English date & time parsing, recurrence expansion with semester breaks and excluded dates, AI response validation and anti-hallucination guards, duplicate and conflict detection, RFC 5545 `.ics` escaping, Anna vision/calendar adapters, and end-to-end stdio JSON-RPC v2 Executa execution against mocked Google Calendar APIs.

```bash
# Core test suite (178 tests)
npm test

# Anna App & Executa test suite (5 tests)
npm --prefix anna test && npm --prefix anna run typecheck && npm --prefix anna run validate
```

## Real-world use case

A university student receives their semester timetable as a photo in a class WhatsApp group — ten subjects across five days, weekly labs in different rooms, an exam PDF, and an assignment deadline list. Inside Anna, they open Scan2Cal on desktop or mobile, drop or snap each page, review any flagged times or room numbers, set their semester end date, and sync everything straight to Google Calendar in under a minute with reminders attached.

## Limitations and future improvements

**Current limitations**

- Extraction accuracy depends on image clarity — blurry, dark, or heavily skewed photos benefit from the built-in crop/rotate editor and flagged-field review.
- Direct calendar sync targets Google Calendar via Anna Authorizations (use `.ics` export for Apple Calendar, Outlook, and other providers).
- Tuned primarily for English and Bahasa Melayu schedules.

**Future improvements**

- Automatic semester-date detection from academic calendars to populate recurrence end dates.
- Multi-page timetable stitching and automatic page ordering.
- Additional calendar provider integrations as Anna expands Platform Authorizations.
- Re-syncing or editing past batches from sync history.

## Acknowledgements

- **[Anna](https://anna.partners)** — platform runtime, native AI vision models, centralized Google authorization, and persistent storage.
- **[Figma](https://www.figma.com/design/Mjqt99OgVNOPVx0tQIx8cy/Scan2Cal-%C2%B7-Website-redesign?node-id=23-5729&t=PBgbVZNQuLyM43xK-1)** — UI/UX design system.
- **Open-source libraries:** React, Vite, TypeScript, Tailwind CSS, FullCalendar, pdf.js, Lucide, Vitest, and Next.js.

---

<div align="center">

**Scan It. Schedule It.**

</div>
