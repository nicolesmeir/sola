# Deploying SOLA on Railway

Railway project **`sola`** (formerly `virtuous-compassion`), two environments, two services each:

| | `production` | `dev` |
|---|---|---|
| Deploys from | `main` (release PR from `dev`, 1 teammate approval) | `dev` |
| `frontend` | **public** `*.up.railway.app` domain | **public** `*.up.railway.app` domain |
| `backend` | **private**: no domain, no TCP proxy | **private** |
| Neon branch | `production` (real pilot users only) | `dev` (test accounts only) |

Build and deploy settings live in code: [`frontend/railway.json`](../frontend/railway.json) and [`backend/railway.json`](../backend/railway.json). Each service's **root directory is the repo root** (npm workspaces need the root lockfile), and its **config file path** points at its own `railway.json`. Watch paths keep a frontend-only change from redeploying the backend, and the reverse. Node version comes from `.nvmrc` (24).

- **Sleep when idle** (`sleepApplication: true`): during the Trial/Free plan all four services sleep when idle and wake on the next request (a few seconds' delay). The backend closes idle DB connections after 30 s, so it can sleep. Revisit before the pilot if production should be always-on (needs the Hobby plan: user approval required).
- **Migrations** run as the backend's pre-deploy command (`npm run migrate -w backend`) before traffic switches to a new version.

## Variables (set per environment, never committed)

| Service | Variable | Value |
|---|---|---|
| backend | `DATABASE_URL` | Neon **pooled** URL for that environment's branch, as **`sola_app`** (`sslmode=verify-full`) |
| backend | `DATABASE_URL_MIGRATIONS` | Neon **direct** URL, as the owner. Used only by the pre-deploy migration. The running backend deletes it from its environment at startup and refuses to start if `DATABASE_URL` is the owner or any privileged role ([`runtime-guard.ts`](../backend/src/db/runtime-guard.ts)) |
| backend | `BETTER_AUTH_SECRET` | new random 32+ char value, **different per environment** |
| backend | `BETTER_AUTH_URL` | `https://${{frontend.RAILWAY_PUBLIC_DOMAIN}}` (exact https frontend origin) |
| backend | `PORT` | `4000` |
| frontend | `BACKEND_URL` | `http://${{backend.RAILWAY_PRIVATE_DOMAIN}}:${{backend.PORT}}` |

Set secrets with the Railway CLI from local files or pipes, so values never land in chat logs, shell history or git. Create the `sola_app` role for a branch with `npm run db:create-app-role -w backend -- --env-file <temp file>`, then delete the temp file.

## Security checks after every deploy (and after any Railway change)
From the auth security review. See CLAUDE.md, *Deployment security requirements*.
1. `backend` has **no domain**: `railway domain` / list-domains shows none, and `curl https://<anything>/health` can't reach it.
2. `BETTER_AUTH_URL` is the exact `https://` frontend origin. The session cookie is `__Secure-sola.session_token` with `Secure; HttpOnly; SameSite=Lax`.
3. **Client IP can't be spoofed:** send 6+ sign-in attempts to the frontend, each with a different fake `X-Real-IP`. The 6th must still be rate-limited (429 copy shown). If it isn't, fix `clientIp()` in `frontend/src/lib/api/backend.ts` before going further.
4. A sign-in POST to the backend with a foreign `Origin` is refused (403). Tested in CI. Re-check from inside the network only if config changed.
5. Separate secrets and Neon branches per environment. The `dev` and `production` variable sets must not share `BETTER_AUTH_SECRET` or a Neon branch.

## Verifying a deploy
- `dev`: `E2E_BASE_URL=https://<dev frontend domain> npm run test:e2e` (backend specs skip, since the backend is private). Creates test accounts on the Neon `dev` branch only.
- `production`: **no full E2E suite**. One manual sign-up → questionnaire → log-in smoke test, then delete that account.
- Screenshots of `/`, `/login`, `/signup` and the questionnaire match the local build (design unchanged).

## Costs
Railway bills about $10/GB-month RAM and $20/vCPU-month, per second, and builds are free. With all four services sleeping when idle, expect roughly $1–3/month, within the Trial credit. Neon Free plan: $0. Any plan upgrade needs explicit approval.
