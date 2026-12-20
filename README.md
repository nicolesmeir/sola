# SOLA — Smart Outfit & Look Assistant

SOLA is an AI personal stylist for university students. You upload photos of clothes you already own, set up a short style profile, and chat with the stylist. It suggests outfits made **only from your own wardrobe** and shows each one as a collage of your real clothing photos.

See [PRD.md](PRD.md) for the full product requirements.

## Tech stack

- **App:** Next.js (App Router, TypeScript) + Tailwind CSS
- **Accounts, database, image storage:** Supabase
- **AI:** Anthropic Claude API

## Run it locally

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy the example environment file, then fill in your Supabase and Anthropic keys:
   ```bash
   cp .env.example .env.local
   ```
3. In your Supabase project, run the SQL files in `supabase/migrations/` in order.
4. Start the dev server:
   ```bash
   npm run dev
   ```
5. Open http://localhost:3000.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the local dev server |
| `npm run build` | Build for production |
| `npm run start` | Run the production build |
| `npm run lint` | Check the code with ESLint |
| `npm run typecheck` | Check TypeScript types |
| `npm test` | Run unit tests (Vitest) |
| `npm run test:e2e` | Run the end-to-end regression suite (Playwright; build first) |
| `npm run security` | Dependency audit + secret scan |
| `npm run check` | Everything above, in order. Run before every pull request |

## Contributing

Work on a feature branch made from `dev`, then open a pull request into `dev`. See [docs/WORKFLOW.md](docs/WORKFLOW.md) for the branch model and the required tests, and [docs/SECURITY_REVIEW.md](docs/SECURITY_REVIEW.md) for the security review that comes before every PR.

Never commit real API keys. They belong in `.env.local`, which git ignores.
