# SOLA — Smart Outfit & Look Assistant

SOLA is an AI personal stylist for university students. You upload photos of clothes you already own, set up a short style profile, and chat with the stylist. It suggests outfits made **only from your own wardrobe** and shows each one as a collage of your real clothing photos.

See [PRD.md](PRD.md) for the full product requirements.

**Live dev version:** https://frontend-dev-34b96cab.up.railway.app (test data only; the server sleeps when idle, so the first load can take up to a minute)

## What a student can do

1. **Sign up** with email and password.
2. **Style questionnaire:** four quick questions about her everyday aesthetic, colours, fit and where she spends her week.
3. **Inspiration:** upload 3 to 8 looks she loves. Claude turns them into a style analysis: her aesthetic, colour palette and outfit formulas (she can also skip this and analyze later).
4. **Digital wardrobe:** photograph at least 5 pieces (10 recommended). Each piece gets a type and colours, and she can correct them in one tap.
5. **Review** her style and wardrobe, then **Start Styling**.
6. **AI Stylist:** describe the day ("classes, then dinner with friends"), optionally add her city for the weather, and get outfit collages made only from her own photos.
7. **My Wardrobe:** see, filter and edit every piece at any time.
8. **My Style:** see her style analysis, add or remove inspiration looks, edit her answers and reanalyze.

Photos stay private to each student's account. The site follows Israeli Standard 5568 (WCAG 2.0 AA) and has a public [accessibility statement](https://frontend-dev-34b96cab.up.railway.app/accessibility).

> **AI:** the deployed dev version uses the real Claude API, with daily limits per student (8 outfit requests, 2 style analyses, 40 clothing suggestions). Tests, CI and local runs use a fake AI (`AI_FAKE=1`), never the paid API.

### Screenshots

| Style questionnaire | Colours |
|---|---|
| ![Style questionnaire: what is your core daily aesthetic?](docs/screenshots/01-style-quiz.jpg) | ![Style questionnaire: which colours feel most like you?](docs/screenshots/02-colours.jpg) |
| **Inspiration upload** | **Wardrobe setup** |
| ![Show SOLA your style: upload 3 to 8 inspiration images](docs/screenshots/03-inspiration.jpg) | ![Build your wardrobe with ease: 10 of 10 pieces](docs/screenshots/04-wardrobe-setup.jpg) |
| **AI Stylist** | **Weather by city** |
| ![AI Stylist: what are we dressing for today?](docs/screenshots/05-stylist.jpg) | ![AI Stylist: add your city for the weather](docs/screenshots/06-weather-city.jpg) |
| **My Style: AI style analysis** | |
| ![My Style: your personal aesthetic, Polished Off-Duty Classics, with a style summary](docs/screenshots/07-my-style.jpg) | |

## Tech stack

- **Frontend (`frontend/`):** Next.js (App Router, TypeScript) + Tailwind CSS
- **Backend (`backend/`):** Node + TypeScript API (Hono): accounts and login (Better Auth), profile, onboarding, wardrobe and stylist
- **Database:** Neon Postgres. **Photo storage:** a private Railway Bucket; photos are re-encoded without location data and shown through short-lived links
- **AI:** Anthropic Claude API (style analysis, clothing tagging, outfit generation)
- **Hosting:** Railway (`dev` and `production` environments)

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

Never commit real API keys. They belong in `frontend/.env.local` and `backend/.env`, which git ignores.
