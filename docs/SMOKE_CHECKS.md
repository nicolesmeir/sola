# Production smoke checks

Quick, **read-only** checks that a deployed SOLA frontend is up and configured safely. Run them after every deploy to `dev` or `production`, and after any Railway change. They create no accounts, upload nothing and never call the AI, so they're safe for `production` and cost nothing.

They complement the [security checks after every deploy](DEPLOYMENT.md#security-checks-after-every-deploy-and-after-any-railway-change). They don't replace them.

## What they check

| Check | Passes when |
|---|---|
| Public pages `/`, `/login`, `/signup`, `/accessibility` | each returns 200, shows SOLA and sends all 7 security headers (same list as `e2e/security-headers.spec.ts`) |
| 404 page | an unknown URL returns **404** with SOLA's own page and the security headers |
| Signed-out redirect | `/stylist` without a session redirects to `/login` **on SOLA's own origin** (a redirect to another host, an `http://` downgrade or another port fails, even if the path is `/login`) |
| Secure session cookie | `/session/expired` with a fake `__Secure-sola.session_token` asks the backend, gets 401, redirects to `/login` on SOLA's origin, and clears the cookie: empty value, **really expired** (`Max-Age=0` or an `Expires` date in the past; a cookie without either would survive as a session cookie) and `Secure; HttpOnly; SameSite=Lax; Path=/`. This also proves the frontend reaches the private backend. |
| Backend not exposed through the frontend | `/api/me`, `/api/auth/get-session` and `/health` on the frontend don't answer with backend JSON |
| Backend has no public address (optional) | every URL in `SMOKE_BACKEND_URLS` is **unreachable** or gets Railway's own **404 Application not found**. Any other answer fails, **including a 5xx**: a 502 or 503 can come from the backend itself (erroring or waking up), so it proves nothing. |

The first request wakes the services if Railway put them to sleep, which can take up to a minute.

## How to run

**Automatically after every `dev` deploy:** Railway reports each deploy to GitHub (the **Deployments** list). When a deploy of `sola / dev` succeeds, the **Smoke checks** workflow runs against the dev site by itself. A failed run shows a red ✗ next to that deploy's commit. At release, add `sola / production` and its URL to `.github/workflows/smoke.yml`.

**From GitHub (no setup):** Actions → **Smoke checks** → **Run workflow**, then enter the frontend URL. The default is `dev`. The workflow also runs on any pull request into `dev` that changes the checks.

> GitHub only shows **Run workflow** once `.github/workflows/smoke.yml` is on the default branch (`main`). Until the next release, use the pull-request run or run it locally.

**Locally** (Node 24, no install needed):

```bash
npm run smoke -- https://frontend-dev-34b96cab.up.railway.app
# or
SMOKE_URL=https://frontend-dev-34b96cab.up.railway.app node scripts/smoke.mjs
```

To also confirm the backend has no public address, list any address it might have had:

```bash
SMOKE_BACKEND_URLS="https://backend-dev-xxxx.up.railway.app" npm run smoke -- https://frontend-dev-34b96cab.up.railway.app
```

The exit code is 0 when every check passes and 1 when any check fails. Each line shows ✓ or ✗ with the reason.

## Backend isolation: deployment checks (mandatory)

The script can only see the site from the outside, and only the addresses you give it, so a pass doesn't prove the backend is private. **Always** confirm in Railway, for each environment, after every deploy and Railway change (the script prints this reminder at the end of every run):

1. **backend → Settings → Networking:** no public domain and no TCP proxy. Only private networking is listed.
2. **frontend → Variables:** `BACKEND_URL` uses the private address (`*.railway.internal`), not a public one.
3. The X-Real-IP spoofing check in [DEPLOYMENT.md](DEPLOYMENT.md#security-checks-after-every-deploy-and-after-any-railway-change), item 3.

## Results

| Date | Environment | Result | Run |
|---|---|---|---|
| 2026-12-27 | `dev` (https://frontend-dev-34b96cab.up.railway.app) | ✅ 8/8 passed | [workflow run](https://github.com/nicolesmeir/sola/actions/runs/52096620209/job/161087639407) |

Details of the 2026-12-27 `dev` run:

```
✓ Public page / loads with security headers — 200, all 7 security headers
✓ Public page /login loads with security headers — 200, all 7 security headers
✓ Public page /signup loads with security headers — 200, all 7 security headers
✓ Public page /accessibility loads with security headers — 200, all 7 security headers
✓ Unknown URL shows SOLA's 404 page — 404 with SOLA's page and headers
✓ Signed-out visitors are sent to log in — 307 → /login
✓ Invalid session cookie is cleared with secure attributes — cleared: __Secure-, Secure, HttpOnly, SameSite=Lax, Path=/
✓ Backend API isn't exposed through the frontend — /api/me, /api/auth/get-session, /health: not served
8/8 checks passed.
```

The 2026-12-27 run predates the stricter checks (same-origin redirects, real cookie expiry, no 5xx pass); the pull request run of this change has the current results.

`production` isn't released yet; run the checks there on release day.
