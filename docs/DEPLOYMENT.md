# Deploying SOLA on Railway

> How the services, Neon and the AI connect (with diagrams): [ARCHITECTURE.md](ARCHITECTURE.md).

Railway project **`sola`** (renamed from `virtuous-compassion` on 2026-12-20). Two environments, two services each:

| | `production` | `dev` |
|---|---|---|
| Deploys from | `main` (release PR from `dev`, 1 teammate approval) | `dev` |
| `frontend` | **public**: https://sola-outfits.up.railway.app | **public**: https://frontend-dev-34b96cab.up.railway.app |
| `backend` | **private**: no domain, no TCP proxy | **private**: `backend.railway.internal:4000` only |
| Neon branch | `production` (real pilot users only) | `dev` (test accounts only) |

### Current state (2026-12-31)
- **`production`:** **live since 31 December 2026** at **https://sola-outfits.up.railway.app**.
  - `frontend` and `backend` both deploy from `main`. The backend is private.
  - The pre-deploy step applies the migrations to the Neon `production` branch.
  - Photos go to the private bucket `sola-photos-prod`.
  - Not indexed by search engines (`SEARCH_INDEXING` unset, #87).
  - AI: cap $2.72, Anthropic workspace `sola_prod` ($2/month); daily limits of 6 analyses, 150 outfit requests and 300 tags.
  - The `frontend` sleeps when idle; the `backend` **stays awake** (`sleepApplication: false`).
  - Checked by the read-only [smoke checks](SMOKE_CHECKS.md). Automatic production and daily runs start once the updated workflow reaches `main` with the next release. Until then, check it by hand: `npm run smoke -- https://sola-outfits.up.railway.app`.
- **`dev`:** live. `frontend` and `backend` both deploy from the `dev` branch. Both sleep when idle: the backend since 2026-12-31, to save trial credit. So the first visit after a quiet period takes about 10–25 s while it wakes.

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
- **Healthchecks and restarts** (Railway settings, checked 2027-01-01):

  | Service | Path | Timeout | Restart |
  |---|---|---|---|
  | `dev` frontend | `/` | 60 s | on failure, 3 retries |
  | `dev` backend | `/health` | 60 s | on failure, 3 retries |
  | `production` frontend | `/` | **180 s** | on failure, **10 retries** |
  | `production` backend | `/health` | **180 s** | on failure, **10 retries** |

  `frontend/railway.json` and `backend/railway.json` record the **dev** values (60 s, 3 retries). Production's values are set only in Railway.
- **Migrations:** the backend's pre-deploy command, `npm run migrate -w backend`, runs before traffic switches to a new version.
- **Sleep when idle:** `frontend` sleeps in both environments (`sleepApplication: true`).
  - The **production backend stays awake** (`sleepApplication: false`). `backend/railway.json` records production's value.
  - The **dev backend sleeps** when idle since 2026-12-31 (user decision, to save trial credit), so dev is the exception to `railway.json`.
  - History: on 2026-12-21 the dev backend was kept awake (user decision). Reason: when both slept, the woken frontend kept dialing the backend's pre-sleep private address (`ECONNREFUSED`/`ETIMEDOUT` to `backend.railway.internal`) for over 40 s after the backend was up, so first visits showed the "Just a moment" page. Cost: about $1.50–2.70/month of trial credit (≤270 MB RAM, ~0.001 vCPU).
- **After the trial (~2027-01-19)** the account moves to the Free plan, where **every service must sleep when idle** and the limit is 3 services per project (0.5 GB RAM each, 1 bucket). The awake backend then isn't possible without the paid Hobby plan, so the cold-start issue would return. Decide before the pilot outlives the trial (user approval needed for any paid plan).
- **Node:** from `.nvmrc` (24). The build logs show `idiomatic-version-file (24.x)`.

## Setting up an environment (how `dev` and `production` were built)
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
| frontend | `SEARCH_INDEXING` | **not set** during the pilot (no environment is indexed). Only after the pilot: `on` in production lets search engines index it (read at build time, so redeploy). |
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
- **Every environment, first:** run the read-only [smoke checks](SMOKE_CHECKS.md).
  - **Dev** deploys are checked automatically now.
  - Automatic checks after **production** deploys, the **daily** run and **Run workflow** start only once the updated workflow reaches `main` with the next release (GitHub uses the workflow file on `main` for those).
  - Until then, check production by hand after each production deploy: `npm run smoke -- https://sola-outfits.up.railway.app`.

  They check:
  - public pages, the 404 page and the security headers;
  - that the site isn't indexed;
  - the secure session cookie and backend isolation.

  They use only GET requests: no accounts, no uploads and no AI calls, so they're safe and free for `production`.
- **`dev`:** run the regression specs that don't create accounts against the live URL:
  ```bash
  E2E_BASE_URL=https://frontend-dev-34b96cab.up.railway.app npx playwright test \
    e2e/public-pages.spec.ts e2e/auth-forms.spec.ts e2e/accessibility.spec.ts e2e/backend-health.spec.ts
  ```
  The backend specs skip, which is expected since the backend is private. **Don't run `e2e/auth-flow.spec.ts` against a deployed URL.** It signs up many accounts per minute from one IP, so the real rate limit (5/min) correctly blocks it. It runs in CI and locally instead. On the live site, do one sign-up → questionnaire → log-in smoke test with an `@example.test` account (Neon `dev` only).
- **`production`:** no E2E suite, and **no automated test that signs up or calls the AI**. After a release, at most one manual sign-up → questionnaire → log-in smoke test, then delete that account ([DATA_REQUESTS.md](DATA_REQUESTS.md), step 4).
- **Design:** screenshots of `/`, `/login`, `/signup` and the questionnaire match the local build. On 2026-12-20 the deployed `dev` pages were byte-for-byte identical to the original baseline.

## Release checklist: confirm the deployed commit (added 2026-12-29)
**Always check that each service runs the expected commit. A green status isn't enough.** On 2026-12-28 two PRs merged 43 seconds apart: #62 (code), then #64 (docs only). Railway evaluated its watch paths on the newest commit alone, so it marked **both** dev services `SKIPPED`. Dev kept running the code from before #62 while everything looked green.

After every merge into `dev`, and at every production deploy:
1. Note the expected commit, i.e. the head of the branch the environment deploys from (`git rev-parse origin/dev` or `origin/main`).
2. For **each** service (`frontend` and `backend`), open its latest deployment and compare its commit with the expected one. In the dashboard: service → Deployments, the commit under the newest entry. Via MCP: `list-deployments`, `meta.commitHash`.
3. A `SUCCESS` on an older commit, or a `SKIPPED` for a push that included code, means the code wasn't deployed. Redeploy that exact commit (dashboard: ⋮ → Redeploy, or "Deploy latest commit"; MCP: `redeploy` with `commitSha`), then check again.
4. Only then run the smoke and security checks, and for production also confirm SOLA is **not indexed during the pilot**: `robots.txt` says `Disallow: /` and pages say `noindex, nofollow`, in every environment, production included. `SEARCH_INDEXING` must stay unset (#87).

## Seeing the services in the dashboard
railway.com → **Projects** → **sola** → environment switcher at the top → **dev** (or **production**). The canvas shows two separate service cards: `frontend` (with its public URL) and `backend` (no public URL; **Settings → Networking** shows only `backend.railway.internal`). Sleeping services show "Sleeping". Open the frontend URL first to wake both.

## Costs
- **Railway:** about $10/GB-month RAM and $20/vCPU-month, billed per second. Builds are free. Trial: one-time $5 credit, expires 30 days after sign-up (about 2027-01-19); when credit runs out, services stop until the next cycle or an upgrade (bucket files and volumes are kept). With only the production backend awake, expect about $0.10–0.11/day (~$3/month), mostly the production backend. **Alert the user if the remaining credit falls below $2.**
- **Neon:** Free plan, $0.
- **Railway Buckets:** `sola-photos` (`dev`, created 2026-12-21, test photos only) and `sola-photos-prod` (`production`, created empty 2026-12-27, region `iad`). Separate buckets with separate credentials; nothing is copied between them. $0.015/GB-month, API operations and bucket egress free; trial allows up to 50 GB-month. The pilot needs about 110 MB (20 students); delivering photos through the frontend costs about $0.05–0.15 of service egress. When the trial ends, switch to the Free plan (no payment) or files become unavailable until then.
- **Claude:** style analysis (Opus 5.5) about $0.03–0.05 per analysis (3–8 looks, all of them analyzed); clothing tag (Haiku 5.5) about $0.0002; outfit request about $0.036 on Opus 5.5 or $0.001 on Haiku 5.5 (live tests 2026-12-24/26). See "AI budget" below.
- **Upgrades:** any plan upgrade needs explicit approval.

### Before the trial ends (about 2027-01-19): decide with the user
- **Two buckets vs. the Free plan's limit of 1 bucket.** `dev` and `production` each have one. Check whether Railway counts them per environment or per project. If the limit applies, the options are: retire the dev bucket, or approve a plan change. **The dev bucket and its photos are never deleted without the user's explicit approval**, even after the trial.
- **Awake production backend:** not possible on the Free plan (see "Cold starts after the trial").
- **Remaining credit:** check the bill; alert the user below $2.

## AI budget (persistent, per environment)
Every Claude call reserves its worst-case cost in the `ai_spend` table and is refused once `AI_TOTAL_BUDGET_USD` would be passed; afterwards it's settled to the real cost (or released if nothing was billed). It survives restarts and redeploys. The backend logs one line per call (`[ai] budget: outfits $0.0010, $0.1234 of $4.3500 used`), with no user data.
- **One Anthropic balance, two ledgers.** `dev` and `production` each have their own database, so each has its own budget. Set them so they add up to no more than the balance. Current split (user decision 2026-12-27, balance $3.47): production **$2.72**, dev **$0.25**, **$0.50 reserve** kept untouched. Production verification calls count against production's $2.72; using the reserve needs the user's approval.
- **Anthropic workspace limits (monthly, reset on the 1st at 00:00 UTC):** `sola_prod` $2/month, `Sola-dev` $1/month. In December production can spend at most $2; the rest of its $2.72 is available from January. When Anthropic refuses a call for a spending limit (workspace limit, organization cap or empty balance), students see a calm "temporarily unavailable" message (the reason, `app-cap` or `provider-limit`, is only in the logs) and the daily slot is refunded; temporary rate limits stay "try again in a moment".
- **Hard limit at Anthropic as well (user's step, Console):** a separate workspace and API key per environment, each with a spend limit matching its budget, and automatic reload off. Anthropic then refuses calls past the limit even if SOLA's ledger were wrong; SOLA shows the same calm "temporarily unavailable" message.
- **Checking what's spent:** `select feature, model, count(*), sum(cost_microusd)/1e6 as usd from ai_spend where not test group by 1, 2;` (run as the owner role).
- **Changing a budget** is a Railway variable change (`AI_TOTAL_BUDGET_USD`), approved by the user. Raising it doesn't buy credit; it only lets SOLA use more of the existing balance.

## Known issues (not blocking the MVP)
- **Owner migration credentials on the running service (accepted for the pilot, option A, user decision 2026-12-28).** Railway gives a service's variables to both the pre-deploy step and the running app; there is no "pre-deploy only" variable. So `DATABASE_URL_MIGRATIONS` (the `neondb_owner` role) is present when the backend process starts. `backend/src/db/runtime-guard.ts` deletes it from the process environment at startup, before any other module loads, and refuses to start unless `DATABASE_URL` is a different, restricted role (no superuser or admin rights, can't create objects, owns no tables), as `sola_app` is.
  - **Residual risk:** the owner credentials still exist outside the running app. They're in the service's Railway variables, visible to anyone with access to the project. They're used by the pre-deploy migration step, so a compromised build dependency or migration script could read them. And they're in the process environment for the moment before the guard's first import runs. Whoever obtains them gets schema-owner access: create, alter or drop tables, and read pilot events. The running app never uses them.
  - **Future improvement (option B):** remove `DATABASE_URL_MIGRATIONS` from Railway entirely. Run migrations from a trusted machine before each release (`DATABASE_URL_MIGRATIONS="$(neon connection-string …)" node --import tsx src/db/migrate-cli.ts`, as for the first production setup). Change the pre-deploy step to a read-only check that refuses to deploy if the database lacks a migration the code expects. Costs: a small code PR and one manual step per release.
- ~~**Wardrobe item cap under concurrent uploads**~~ **fixed (2026-12-24):** `addItem` now counts and inserts inside one transaction under a per-student advisory lock (`pg_advisory_xact_lock`), so simultaneous uploads can't pass the 100-piece cap (DB test: 10 parallel inserts at a cap of 3 → exactly 3).
- **Cold start after the trial:** see "Cold starts after the trial" below.

## Cold starts after the trial (investigated 2026-12-24, no plan change made)
**What changes:** on the Free plan every service runs serverless: it sleeps after 5–10 minutes without *outbound* traffic and wakes on the next request (Railway docs, Free plan). Today the production backend stays awake; after ~2027-01-19 it can't, unless the account upgrades.

**What a cold start costs a student:** the first visit after an idle period wakes the frontend (a few seconds), then the backend (~13 s to listen, measured 2026-12-21). In that test the woken frontend also kept reaching the backend's *old* private address for up to ~40 s. So the first page that needs data can take up to ~45 s, once per idle period. The page shows "Getting your atelier ready…" meanwhile, and nothing fails (`lib/api/wake.ts` retries only requests that never reached the backend).

**Free mitigation (in place since this PR):** every page request to the frontend also wakes the backend in the background, at most once a minute (`lib/api/warm.ts`, called from `proxy.ts`). A student usually spends 10–30 s on the welcome and login pages, so the backend is mostly awake by the time she has signed in.

**Options:**
| Option | Reliability | Cost | Notes |
| --- | --- | --- | --- |
| **A. Hobby plan** (recommended for the pilot) | Always on: no cold starts | $5/month, which includes $5 of usage; SOLA uses ~$3/month (mostly the awake production backend), so ~$5/month in total | Needs the user's approval. Also allows custom domains and choosing the region. |
| B. Free plan + the warm-up above | First visit after idle: usually a short wait, worst case ~45 s once | $0 | Untested on the Free plan. Can be measured on dev by letting the backend sleep for a day (a settings change on dev, no cost; ask first). |
| C. Keep the backend awake on the Free plan with outbound traffic (e.g. a held database connection) | Like A | $0 on Railway | Not recommended: keeps the Neon compute awake 24/7 and uses up its free compute hours, and works against the plan's intent. |
| D. Merge frontend and backend into one service | No private-network hop | $0 | Not possible: the lecturer requires separate frontend and backend. |

Also check before the pilot: the Free plan allows 3 services per project and 1 bucket. With `frontend`, `backend` and `sola-photos` in both `dev` and `production`, confirm how Railway counts services across environments.
