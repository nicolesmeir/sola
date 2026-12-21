# Deploying SOLA on Railway

Railway project **`sola`** (renamed from `virtuous-compassion` on 2026-12-20). Two environments, two services each:

| | `production` | `dev` |
|---|---|---|
| Deploys from | `main` (release PR from `dev`, 1 teammate approval) | `dev` |
| `frontend` | **public** `*.up.railway.app` domain | **public**: https://frontend-dev-34b96cab.up.railway.app |
| `backend` | **private**: no domain, no TCP proxy | **private**: `backend.railway.internal:4000` only |
| Neon branch | `production` (real pilot users only) | `dev` (test accounts only) |

### Current state (2026-12-20)
- **`dev`:** live. `frontend` and `backend` both deploy from the `dev` branch. The `frontend` sleeps when idle; the `backend` stays awake (since 2026-12-21, see below).
- **`production`:** not released yet. `frontend` still runs the old pre-migration build from `main`. It has no domain and is set to sleep when idle, so it's unreachable and costs almost nothing. `backend` hasn't been added to `production` yet. The first release (Step E below) sets both up.

IDs, for the CLI and API: project `5d0b464d-aa21-4283-86eb-61a87f0c38f4`, environments `production` `9db5d11e-4a3f-4b02-8fc4-20c71a028e3e` and `dev` `12c0d956-75f3-470f-8855-8bedcee1dedf`, services `frontend` `9ade6658-2964-4f6b-8aeb-b38ef4d9b9f5` and `backend` `ad99e3ec-1294-4793-9681-41a66760d8cf`.

## Service settings: `railway.json` is the reviewed record, applied by hand
Railway no longer lets new services read their settings from a config file (`railwayConfigFile` is deprecated), and our `railway.json` files live in subfolders that Railway wouldn't pick up anyway. So:

- **[`frontend/railway.json`](../frontend/railway.json) and [`backend/railway.json`](../backend/railway.json) are the source of truth.** They're reviewed in PRs like any code.
- **The same values are applied directly to each service, per environment**, in Railway's service settings. Railway does **not** read these files.
- **When you change a setting, change both** in the same PR: edit the `railway.json`, then apply it to each environment (after merge for `dev`, at release for `production`). Example, with the Railway MCP `update-service` tool or the CLI:
  ```bash
  railway environment edit --project <project-id> --environment dev \
    --service-config backend deploy.healthcheckTimeout 60
  ```
- **Check for drift** after any change: `railway environment config --json` (or the MCP `describe-service` tool) for each environment should match the `railway.json` files.

What the settings are:
- **Root directory: the repo root** for both services, because npm workspaces need the root lockfile. Build/start: `npm run build|start -w frontend` and `-w backend`.
- **Watch paths** (`frontend/**` or `backend/**`, plus `package*.json` and `.nvmrc`), so a frontend-only change doesn't redeploy the backend, and the reverse.
- **Healthchecks:** `/` (frontend) and `/health` (backend), 60 s. Restart on failure, 3 retries.
- **Migrations:** the backend's pre-deploy command, `npm run migrate -w backend`, runs before traffic switches to a new version.
- **Sleep when idle:** `frontend` sleeps (`sleepApplication: true`); the **`dev` backend stays awake** (`sleepApplication: false`, user decision 2026-12-21). Reason: when both slept, the woken frontend kept dialing the backend's pre-sleep private address (`ECONNREFUSED`/`ETIMEDOUT` to `backend.railway.internal`) for over 40 s after the backend was up, so first visits showed the "Just a moment" page. Cost: about $1.50–2.70/month of trial credit (≤270 MB RAM, ~0.001 vCPU).
- **After the trial (~2027-01-19)** the account moves to the Free plan, where **every service must sleep when idle** and the limit is 3 services per project (0.5 GB RAM each, 1 bucket). The awake backend then isn't possible without the paid Hobby plan, so the cold-start issue would return. Decide before the pilot outlives the trial (user approval needed for any paid plan).
- **Node:** from `.nvmrc` (24). The build logs show `idiomatic-version-file (24.x)`.

## Setting up an environment (how `dev` was built; repeat for `production` at release)
Every change is **scoped to one environment**. Several Railway operations (connecting a repo, changing settings) apply to *all* environments unless you scope them, so always pass the environment and stage the changes:
1. Create the environment **empty** (not duplicated from another), with initial deploys skipped.
2. **Stage, for that environment only:**
   - connect `nicolesmeir/sola` on the right branch to `frontend` and `backend`;
   - apply the `railway.json` settings to each;
   - set the non-secret variables (table below).
3. Review the staged changes (`get-staged-changes`). **Check the other environment has nothing staged**, then commit only this environment.
4. Generate the **frontend** domain only.
5. Set the secrets with `--stdin` (below). Redeploy the backend if its first deploy ran without them.
6. Run the security checks and the verification below.

## Variables (set per environment, never committed)

| Service | Variable | Value |
|---|---|---|
| backend | `DATABASE_URL` | Neon **pooled** URL for that environment's branch, as **`sola_app`** (`sslmode=verify-full`) |
| backend | `DATABASE_URL_MIGRATIONS` | Neon **direct** URL, as the owner. Used only by the pre-deploy migration. The running backend deletes it from its environment at startup and refuses to start if `DATABASE_URL` is the owner or any privileged role ([`runtime-guard.ts`](../backend/src/db/runtime-guard.ts)) |
| backend | `BETTER_AUTH_SECRET` | new random 32+ char value, **different per environment** (and different from any local one) |
| backend | `BETTER_AUTH_URL` | `https://${{frontend.RAILWAY_PUBLIC_DOMAIN}}` (exact https frontend origin) |
| backend | `PORT` | `4000` |
| backend | `NODE_ENV` | `production` |
| frontend | `BACKEND_URL` | `http://${{backend.RAILWAY_PRIVATE_DOMAIN}}:${{backend.PORT}}` |
| backend | `BUCKET_ENDPOINT`, `BUCKET_REGION`, `BUCKET_NAME`, `BUCKET_ACCESS_KEY_ID`, `BUCKET_SECRET_ACCESS_KEY` | reference variables to that environment's **private** bucket: `${{sola-photos.ENDPOINT}}`, `${{sola-photos.REGION}}`, `${{sola-photos.BUCKET}}`, `${{sola-photos.ACCESS_KEY_ID}}`, `${{sola-photos.SECRET_ACCESS_KEY}}`. Required: a deployed backend refuses to start without them |
| backend | `ANTHROPIC_API_KEY` | optional. Without it, style analysis is **off** (503, no cost). Key from an Anthropic workspace **with a monthly spend limit**; set with `--stdin` only after the user approves spending |
| backend | `AI_GLOBAL_DAILY_LIMIT` | optional, default `40` analyses/day for all students together (each student also gets 2/day) |
| backend | `AI_TAG_GLOBAL_DAILY_LIMIT` | optional, default `400` clothing tags/day (Haiku) for all students together (each student also gets 40/day) |

`AI_FAKE` / `STORAGE_FAKE` are for local runs and tests only: a deployed backend refuses to start with them.

**Secrets never appear on screen.** Pipe them into Railway, and list only variable **names** afterwards:
```bash
grep '^DATABASE_URL=' <env file> | cut -d= -f2- | tr -d '\n' \
  | railway variable set DATABASE_URL --stdin --project <id> --environment <env> --service backend --skip-deploys
node -e 'process.stdout.write(require("crypto").randomBytes(32).toString("base64url"))' \
  | railway variable set BETTER_AUTH_SECRET --stdin --project <id> --environment <env> --service backend --skip-deploys
```
Create the `sola_app` role for a Neon branch with `npm run db:create-app-role -w backend -- --env-file <temp file>`, then delete the temp file. Never print `.env` contents, not even masked.

## Security checks after every deploy (and after any Railway change)
From the auth security review. See CLAUDE.md, *Deployment security requirements*. All five passed on `dev` on 2026-12-20.
1. `backend` has **no domain** (list-domains shows none), and the E2E backend specs can't reach it from outside.
2. `BETTER_AUTH_URL` is the exact `https://` frontend origin. The session cookie is `__Secure-sola.session_token` with `Secure; HttpOnly; SameSite=Lax`.
3. **Client IP can't be spoofed:** send 6+ sign-in attempts to the frontend, each with a different fake `X-Real-IP`. The limit must still trigger ("Too many attempts…"), because Railway's edge overwrites `X-Real-IP`. If it doesn't, fix `clientIp()` in `frontend/src/lib/api/backend.ts` before going further.
4. A sign-in POST to the backend with a foreign `Origin` is refused (403). Tested in CI. Re-check from inside the network only if config changed.
5. Separate secrets and Neon branches per environment. The `dev` and `production` variable sets must not share `BETTER_AUTH_SECRET` or a Neon branch.

## Verifying a deploy
- **`dev`:** run the regression specs that don't create accounts against the live URL:
  ```bash
  E2E_BASE_URL=https://frontend-dev-34b96cab.up.railway.app npx playwright test \
    e2e/public-pages.spec.ts e2e/auth-forms.spec.ts e2e/accessibility.spec.ts e2e/backend-health.spec.ts
  ```
  The backend specs skip, which is expected since the backend is private. **Don't run `e2e/auth-flow.spec.ts` against a deployed URL.** It signs up many accounts per minute from one IP, so the real rate limit (5/min) correctly blocks it. It runs in CI and locally instead. On the live site, do one sign-up → questionnaire → log-in smoke test with an `@example.test` account (Neon `dev` only).
- **`production`:** no E2E suite. One manual sign-up → questionnaire → log-in smoke test, then delete that account.
- **Design:** screenshots of `/`, `/login`, `/signup` and the questionnaire match the local build. On 2026-12-20 the deployed `dev` pages were byte-for-byte identical to the original baseline.

## Seeing the services in the dashboard
railway.com → **Projects** → **sola** → environment switcher at the top → **dev**. The canvas shows two separate service cards: `frontend` (with its public URL) and `backend` (no public URL; **Settings → Networking** shows only `backend.railway.internal`). Sleeping services show "Sleeping". Open the frontend URL first to wake both.

## Costs
- **Railway:** about $10/GB-month RAM and $20/vCPU-month, billed per second. Builds are free. Trial: one-time $5 credit, expires 30 days after sign-up (about 2027-01-19); when credit runs out, services stop until the next cycle or an upgrade (bucket files and volumes are kept). With the frontend sleeping and the dev backend awake, expect roughly $2–4/month. **Alert the user if the remaining credit falls below $2.**
- **Neon:** Free plan, $0.
- **Railway Bucket** (`sola-photos`, `dev` only, created 2026-12-21): $0.015/GB-month, API operations and bucket egress free; trial allows up to 50 GB-month. The pilot needs about 50 MB. When the trial ends, switch to the Free plan (no payment) or files become unavailable until then.
- **Claude (style analysis):** `claude-opus-5-5`, about $0.05–0.08 per analysis. Not enabled yet (no key). Safeguards: 2/student/day, global daily limit, one at a time per student, unchanged input reuses the saved summary, Anthropic workspace spend limit.
- **Upgrades:** any plan upgrade needs explicit approval.

## Before production (known issues, not blocking the MVP)
- **Wardrobe item cap under concurrent uploads** (security review, PR #23): the 100-piece cap is checked inside the insert, so several simultaneous uploads at 99 pieces can slightly exceed it (the student's own quota only). Fix by locking the student's profile row (`select … for update`) or a per-user advisory lock in `addItem`.
- **Cold start after the trial:** see "Sleep when idle" above.
