# Scan2Cal for Anna

Native **Anna App + bundled Node.js Executa** (`@zxokam/scan2cal`), sharing core UI components, validation, and calendar utilities with `../src/`.

## Architecture on Anna

- **UI Bundle (`bundle/`)**: Static Vite/React SPA built from `src/` + shared `../src/` components, supporting desktop and mobile form factors (`camera` browser permission, safe-area insets, light/dark theme synced with Anna).
- **Vision AI (`src/anna/vision.ts`)**: Calls Anna's native `anna.llm.catalog` and `anna.llm.complete` Host API (up to 20 MB per image, billed to each user's own Anna credits).
- **Google Calendar Executa (`executas/scan2cal-calendar/`)**: Zero-dependency Node 22 stdio JSON-RPC 2.0 (v2) plugin using Anna Platform Authorization (`GOOGLE_ACCESS_TOKEN`, `credentials/listAccounts`, `credentials/getToken`), Google Calendar API v3, headless `agent/complete` scanning, and RFC 5545 `.ics` export.
- **Storage (`src/hooks/`)**: Uses Anna Persistent Storage (`anna.storage` / APS `scope="app"`) for preferences, active review drafts, and sync history.

## Local development

Prerequisites: Node 22+ and `uv` (for `anna-app dev`'s local runtime bridge).

```bash
cd anna

# 1. Build the static SPA into ./bundle/
npm run build

# 2. Run automated tests & typecheck
npm test && npm run typecheck

# 3. Validate manifest + bundle strictly
npm run validate

# 4. Run inside Anna's local dev harness (http://localhost:5180)
npx @anna-ai/cli login --host https://anna.partners
npm run dev:aps
```

## Packaging & publishing to Anna

```bash
cd anna
npm run build
npm run package:executa
npx @anna-ai/cli apps publish --profile binary
npx @anna-ai/cli apps submit-review
```
