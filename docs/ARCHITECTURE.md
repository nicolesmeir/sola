# SOLA architecture: Railway, Neon and the AI

How SOLA's parts connect, what runs where, and which way the data moves. For the step-by-step deployment runbook, see [DEPLOYMENT.md](DEPLOYMENT.md). For the checks that the live setup is still safe, see [SMOKE_CHECKS.md](SMOKE_CHECKS.md).

## Overview

```mermaid
flowchart LR
  student(["Student's browser<br/>phone or laptop"])

  subgraph railway["Railway project sola, one per environment: dev and production"]
    direction TB
    fe["frontend<br/>Next.js 16<br/>public HTTPS domain"]
    be["backend<br/>Hono API + Better Auth<br/>no public domain"]
    bucket[("Railway Bucket<br/>sola-photos<br/>private")]
  end

  subgraph neon["Neon project: sola"]
    db[("Postgres 18<br/>branch dev / production")]
  end

  claude["Anthropic Claude<br/>Opus 5.5 · Haiku 5.5"]
  meteo["Open-Meteo<br/>forecast + city search"]

  student -->|"HTTPS pages + Server Actions<br/>__Secure- session cookie"| fe
  fe -->|"private network only<br/>backend.railway.internal"| be
  be -->|"SQL as restricted role sola_app"| db
  be -->|"upload and re-encode photos<br/>EXIF and GPS removed"| bucket
  student -.->|"10-minute presigned links<br/>to her own photos only"| bucket
  be -->|"style analysis, tagging,<br/>outfits, with daily limits"| claude
  be -->|"city coordinates only"| meteo
```

**The browser never talks to the backend.** It only talks to the frontend. The frontend's server code calls the backend over Railway's private network, forwarding only the session cookie, the page's Origin and the visitor's IP. The backend has no public address, so nobody on the internet can reach the API directly.

## What runs where

| Part | Where | Notes |
|---|---|---|
| `frontend` | Railway service, public domain (`https://frontend-dev-…up.railway.app` on `dev`) | Next.js pages, Server Actions, design. No database access and no secrets. Sleeps when idle. |
| `backend` | Railway service, **private networking only** | Hono API, Better Auth, data access, storage, AI calls. Before each deploy it runs the database migrations. Health check at `/health`. On `dev` it stays awake to avoid slow first visits. |
| Photos | Railway Bucket `sola-photos`, private | Keys like `inspiration/{user_id}/{uuid}.jpg`. Shown only through 10-minute presigned links that the backend makes for the photo's owner. |
| Database | Neon Postgres 18 (aws-us-east-2) | One branch per environment: `dev` (test data only) and `production` (real pilot students). Never mixed. |
| AI | Anthropic API (server-side only) | Opus 5.5 for style analysis and the stylist, Haiku 5.5 for clothing tagging. Daily limits per student and overall. CI and tests use a fake AI. |
| Weather | Open-Meteo | Gets only the city's coordinates, never the student's exact location. |

## Environments and deploys

```mermaid
flowchart LR
  dev_branch["git branch dev"]
  main_branch["git branch main"]
  dev_env["Railway env dev<br/>+ Neon branch dev"]
  prod_env["Railway env production<br/>+ Neon branch production"]
  smoke["GitHub Actions<br/>smoke checks on the live site"]
  dev_branch -->|"Railway auto-deploy"| dev_env
  main_branch -->|"Railway auto-deploy at release"| prod_env
  dev_env -->|"deploy succeeded"| smoke
```

- Every change reaches `dev` and `main` only through pull requests, which CI checks first (lint, types, unit, build, E2E, security, CodeQL).
- Railway deploys `dev` automatically after each merge into `dev`, and reports the deploy back to GitHub (the repository's **Deployments**).
- `production` isn't released yet. It will deploy from `main` with its own variables, secrets and Neon branch.

## Neon: two roles per branch

| Role | Used by | Can |
|---|---|---|
| `neondb_owner` | the backend's pre-deploy migration step only (`DATABASE_URL_MIGRATIONS`) | change the schema |
| `sola_app` | the running backend (`DATABASE_URL`, pooled) | read and write rows only. It can't change the schema or read the metrics tables. |

At startup the backend deletes the owner URL from its environment, and it refuses to start if `DATABASE_URL` isn't the restricted role (`backend/src/db/runtime-guard.ts`). Per-student isolation is enforced in the backend. Every query takes the user id from the verified session, and cross-account tests cover every repository.

## One outfit request, step by step

```mermaid
sequenceDiagram
  autonumber
  actor S as Student
  participant FE as frontend (Railway, public)
  participant BE as backend (Railway, private)
  participant DB as Neon (sola_app)
  participant AI as Claude
  participant W as Open-Meteo
  S->>FE: "Classes, then dinner" (session cookie)
  FE->>BE: POST /api/stylist/outfits (cookie, Origin, IP) over private network
  BE->>DB: check session, reserve one AI call (daily limits)
  BE->>AI: stylist prompt + tools
  AI->>BE: get_wardrobe / get_style_profile / get_weather
  BE->>DB: her pieces and style only
  BE->>W: forecast for her city's coordinates
  AI-->>BE: outfits (structured JSON)
  BE->>BE: drop any piece she doesn't own
  BE-->>FE: validated outfits + 10-minute photo links
  FE-->>S: outfit collages from her own photos
```

If the AI fails for a technical reason, the reserved call is refunded, so a failure never costs the student one of her daily requests.
