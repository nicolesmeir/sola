# SOLA architecture: Railway, Neon and the AI

How SOLA's parts connect, what runs where, and which way the data moves. For the step-by-step deployment runbook, see [DEPLOYMENT.md](DEPLOYMENT.md). For the checks that the live setup is still safe, see [SMOKE_CHECKS.md](SMOKE_CHECKS.md).

**Status (2026-12-30):** the **`dev`** environment is deployed. **`production`** is released on **31 December 2026**. It already exists as configuration, drawn separately below:
- the private, empty bucket `sola-photos-prod`;
- the backend and frontend settings and variables, staged in Railway;
- the Neon `production` branch at migrations 0001–0007 (0008 and 0009 are applied at release).

## Overview (what runs on `dev` today)

```mermaid
flowchart LR
  student(["Student's browser<br/>phone or laptop"])

  subgraph railway["Railway project sola, environment dev (deployed)"]
    direction TB
    fe["frontend<br/>Next.js 16<br/>public HTTPS domain<br/>/photos/… route"]
    be["backend<br/>Hono API + Better Auth<br/>no public domain"]
    bucket[("Railway Bucket<br/>sola-photos<br/>private")]
  end

  subgraph neon["Neon project sola"]
    db[("Postgres 18<br/>branch dev")]
  end

  claude["Anthropic Claude<br/>analysis: Opus 5.5<br/>tagging + stylist: Haiku 5.5"]
  meteo["Open-Meteo<br/>forecast + city search"]

  student -->|"HTTPS pages, Server Actions<br/>and photos at /photos/…<br/>__Secure- session cookie"| fe
  fe -->|"private network only<br/>backend.railway.internal"| be
  be -->|"SQL as restricted role sola_app<br/>incl. ai_spend budget ledger"| db
  be -->|"store, read and delete photos<br/>re-encoded, EXIF and GPS removed"| bucket
  be -->|"every call through the spend guard<br/>daily limits + total budget cap"| claude
  be -->|"typed city name, then<br/>the city's coordinates only"| meteo
```

**The browser only ever talks to the frontend.** It never calls the backend and never contacts the bucket. The frontend's server code calls the backend over Railway's private network, forwarding only the session cookie, the page's Origin and the visitor's IP. The backend has no public address, so nobody on the internet can reach the API or the photo storage directly.

## What runs where

| Part | Where | Notes |
|---|---|---|
| `frontend` | Railway service, public domain (`https://frontend-dev-…up.railway.app` on `dev`) | Next.js pages, Server Actions, design, and the `/photos/…` route. No database access and no secrets. Sleeps when idle. |
| `backend` | Railway service, **private networking only** | Hono API, Better Auth, data access, photo storage, AI calls. Before each deploy it runs the database migrations. Health check at `/health`. On `dev` it stays awake to avoid slow first visits. |
| Photos | Railway Bucket `sola-photos` (`dev`) and `sola-photos-prod` (`production`, empty until release), both private | Keys like `wardrobe/{user_id}/{uuid}.jpg` and `inspiration/{user_id}/{uuid}.jpg`. Shown **only through SOLA's own address**, never through storage links (see [Photo delivery](#photo-delivery)). |
| Database | Neon Postgres 18 (aws-us-east-2) | One branch per environment: `dev` (test data only) and `production` (real pilot students). Never mixed. |
| AI | Anthropic API (server-side only) | **Opus 5.5** for the style analysis, **Haiku 5.5** for clothing tagging and the stylist (`AI_STYLIST_MODEL=claude-opus-5-5` switches the stylist back). Every call goes through the spend guard (see [AI spending](#ai-spending-daily-limits-and-a-total-cap)). CI and tests use a fake AI. |
| Weather | Open-Meteo | Gets the city name she types (city search) and then only that city's coordinates (forecast), never her exact location. |

## Photo delivery

Since #55, photos never come from the storage domain. A campus DNS filter blocked it, and signed links also put the bucket's address in the browser.

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser
  participant FE as frontend /photos/{kind}/{userId}/{file}
  participant BE as backend GET /api/photos/…
  participant DB as Neon (session)
  participant ST as Bucket (private)
  B->>FE: GET /photos/wardrobe/{userId}/{uuid}.jpg (session cookie)
  FE->>FE: accept only a well-formed photo key
  FE->>BE: same key + session cookie (private network)
  BE->>DB: verify the session
  BE->>BE: the key's folder must be her own user id
  BE->>ST: read the photo
  BE-->>FE: image/jpeg, nosniff, private, no-cache, ETag, Vary: Cookie
  FE-->>B: the photo (or 304 Not Modified when unchanged)
  Note over B,BE: Signed out: 401. Someone else's photo or a bad key: 404 (keys can't be probed).
```

- `storage.displayUrl` returns `/photos/<key>`, so pages only ever list SOLA addresses.
- `private, no-cache` with an `ETag`: a browser may keep a copy but must re-check with SOLA before reusing it. After logout or with another account, that address answers 401 or 404, so a cached photo isn't shown.
- The bucket's address and credentials stay in the backend.

## AI spending: daily limits and a total cap

Every Claude call passes two independent safeguards in the backend, both stored in Neon, so they survive restarts and redeploys:

| Safeguard | Table | Limits (defaults) |
|---|---|---|
| **Daily limits**, reserved atomically before the call and refunded when no answer came back (a technical failure or a budget refusal) | `ai_usage_daily` | per student per UTC day: 2 analyses, 40 tags, 8 outfit requests. Overall per day, **code defaults**: 40 analyses (`AI_GLOBAL_DAILY_LIMIT`), 400 tags (`AI_TAG_GLOBAL_DAILY_LIMIT`), 60 outfit requests (`AI_OUTFIT_GLOBAL_DAILY_LIMIT`). **Production sets** 6 analyses, 300 tags and 150 outfit requests. |
| **Total budget cap** (`backend/src/ai/spend-guard.ts`): reserve the call's worst-case cost under a lock, refuse it if the total would pass the cap, then settle it to the real cost from the token usage, or release it if no answer came back | `ai_spend` (no user data) | `AI_TOTAL_BUDGET_USD` per environment, each with its own ledger. Current split of the $3.47 Anthropic balance: **production $2.72**, **dev $0.25**, **$0.50 reserve** kept untouched. |

A third limit sits outside SOLA: Anthropic's own **monthly workspace limits** (`sola_prod` $2, `Sola-dev` $1, reset on the 1st).

```mermaid
flowchart LR
  req["AI request<br/>analysis, tag or outfits"] --> daily{"daily slot free?<br/>ai_usage_daily"}
  daily -->|no| limit["friendly limit message<br/>no call"]
  daily -->|yes| cap{"worst case fits<br/>under SOLA's cap?<br/>ai_spend"}
  cap -->|"no (app-cap)"| budget["calm 'temporarily unavailable'<br/>message, daily slot refunded,<br/>reason only in the logs"]
  cap -->|yes| claudecall["Claude call"]
  claudecall -->|"Anthropic spending limit<br/>(provider-limit)"| budget
  claudecall -->|answer| settled["settle to the real cost"]
  claudecall -->|technical failure| released["release the reservation<br/>refund the daily slot"]
```

When a call is refused for money reasons, by SOLA's cap **or** by Anthropic's limit (#56, #78), students see a calm message, for example *"SOLA's AI stylist is temporarily unavailable. Your wardrobe and style preferences are safely saved. Please try again later."*. It never mentions budgets, amounts or providers. The daily slot is refunded, the reason (`app-cap` or `provider-limit`) appears only in the backend logs, and clothing tagging falls back to manual entry.

Unchanged photos and answers reuse the saved style analysis (input hash) without a call. Without `ANTHROPIC_API_KEY`, the AI features are off and cost nothing.

## Environments: deployed and planned

```mermaid
flowchart LR
  dev_branch["git branch dev"]
  main_branch["git branch main"]
  subgraph deployed["Deployed today"]
    dev_env["Railway env dev<br/>frontend public + backend private<br/>+ bucket sola-photos<br/>+ Neon branch dev"]
  end
  subgraph planned["Released 31 Dec 2026 (configured today)"]
    prod_env["Railway env production<br/>frontend + backend + bucket sola-photos-prod<br/>+ Neon branch production"]
  end
  smoke["GitHub Actions<br/>smoke checks on the live site"]
  dev_branch -->|"Railway auto-deploy"| dev_env
  main_branch -.->|"release PR dev → main<br/>(approved by a teammate)"| prod_env
  dev_env -->|"deploy succeeded"| smoke
  prod_env -.->|"add sola / production at release"| smoke
```

| | `dev` (deployed) | `production` (released 31 December 2026) |
|---|---|---|
| Git branch | `dev`, auto-deploys after every merge | `main`, after the release PR from `dev` |
| frontend | public domain `frontend-dev-34b96cab.up.railway.app` | settings and variables staged. At release: the current build and its own public HTTPS domain |
| backend | deployed, private, stays awake | configured, deploys at release: private, with its own `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL` |
| Photos | bucket `sola-photos` | bucket `sola-photos-prod`: private, created empty on 27 December |
| Database | Neon branch `dev`, test data only | Neon branch `production`, at migrations 0001–0007 (0008 and 0009 applied at release), real pilot students only |
| AI | live, own `ai_spend` ledger, cap $0.25, Anthropic workspace `Sola-dev` ($1/month) | own ledger, cap $2.72, Anthropic workspace `sola_prod` ($2/month), daily limits 6 analyses, 150 outfit requests, 300 tags |
| Smoke checks | run after every successful `dev` deploy | run on release day, then after every deploy |

- Every change reaches `dev` and `main` only through pull requests, which CI checks first (lint, types, unit, build, E2E, security, CodeQL).
- The release PR from `dev` into `main` also needs an **approving review from a teammate** (`main`'s ruleset).
- Railway reports each deploy back to GitHub (the repository's **Deployments**).
- The release steps and the security checks for `production` are in [DEPLOYMENT.md](DEPLOYMENT.md) (Step E).

## Neon: two roles per branch

| Role | Used by | Can |
|---|---|---|
| `neondb_owner` | the backend's pre-deploy migration step only (`DATABASE_URL_MIGRATIONS`) | change the schema |
| `sola_app` | the running backend (`DATABASE_URL`, pooled) | read and write rows only. It can't change the schema or read the metrics tables. |

At startup the backend deletes the owner URL from its environment, and it refuses to start if `DATABASE_URL` isn't the restricted role (`backend/src/db/runtime-guard.ts`). Per-student isolation is enforced in the backend. Every query takes the user id from the verified session, and cross-account tests cover every repository.

When a student asks for a copy of her data or to have it deleted, the team does it by hand in the Neon SQL Editor and the backend shell, following [DATA_REQUESTS.md](DATA_REQUESTS.md), until self-service deletion exists.

## One outfit request, step by step

```mermaid
sequenceDiagram
  autonumber
  actor S as Student
  participant FE as frontend (Railway, public)
  participant BE as backend (Railway, private)
  participant DB as Neon (sola_app)
  participant AI as Claude Haiku 5.5
  participant W as Open-Meteo
  S->>FE: "Classes, then dinner" (session cookie)
  FE->>BE: POST /api/stylist/outfits (cookie, Origin, IP) over private network
  BE->>DB: check session, reserve a daily slot (ai_usage_daily)
  BE->>DB: reserve the worst-case cost under the cap (ai_spend)
  BE->>AI: stylist prompt + tools
  AI->>BE: get_wardrobe / get_style_profile / get_weather
  BE->>DB: her pieces and style only
  BE->>W: forecast for her city's coordinates
  AI-->>BE: outfits (structured JSON)
  BE->>DB: settle the real cost
  BE->>BE: drop any piece she doesn't own
  BE-->>FE: validated outfits with /photos/… addresses
  FE-->>S: outfit collages of her own photos (loaded through /photos/…)
```

If the AI fails for a technical reason, the reservation is released and the daily slot refunded, so a failure never costs the student one of her daily requests.
