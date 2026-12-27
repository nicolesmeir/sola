# Development workflow

## Branches
| Branch | Purpose | Deploys to (once Railway is set up) |
|---|---|---|
| `main` | What students use. Only updated by a release PR from `dev`. | Railway `production` |
| `dev` | Integration branch: every feature lands here first. | Railway `dev` |
| `feat/…`, `fix/…`, `chore/…`, `docs/…` | One branch per feature or fix, made from `dev`. | — |

`main` and `dev` are protected: no direct pushes, force-pushes or deletion. Changes arrive only through pull requests.

## Making a change
1. `git switch dev && git pull`, then `git switch -c feat/<short-name>`
2. Build the feature, with unit tests for new logic and E2E tests for new user-facing behavior
3. Before opening the PR, run the full gate:
   ```bash
   npm run check     # lint → typecheck → unit tests → build → E2E regression → security checks
   npm run test:db:neon -w backend   # if the change touches backend/
   ```
   Then run `/security-review` in Claude Code and work through [SECURITY_REVIEW.md](SECURITY_REVIEW.md)
4. Push and open a PR into `dev` using the template. CI must be green.
5. After merge, check the change on the dev environment
6. To release, open a PR from `dev` into `main`, after the E2E regression passes against the dev environment

## Tests
| Kind | Where | Command |
|---|---|---|
| Unit | `frontend/src/**/*.test.ts`, `backend/src/**/*.test.ts` (Vitest) | `npm test` |
| Database | `backend/src/**/*.db.test.ts` (Vitest on real Postgres: migrations, restricted app role, cross-account isolation). Each test file gets its own throwaway schema and role | CI: automatic. Locally: `npm run test:db:neon -w backend` (temporary Neon branch from `dev`, deleted afterwards) |
| E2E regression | `e2e/*.spec.ts` (Playwright, desktop + Pixel 7 viewports, axe WCAG 2.0 AA checks, backend API checks) | `npm run build && npm run test:e2e` |

- E2E runs **over HTTPS** like Railway: a test-only TLS proxy (`scripts/https-proxy.mjs`, throwaway self-signed cert, needs `openssl`) on :3443 in front of the frontend (:3100) and backend (:4100). Browsers then enforce real `__Secure-` cookie rules (see `e2e/session-cookies.spec.ts`). To run it against a deployed **dev** environment: `E2E_BASE_URL=https://<dev-url> npm run test:e2e`. The backend specs are skipped there, because the backend is private. Never point it at production.
- First time only: `npx playwright install chromium`.
- Tests never use real user data. Each test creates its own throwaway accounts on a dev or test database.

## Reporting bugs and ideas
Open a GitHub issue with the **Bug report** or **Feature idea** form (`.github/ISSUE_TEMPLATE/`). The forms ask for the screen, environment and steps, so a bug can be reproduced without a back-and-forth. The repository is public: never attach clothing or inspiration photos, emails or passwords. Pilot students write to solaoutfits@gmail.com instead. A fix links its issue in the PR (`Fixes #12`), which closes the issue when the PR is merged.
