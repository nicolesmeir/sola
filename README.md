# SOLA — Smart Outfit & Look Assistant

SOLA is an AI personal stylist for university students. You upload photos of clothes you already own, set up a short style profile, and chat with the stylist. It suggests outfits made **only from your own wardrobe** and shows each one as a collage of your real clothing photos.

See [PRD.md](PRD.md) for the full product requirements.

**Live dev version:** https://frontend-dev-34b96cab.up.railway.app (test data only; the server sleeps when idle, so the first load can take up to a minute while SOLA shows "Getting your atelier ready…")

**Production:** <production URL – added at release> (released on 31 December 2026)

## What a student can do

1. **Sign up** with email and password.
2. **Style questionnaire:** four quick questions, illustrated with SOLA's own line drawings: her everyday aesthetic, colours, fit and where she spends her week.
3. **Inspiration:** upload 3 to 8 looks she loves, and every one of them is analyzed. Claude turns them into a style analysis: her aesthetic, colour palette and outfit formulas (she can also skip this and analyze later).
4. **Digital wardrobe:** photograph at least 5 pieces (10 recommended, up to 100), several photos at a time. Claude suggests each piece's type, colours and name, and she can correct them in one tap. Types include tops, bottoms, dresses, shoes, bags, accessories, Scarf, Trench Coat, Blazer and Jacket. If automatic recognition is unavailable, she picks them herself.
5. **Review** her style and wardrobe, then **Start Styling**.
6. **AI Stylist:** a chat where she describes the day ("classes, then dinner with friends") or taps an occasion chip. With her city added, SOLA checks the weather. She gets 1 to 3 outfit collages made only from her own photos, each with a short reason, and taps **Select outfit** on the one she wears.
7. **My Wardrobe:** see, **search**, filter by type, add, edit and delete pieces at any time. Deleting asks *"Delete this piece?"* first.
8. **My Style:** see her style analysis (aesthetic, colour palette, outfit formulas), add or remove inspiration looks, edit her questionnaire answers without repeating onboarding, and reanalyze. After changes, the old analysis is marked out of date and the stylist follows her current answers.

9. **Give feedback:** a short anonymous survey (no name or email), from the account menu or after **Select outfit**.
10. **Add to home screen:** SOLA can be added to a phone's home screen and opens like an app.

Photos stay private to each student's account. The **[Privacy](https://frontend-dev-34b96cab.up.railway.app/privacy)** page (linked in every page's footer) explains what SOLA stores, what goes to Claude, and how to ask for a copy or deletion. The site follows Israeli Standard 5568 (WCAG 2.0 AA) and has a public accessibility statement: [dev](https://frontend-dev-34b96cab.up.railway.app/accessibility), production: `<production URL>/accessibility` (added at release).

> **AI:** the deployed dev version uses the real Claude API, with daily limits per student (8 outfit requests, 2 style analyses, 40 clothing suggestions). Tests, CI and local runs use a fake AI (`AI_FAKE=1`), never the paid API.

### Screenshots

| Style questionnaire | Colours |
|---|---|
| ![Style questionnaire: what is your core daily aesthetic?](docs/screenshots/01-style-quiz.jpg) | ![Style questionnaire: which colours feel most like you?](docs/screenshots/02-colours.jpg) |
| **Inspiration upload** | **Wardrobe setup** |
| ![Show SOLA your style: upload 3 to 8 inspiration images](docs/screenshots/03-inspiration.jpg) | ![Build your wardrobe with ease: 10 of 10 pieces](docs/screenshots/04-wardrobe-setup.jpg) |
| **AI Stylist** | **Weather by city** |
| ![AI Stylist chat: what are we dressing for today? (the student's city is blurred)](docs/screenshots/05-stylist.jpg) | ![AI Stylist: add your city for the weather](docs/screenshots/06-weather-city.jpg) |
| **My Style: AI style analysis** | |
| ![My Style: 3 of 8 inspiration looks, all of them in the analysis, and the personal aesthetic Polished Denim & Warm Classics with a style summary (the inspiration photos are blurred)](docs/screenshots/07-my-style.jpg) | |

## Tech stack

| Part | Technology |
|---|---|
| **Frontend** (`frontend/`) | Next.js 16 (App Router, TypeScript), Tailwind CSS v4, the Quiet Atelier design system |
| **Backend** (`backend/`) | Node 24 + TypeScript API with Hono. It's called only by the frontend's server code and is never public |
| **Accounts** | Better Auth: email and password, 7-day sessions in `__Secure-`, HttpOnly, SameSite=Lax cookies, rate-limited sign-in and sign-up |
| **Database** | Neon Postgres: separate `dev` and `production` branches, and a restricted runtime role that can't change the schema |
| **Photo storage** | A private Railway Bucket. Photos are re-encoded without location data and shown **only through SOLA's own address** (`/photos/…`), after checking the session and that the photo is hers. Browsers never contact the bucket |
| **AI** | Anthropic Claude: **Opus 5.5** for the style analysis only; **Haiku 5.5** for clothing tagging and the stylist (with tools for wardrobe, style and weather). Outputs are validated, with daily limits per student and overall, and a total budget cap |
| **Weather** | Open-Meteo forecasts and city search (only the city is used, never the exact location) |
| **Hosting** | Railway: a public `frontend` and a private `backend` (private networking) per environment, `dev` ← `dev` and `production` ← `main` |
| **Quality** | Vitest unit tests, Playwright E2E tests (desktop, mobile, axe WCAG AA), GitHub Actions CI, CodeQL and a secret scan |

## Project layout

```
frontend/   Next.js web app: pages, components, Quiet Atelier design
backend/    API server
e2e/        End-to-end regression tests (Playwright)
backend/db/ Neon database schema (migrations)
docs/       Workflow and security-review guides
```

## Run it locally

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy the example environment files and fill them in (see the comments inside):
   ```bash
   cp frontend/.env.example frontend/.env.local
   cp backend/.env.example backend/.env
   ```
3. Set up the database (the Neon **`dev`** branch, never `production`): put the `dev` owner connection string in `backend/.env`, then:
   ```bash
   npm run db:migrate -w backend
   npm run db:create-app-role -w backend
   ```
4. Start the frontend and backend together:
   ```bash
   npm run dev
   ```
5. Open http://localhost:3000 (the backend health check is at http://localhost:4000/health).

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the frontend (:3000) and backend (:4000) dev servers |
| `npm run build` | Build both for production |
| `npm run lint` | Check the code with ESLint |
| `npm run typecheck` | Check TypeScript types |
| `npm test` | Run unit tests (Vitest) |
| `npm run test:e2e` | Run the end-to-end regression suite (Playwright; build first) |
| `npm run security` | Dependency audit + secret scan |
| `npm run test:db -w backend` | Database tests (needs `TEST_DATABASE_URL`; `test:db:neon` makes a temporary Neon branch for you) |
| `npm run check` | Everything above, in order. Run before every pull request |

## Contributing

Work on a feature branch made from `dev`, then open a pull request into `dev`. See [docs/WORKFLOW.md](docs/WORKFLOW.md) for the branch model and the required tests, and [docs/SECURITY_REVIEW.md](docs/SECURITY_REVIEW.md) for the security review that comes before every PR.

Deployment (Railway, `production` ← `main`, `dev` ← `dev`): see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

Pilot survey (questions, how to calculate the targets, limitations): see [docs/PILOT_SURVEY.md](docs/PILOT_SURVEY.md).

Data requests (a copy or deletion of a student's data, done by hand until self-service deletion): see [docs/DATA_REQUESTS.md](docs/DATA_REQUESTS.md).

Never commit real API keys. They belong in `frontend/.env.local` and `backend/.env`, which git ignores.
