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
4. **Personal style profile** — user uploads inspiration images (AI extracts preferred styles, colors, combinations) and completes a style questionnaire. **My Style** (`/style`) shows the analysis (aesthetic, palette, outfit formulas), the inspiration gallery (3–8 looks, the same limits in onboarding and My Style, frontend and backend; **every look is analyzed**, with no manual choice. Only a student with more than 8 from before 2026-12-28, when 15 were allowed, chooses which 8 to use ("In analysis"); none of her looks are deleted automatically. User decision 2026-12-28) and the answers (edit at `/style/preferences`, no onboarding repeat); reanalysis only on the student's click, same limits. Changing photos or answers keeps the last analysis but marks it out of date, and the stylist then follows her current answers.
5. **AI personal stylist chat** — user describes plans/occasion in natural language (e.g. "I have classes today, I want something comfortable but stylish").
6. **Personalized outfit recommendations** — built **exclusively** from the user's wardrobe, reflecting their style and the occasion; user can request multiple options (e.g. 3).
7. **Visual outfit collages** — each recommended outfit rendered as a collage of the user's actual item photos.
8. **Weather-aware outfits** — core feature (user decision 2026-12-21, moved from nice-to-have): the stylist checks the weather when relevant (outfit generation, PR F).

### Nice to have (do NOT build unless asked)
- Interactive refinement ("swap the shoes", "make it more formal")

### Out of scope for v1 (do NOT build)
- Shopping recommendations or links to buy items
- Native mobile app — v1 is a **responsive web app** (desktop + mobile browsers)
- Multilingual support — **English only**
- Payments

## Product rules (hard constraints)
- **Never recommend an item the user does not own.** Every outfit item must reference an existing wardrobe item ID. Validate AI output against the wardrobe before displaying it; drop or regenerate outfits that reference unknown items.
- If the wardrobe can't form a sensible outfit for the request (e.g. no shoes uploaded), say so clearly and suggest what to upload — don't invent items.
- Onboarding is **required and follows PRD §4.2** (questionnaire → inspiration → wardrobe → review → chat; user decision 2026-11-22), but keep each step short — a user with ~10 items should get useful recommendations. Don't add further required steps. The style analysis can be skipped for now ("Continue without analysis for now"); the wardrobe step needs at least 5 typed pieces and encourages 10 and a variety of types (user decisions 2026-12-21).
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
- **ClothingItem** — id, user_id, image_url, (processed/background-removed image_url), category (top, bottom, dress, outerwear, trench_coat, blazer, jacket, shoes, bag, accessory, scarf), color(s), optional tags (style, season, formality), ai_confidence, user_corrected (bool), photo_sha256 (SHA-256 of the uploaded photo bytes; one photo per student, never compared across students. Limits: only the exact same bytes are caught, so a copy from another device or browser, or an edited or cropped photo, isn't; pieces from before 0010 have no hash and aren't covered, with no backfill)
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
- `frontend/`: the Next.js app (pages, components, design tokens, Server Actions). It has no database access and no secrets; its server code calls the backend through `src/lib/api/backend.ts`. Paths below starting `src/` are inside `frontend/`.
- `backend/`: Node + TypeScript API (Hono): Better Auth (`src/auth.ts`), the app routes (`src/app.ts`), the data-access layer (`src/db/repos/`) and, later, storage and AI.
- `e2e/` + `playwright.config.ts`: E2E regression suite for the whole app (starts both workspaces)
- `backend/db/migrations/`: Neon Postgres schema (append-only SQL files) + `backend/db/grants.sql` (runtime role rights)
- `scripts/`, `docs/`, `.github/`: secret scan, workflow and security docs, CI

**Infrastructure migration (2026-12-20/21):** Supabase → Neon + Better Auth + Railway is done for both environments; there are no Supabase dependencies left (the old `supabase/` schema folder was removed and is in git history). The Supabase project itself still exists and **must not be deleted** until the MVP is complete and production is released (user decision 2026-12-21). **Production was released on 2026-12-31** (https://sola-outfits.up.railway.app); deleting the Supabase project still needs the user's explicit approval.

## Auth and the frontend↔backend boundary
- **The browser never calls the backend.** Server Components and Server Actions call it through `frontend/src/lib/api/backend.ts`, which forwards only SOLA's session cookie (`sola.session_token`, `__Secure-` over HTTPS), the request Origin, and the visitor IP (`x-sola-client-ip`, one address). Auth cookies from the backend are relayed with `relayAuthCookies`. The backend has no public domain on Railway.
- Better Auth (`backend/src/auth.ts`): email + password, **no email verification** (pilot decision), 7-day sessions refreshed daily, HttpOnly + SameSite=Lax cookies, DB-backed rate limits (sign-in/sign-up 5/min per IP), and server-side sign-up validation with the same copy as the form.
- Every non-GET backend request (auth included) must carry the frontend's exact Origin (`BETTER_AUTH_URL`). Every `/api/*` app route requires a session, and the user id **always** comes from the session.
- Onboarding moves forward only through step-specific endpoints (e.g. `POST /api/onboarding/style` saves answers and advances). There is deliberately no generic "advance" endpoint.
- Auth cookies are set and **deleted** only through `authCookieAttributes`/`authCookieDeletion` (`lib/auth/cookies.ts`). Never `cookies().delete()`: it sends no `Secure`, and browsers silently keep `__Secure-` cookies.
- `proxy.ts` only does optimistic redirects (cookie present or not). Pages call `requireProfile()` → `GET /api/me`. An invalid cookie goes to `/session/expired`, which clears it (only after the backend confirms it's invalid) and sends the user to `/login`.
- Values both sides must agree on (questionnaire option ids, onboarding order, cookie prefix, IP header) are checked by `scripts/contracts.test.mjs`.

## Deployment security requirements (must hold in every Railway environment)
From the `feat/backend-auth` security review. Verify each one when deploying, and again after any Railway change:
1. **Backend stays private.** The `backend` service has **no public domain** and no TCP proxy. Only the `frontend` service reaches it, over private networking (`BACKEND_URL`). All origin, cookie and IP protections assume this.
2. **Exact HTTPS frontend URL.** `BETTER_AUTH_URL` = the frontend's exact public `https://` origin in that environment (prod and dev differ). That gives cookies `Secure` and the `__Secure-` prefix, and makes the origin check match. Never `http://` or a wildcard in deployment.
3. **Trusted client-IP headers.** Confirm the hosting edge **overwrites** `X-Real-IP` / `X-Forwarded-For` rather than passing client-supplied values through (test by sending a fake `X-Real-IP` and checking what the frontend sees). If it doesn't, change `clientIp()` in `frontend/src/lib/api/backend.ts` to read only a header the edge controls. Otherwise the sign-in/sign-up rate limits can be bypassed.
4. A different `BETTER_AUTH_SECRET` per environment, set only as a Railway variable.
5. **Owner credentials only for migrations.** `DATABASE_URL_MIGRATIONS` is visible to the backend's pre-deploy step and, on Railway, to the running service too. `backend/src/db/runtime-guard.ts` deletes it from the environment at startup and refuses to start unless `DATABASE_URL` is a restricted role. Don't weaken or bypass this.

Railway runbook, variables and post-deploy checks: `docs/DEPLOYMENT.md`. Build/deploy settings are recorded in `frontend/railway.json` and `backend/railway.json` (repo-root builds, watch paths, healthchecks, pre-deploy migrations, sleep when idle). **Railway doesn't read these files** (config-file paths are deprecated for new services). The same values are applied to each service per environment, so a settings change must update the file *and* each environment (see the runbook). Node version: `.nvmrc` (24).

## Database (Neon)
- Neon project `sola` (`solitary-boat-81786119`, aws-us-east-2, Postgres 18, Free plan). Branches: `production` (Railway production, real pilot users only) and `dev` (Railway dev + local development, test data only). **Never point local tools, tests or scripts at `production`, and never copy production data into `dev` or tests.**
- Two roles per branch: `neondb_owner` runs migrations only (`DATABASE_URL_MIGRATIONS`, direct connection). The backend runs as `sola_app` (`DATABASE_URL`, pooled), which is created with SQL, not the Neon console, so it has no `neon_superuser`. It can read and write rows but can't change the schema or read `events`/metric views.
- Better Auth tables (`user`, `session`, `account`, `verification`, `rateLimit`) use UUID ids, and app tables reference `"user"(id)`. Email verification is **off** for the pilot (user decision, 2026-12-20).
- **No row-level security.** Per-user isolation is the backend's job: all queries go through `backend/src/db/repos/*`, take the user id from the verified session, and are covered by cross-account isolation tests (`*.db.test.ts`). Add an isolation test for every new table or repo function.
- Migrations are append-only: never edit an applied file (the runner refuses), add a new `NNNN_name.sql`. Grants for new tables go in `db/grants.sql`.
- **Data requests** (a student asks for a copy or deletion, `/privacy`): done by hand from `docs/DATA_REQUESTS.md` until self-service deletion (#53): one-time access setup (Neon, Railway with an SSH key), identity check, read-only export, her sessions deleted first (no session cache, so she's signed out at once), photos deleted before the `"user"` row (everything else cascades; `ai_usage_daily` counters stay), two people check the user id. A new table with user data must be added to that runbook's export and checks.

## Tech stack
- Frontend: Next.js 16 (App Router, TypeScript, `frontend/src/`), Tailwind CSS v4 (tokens in `src/app/globals.css` `@theme`). Next 16 renamed middleware → `src/proxy.ts`; read `node_modules/next/dist/docs/` before using unfamiliar APIs.
- Backend: Hono API in `backend/`, called only by the frontend's server code (`BACKEND_URL`, Railway private networking in deployment)
- Database / storage: Neon Postgres via `pg` in `backend/` (see **Database (Neon)**). Photos: private Railway Buckets `sola-photos` (`dev`) and `sola-photos-prod` (`production`), keys `inspiration/{user_id}/{uuid}.jpg` (later `wardrobe/…`), re-encoded server-side with sharp (EXIF/GPS stripped), shown **only through SOLA's own address**: `/photos/<key>` (frontend route) → `GET /api/photos/<key>` (session + ownership checked, `private` caching). Browsers never contact the bucket (user decision 2026-12-27, after a campus DNS filter blocked the storage domain). See `backend/src/storage/photos.ts` and `backend/src/routes/photos.ts`. Local runs and tests use an in-memory store
- Auth: Better Auth 1.7 in `backend/` (see **Auth and the frontend↔backend boundary**)
- AI (vision / categorization): Claude (`claude-opus-5-5`) via `@anthropic-ai/sdk`, server-side only; structured outputs validated with zod. Style analysis (onboarding step 2): `backend/src/ai/style-analyzer.ts`, prompt in `backend/src/ai/prompts/`.
- **Persistent AI budget (must keep, user decision 2026-12-26):** every Claude call goes through `backend/src/ai/spend-guard.ts`: its worst-case cost is reserved in `ai_spend` under a lock and refused past `AI_TOTAL_BUDGET_USD` (default $4.35 = the $4.85 Anthropic balance minus a $0.50 verification reserve); afterwards it's settled to the real cost from the token usage, or released if no answer came back. Prices in `backend/src/domain/ai-cost.ts` (verified 2026-12-26). When a call is refused for money reasons (this cap, or Anthropic's workspace limit), students see a calm "temporarily unavailable" message (no budgets, amounts or providers; the reason, `app-cap` or `provider-limit`, is only in the backend logs), keep their daily slot, and tagging falls back to manual entry (status `paused`, user decision 2026-12-29). Each environment has its own ledger, so dev and production budgets must add up to no more than the balance (and Anthropic workspace spend limits back this up). No credit purchases or auto-reload without the user's approval.
- **AI spending safeguards (must keep):** 2 analyses per student per UTC day and a global daily limit (`AI_GLOBAL_DAILY_LIMIT`, default 40), reserved atomically in `ai_usage_daily` before each call and refunded only on technical failure; one analysis at a time per student (`ai_analysis_locks`); unchanged photos + answers reuse the saved summary (input hash) without a call. Tests, CI and E2E use the fake analyzer (`AI_FAKE=1`), never the paid API; deployed without `ANTHROPIC_API_KEY`, analysis is off. The Anthropic payment is postponed until real AI testing (user decision 2026-12-21)
- AI (clothing tagging): Claude **Haiku 5.5** (`claude-haiku-5-5`, `backend/src/ai/clothing-tagger.ts`), suggesting type, colors (fixed list) and a name; always editable; with AI off, students pick the type themselves. Limits: 40 tags/student/day, `AI_TAG_GLOBAL_DAILY_LIMIT` (default 400). Fake-AI runs (tests, local E2E) use separate `test:` usage counters, never the live students' budget.
- AI (stylist chat / outfit generation): Claude **Haiku 5.5** (user decision 2026-12-27, after one test on 2026-12-26: $0.001 vs $0.036 per request on Opus, 6.7 s vs 10.4 s); `AI_STYLIST_MODEL=claude-opus-5-5` switches back. Style analysis stays on Opus 5.5 and clothing tagging on Haiku 5.5. Same safeguards; prompts in `backend/src/ai/prompts/`. One focused agent (no multi-agent setup) with tools for the student's wardrobe items, style profile, weather and occasion, and outfits validated against owned item ids (user decision 2026-12-21)
- Background removal / collage rendering: none in v1 — collages are HTML/CSS layouts of the user's original photos
- Search engines: **not indexed during the pilot**, in any environment (`noindex, nofollow`, `robots.txt` `Disallow: /`; #87). Only production built with `SEARCH_INDEXING=on` can be indexed, and it's set nowhere. Link previews are unaffected (`frontend/src/lib/app/seo.ts`).
- Hosting: Railway project `sola`. Environments: `production` ← `main` (**live since 2026-12-31**: public `frontend` at https://sola-outfits.up.railway.app, private `backend`, bucket `sola-photos-prod`, Neon `production`) and `dev` ← `dev` (public `frontend` at https://frontend-dev-34b96cab.up.railway.app, private `backend`, test accounts only). Services sleep when idle during the Trial, **except the production backend**, which stays awake (`backend/railway.json` records production's value; the dev backend sleeps since 2026-12-31). See `docs/DEPLOYMENT.md`

## Design source of truth
- Screens: Stitch export at `~/Downloads/stitch_sola_smart_styling_assistant/` — use the `*_simplified` screens (plus `digital_wardrobe_setup`) and the **Quiet Atelier** design system (`quiet_atelier/DESIGN.md`): warm ivory, charcoal, champagne, blush accents `#E8B4B8`/`#C47C83`, Playfair Display + Plus Jakarta Sans, Material Symbols icons. This palette supersedes the pink palette in PRD §5.1 (user decision, 2026-11-22).
- Welcome page: layout/copy from the Codex page at `~/Documents/ChatGPT/נתונים וטכנולוגיה בעסקים/sola-welcome/`, restyled in the app fonts.
- Drop decorative filler from the designs (fake stats, "Concierge" links, confidence scores, version labels).

## Commands
Run from the repo root. Each script runs in both workspaces.
- `npm install`: install everything (one root `package-lock.json`)
- `npm run dev`: frontend on http://localhost:3000 and backend on http://localhost:4000 (`dev:frontend` / `dev:backend` for one). The frontend needs `frontend/.env.local` (`BACKEND_URL`), and the backend needs `backend/.env` (Neon `dev` URLs, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`); see the `.env.example` files
- `npm run lint` · `npm run typecheck`: lint / typecheck both workspaces plus `e2e/` (frontend `typecheck` runs `next typegen` first)
- `npm test`: unit tests (Vitest; `frontend/src/**/*.test.ts`, `backend/src/**/*.test.ts`) + frontend/backend contract tests
- `npm run test:e2e` — E2E regression **over HTTPS** (test-only TLS proxy on :3443, so `__Secure-` cookies behave as on Railway; Playwright, `e2e/`, desktop + mobile + axe WCAG AA + full sign-up/log-in flow + session-cookie regression). Needs `npm run build` first, a migrated database in `backend/.env` (locally the Neon `dev` branch; test accounts only) and, once only, `npx playwright install chromium`
- `npm run security` — `npm audit` (prod deps) + secret scan
- `npm run smoke -- <frontend URL>`: read-only smoke checks of a deployed site (GET only: no accounts, uploads or AI calls). The **Smoke checks** workflow runs them after every successful `dev` or `production` deploy and daily for both sites (`scripts/smoke-targets.mjs`, `docs/SMOKE_CHECKS.md`). Production deploys, daily runs and Run workflow use the workflow file on `main`, so they start with the release after it changes
- `npm run check` — the full pre-PR gate: lint → typecheck → unit → build → E2E → security. Also run `npm run test:db:neon -w backend` before a PR that touches `backend/`
- `npm run build`: production build of both workspaces
- Add a dependency: `npm install <pkg> -w frontend` (or `-w backend`)
- `npm run db:migrate -w backend`: apply pending migrations to the database in `backend/.env` (the Neon `dev` branch). `npm run migrate -w backend` runs the built version (Railway pre-deploy)
- `npm run db:create-app-role -w backend`: create `sola_app` (or rotate its password), apply grants, and write its pooled `DATABASE_URL` to `backend/.env`
- `npm run test:db -w backend`: database tests against `TEST_DATABASE_URL` (CI runs them on a Postgres 18 service). Locally: `npm run test:db:neon -w backend` creates a temporary Neon branch from `dev`, runs them, and deletes it

## Git workflow (lecturer requirement)
- `main` = production and `dev` = integration. Both are protected and change only through PRs.
- Every feature or fix gets its own branch from `dev` (`feat/…`, `fix/…`, `chore/…`, `docs/…`), then a PR into `dev`. Releases are a PR from `dev` into `main`.
- Before opening any PR, run `npm run check` (including the **full** E2E regression), run `/security-review` and work through `docs/SECURITY_REVIEW.md`, then fill in the PR template. Details: `docs/WORKFLOW.md`.
- Add unit tests for new logic and E2E specs for new user-facing behavior. Keep pure logic in modules that tests can import (not `"use server"` files or `server-only` modules).

## Working conventions for Claude
- **Timeline (user decision 2026-12-21):** functional MVP by 2027-01-03, final version by 2027-01-10 (three weeks from 2026-12-21 is the absolute maximum). Prioritize the demo path; avoid overengineering.
- Stay within MVP scope above; ask before adding nice-to-have or out-of-scope features.
- Keep the UI responsive and mobile-first — most usage is on a phone in the morning.
- Prefer simple, demo-able solutions over heavy infrastructure; this is an MVP for a small pilot.
- Never commit API keys or secrets; use environment variables and keep a `.env.example` up to date.
- Keep AI prompts in dedicated files/modules (not inline in UI code) so they're easy to iterate on.
- Return AI outputs as structured JSON (validated) rather than parsing free text.
- When you change scope, the data model, or the stack, update this file.
