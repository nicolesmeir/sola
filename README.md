# SOLA — Smart Outfit & Look Assistant

SOLA is an AI personal stylist for university students. You upload photos of clothes you already own, set up a short style profile, and chat with the stylist. It suggests outfits made **only from your own wardrobe** and shows each one as a collage of your real clothing photos.

See [PRD.md](PRD.md) for the full product requirements.

## Tech stack

- **Frontend (`frontend/`):** Next.js (App Router, TypeScript) + Tailwind CSS
- **Backend (`backend/`):** Node + TypeScript API (Hono): accounts and login (Better Auth), profile and onboarding
- **Database:** Neon Postgres. **Photo storage:** Railway Buckets (coming with the wardrobe feature)
- **AI:** Anthropic Claude API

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
