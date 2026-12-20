# CLAUDE.md — SOLA (Smart Outfit & Look Assistant)

## What SOLA is
An AI-powered personal styling assistant. Users upload photos of clothes they already own, build a personal style profile, and chat with an AI stylist that recommends outfits **using only items from their own wardrobe**, shown as visual collages of their actual clothing photos.

**Core value:** turn the clothes users already own into personalized outfits — saving time, reducing decision fatigue, and making better use of existing wardrobes.

## Target user (MVP)
Female university students aged 18–25 with busy academic and social schedules. They care about personal style but have limited time and energy for outfit planning. Design copy, examples, and test data for this audience.

## MVP scope

### Must have
1. **User accounts** — register, log in; wardrobe and style profile saved securely per user.
2. **Digital wardrobe** — upload individual clothing photos, view saved wardrobe, start small (~10 items) and grow over time.
3. **Automatic AI clothing recognition** — AI identifies each uploaded item and categorizes it by **type** and **color**; user can correct misclassifications.
4. **Personal style profile** — user uploads inspiration images (AI extracts preferred styles, colors, combinations) and completes a style questionnaire.
5. **AI personal stylist chat** — user describes plans/occasion in natural language (e.g. "I have classes today, I want something comfortable but stylish").
6. **Personalized outfit recommendations** — built **exclusively** from the user's wardrobe, reflecting their style and the occasion; user can request multiple options (e.g. 3).
7. **Visual outfit collages** — each recommended outfit rendered as a collage of the user's actual item photos.

### Nice to have (do NOT build unless asked)
- Weather integration (auto location + weather-appropriate outfits)
- Interactive refinement ("swap the shoes", "make it more formal")

### Out of scope for v1 (do NOT build)
- Shopping recommendations or links to buy items
- Native mobile app — v1 is a **responsive web app** (desktop + mobile browsers)
- Multilingual support — **English only**
- Payments

## Product rules (hard constraints)
- **Never recommend an item the user does not own.** Every outfit item must reference an existing wardrobe item ID. Validate AI output against the wardrobe before displaying it; drop or regenerate outfits that reference unknown items.
- If the wardrobe can't form a sensible outfit for the request (e.g. no shoes uploaded), say so clearly and suggest what to upload — don't invent items.
- Onboarding is **required and follows PRD §4.2** (questionnaire → inspiration → wardrobe → review → chat; user decision 2026-11-22), but keep each step short — a user with ~10 items should get useful recommendations. Don't add further required steps.
- AI categorization must always be user-editable.
- Clothing and inspiration photos are personal data: store per-user, never expose across accounts, never use in other users' recommendations.

## Key user flow (the demo path)
1. Student opens SOLA → lands on stylist chat.
2. Types occasion + desired vibe.
3. SOLA combines style questionnaire + inspiration analysis + wardrobe.
4. Generates N outfits from her wardrobe only.
5. Shows collages of her real clothing photos.
6. She picks one and gets dressed.

Keep this flow fast and working end-to-end at all times — it's what the pilot tests.

## Data model (starting point)
- **User** — id, email, auth info, created_at
- **ClothingItem** — id, user_id, image_url, (processed/background-removed image_url), category (top, bottom, dress, outerwear, shoes, bag, accessory…), color(s), optional tags (style, season, formality), ai_confidence, user_corrected (bool)
- **StyleProfile** — user_id, questionnaire answers, inspiration image URLs, AI-derived summary (styles, palettes, typical combinations)
- **Outfit** — id, user_id, item_ids[], occasion, request text, explanation, collage_url, created_at, selected (bool)
- **ChatMessage** — id, user_id, role, content, linked outfit_ids

## Pilot metrics to support (instrument these)
The MVP is tested with 10–20 students. Log events so these can be measured:
| Metric | Target | Needs |
|---|---|---|
| Wardrobe onboarding | ≥80% upload 10 items | item upload events |
| Setup time | ≥70% finish 10 items in ≤15 min | timestamp of first + 10th upload |
| Outfit generation | ≥90% successfully generate an outfit | outfit request success/failure |
| Weekly engagement | ≥50% select an outfit on 3+ days in a week | outfit selection events with dates |
| Time savings | avg ≥3 min saved per decision | request → selection duration |
| Satisfaction | ≥80% rate 4/5+ | post-test survey (external is fine) |

## Repository layout
npm workspaces monorepo (lecturer requirement: separate frontend and backend):
- `frontend/`: the Next.js app (all pages, components, design tokens, Server Actions). Paths below starting `src/` are inside `frontend/`.
- `backend/`: Node + TypeScript API (Hono). It currently only serves `GET /health`. Auth, data access, storage and AI move here during the migration.
- `e2e/` + `playwright.config.ts`: E2E regression suite for the whole app (starts both workspaces)
- `backend/db/migrations/`: Neon Postgres schema (append-only SQL files) + `backend/db/grants.sql` (runtime role rights)
- `supabase/`: old Supabase schema, still used by the frontend until the auth switch-over (`feat/backend-auth`). Deleted after that
- `scripts/`, `docs/`, `.github/`: secret scan, workflow and security docs, CI

**Migration in progress (approved plan, 2026-12-20):** Supabase → Neon (DB) + Better Auth (in `backend/`) + Railway Buckets (photos), hosted on Railway. Done: the Neon schema, migration runner, restricted app role and data-access layer (`feat/neon-db`). Until `feat/backend-auth` lands, the frontend still talks to Supabase as described below.

## Database (Neon)
- Neon project `sola` (`solitary-boat-81786119`, aws-us-east-2, Postgres 18, Free plan). Branches: `production` (Railway production, real pilot users only) and `dev` (Railway dev + local development, test data only). **Never point local tools, tests or scripts at `production`, and never copy production data into `dev` or tests.**
- Two roles per branch: `neondb_owner` runs migrations only (`DATABASE_URL_MIGRATIONS`, direct connection). The backend runs as `sola_app` (`DATABASE_URL`, pooled), which is created with SQL, not the Neon console, so it has no `neon_superuser`. It can read and write rows but can't change the schema or read `events`/metric views.
- Better Auth tables (`user`, `session`, `account`, `verification`, `rateLimit`) use UUID ids, and app tables reference `"user"(id)`. Email verification is **off** for the pilot (user decision, 2026-12-20).
- **No row-level security.** Per-user isolation is the backend's job: all queries go through `backend/src/db/repos/*`, take the user id from the verified session, and are covered by cross-account isolation tests (`*.db.test.ts`). Add an isolation test for every new table or repo function.
- Migrations are append-only: never edit an applied file (the runner refuses), add a new `NNNN_name.sql`. Grants for new tables go in `db/grants.sql`.

## Tech stack
- Frontend: Next.js 16 (App Router, TypeScript, `frontend/src/`), Tailwind CSS v4 (tokens in `src/app/globals.css` `@theme`). Next 16 renamed middleware → `src/proxy.ts`; read `node_modules/next/dist/docs/` before using unfamiliar APIs.
- Backend: currently Next.js Server Actions in `frontend/`. Moving to the `backend/` Hono API, which the frontend will reach at `/api/*` through a rewrite over Railway private networking
- Database / storage: today the frontend still uses Supabase Postgres + private Storage buckets `wardrobe`/`inspiration` (`supabase/migrations/`). Target: Neon Postgres via `pg` in `backend/` (see **Database (Neon)**), and Railway Buckets with keys `wardrobe/{user_id}/{uuid}.jpg`, shown via short-lived signed URLs
- Auth: Supabase Auth (email + password) via `@supabase/ssr` (`src/lib/supabase/`). (→ Better Auth in `backend/`)
- AI (vision / categorization): Claude via `@anthropic-ai/sdk`, server-side only; outputs validated with zod
- AI (stylist chat / outfit generation): Claude, same setup; prompts will live in `backend/src/ai/prompts/`
- Background removal / collage rendering: none in v1 — collages are HTML/CSS layouts of the user's original photos
- Hosting: Railway (planned): project `virtuous-compassion` (reused), environments `production` ← `main` and `dev` ← `dev`, each with `frontend` and `backend` services. Not deployed from this layout yet.

## Design source of truth
- Screens: Stitch export at `~/Downloads/stitch_sola_smart_styling_assistant/` — use the `*_simplified` screens (plus `digital_wardrobe_setup`) and the **Quiet Atelier** design system (`quiet_atelier/DESIGN.md`): warm ivory, charcoal, champagne, blush accents `#E8B4B8`/`#C47C83`, Playfair Display + Plus Jakarta Sans, Material Symbols icons. This palette supersedes the pink palette in PRD §5.1 (user decision, 2026-11-22).
- Welcome page: layout/copy from the Codex page at `~/Documents/ChatGPT/נתונים וטכנולוגיה בעסקים/sola-welcome/`, restyled in the app fonts.
- Drop decorative filler from the designs (fake stats, "Concierge" links, confidence scores, version labels).

## Commands
Run from the repo root. Each script runs in both workspaces.
- `npm install`: install everything (one root `package-lock.json`)
- `npm run dev`: frontend on http://localhost:3000 and backend on http://localhost:4000 (`dev:frontend` / `dev:backend` for one). The frontend needs `frontend/.env.local` (see `frontend/.env.example`), and the backend needs `backend/.env` (see `backend/.env.example`)
- `npm run lint` · `npm run typecheck`: lint / typecheck both workspaces plus `e2e/` (frontend `typecheck` runs `next typegen` first)
- `npm test`: unit tests (Vitest; `frontend/src/**/*.test.ts`, `backend/src/**/*.test.ts`)
- `npm run test:e2e` — E2E regression (Playwright, `e2e/`, desktop + mobile + axe WCAG AA). Needs `npm run build` first and, once only, `npx playwright install chromium`
- `npm run security` — `npm audit` (prod deps) + secret scan
- `npm run check` — the full pre-PR gate: lint → typecheck → unit → build → E2E → security. Also run `npm run test:db:neon -w backend` before a PR that touches `backend/`
- `npm run build`: production build of both workspaces
- Add a dependency: `npm install <pkg> -w frontend` (or `-w backend`)
- `npm run db:migrate -w backend`: apply pending migrations to the database in `backend/.env` (the Neon `dev` branch). `npm run migrate -w backend` runs the built version (Railway pre-deploy)
- `npm run db:create-app-role -w backend`: create `sola_app` (or rotate its password), apply grants, and write its pooled `DATABASE_URL` to `backend/.env`
- `npm run test:db -w backend`: database tests against `TEST_DATABASE_URL` (CI runs them on a Postgres 18 service). Locally: `npm run test:db:neon -w backend` creates a temporary Neon branch from `dev`, runs them, and deletes it
- Old Supabase schema (frontend, until the auth switch-over): `supabase/migrations/*.sql`

## Git workflow (lecturer requirement)
- `main` = production and `dev` = integration. Both are protected and change only through PRs.
- Every feature or fix gets its own branch from `dev` (`feat/…`, `fix/…`, `chore/…`, `docs/…`), then a PR into `dev`. Releases are a PR from `dev` into `main`.
- Before opening any PR, run `npm run check` (including the **full** E2E regression), run `/security-review` and work through `docs/SECURITY_REVIEW.md`, then fill in the PR template. Details: `docs/WORKFLOW.md`.
- Add unit tests for new logic and E2E specs for new user-facing behavior. Keep pure logic in modules that tests can import (not `"use server"` files or `server-only` modules).

## Working conventions for Claude
- Stay within MVP scope above; ask before adding nice-to-have or out-of-scope features.
- Keep the UI responsive and mobile-first — most usage is on a phone in the morning.
- Prefer simple, demo-able solutions over heavy infrastructure; this is an MVP for a small pilot.
- Never commit API keys or secrets; use environment variables and keep a `.env.example` up to date.
- Keep AI prompts in dedicated files/modules (not inline in UI code) so they're easy to iterate on.
- Return AI outputs as structured JSON (validated) rather than parsing free text.
- When you change scope, the data model, or the stack, update this file.
