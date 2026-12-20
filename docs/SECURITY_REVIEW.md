# Security review — required before every pull request

SOLA stores students' clothing and inspiration photos, which are personal data. Every PR gets a security review before it's opened, and the result goes in the PR description.

## 1. Automated checks
| Check | Command | Also runs in CI |
|---|---|---|
| Dependency vulnerabilities (production deps, high or critical) | `npm audit --omit=dev --audit-level=high` | ✅ `security` job |
| Secrets in tracked files (one exact CI test credential allowed, in `ci.yml` only; the exception has its own tests) | `node scripts/check-secrets.mjs` | ✅ `security` job |
| Secrets anywhere in git history | gitleaks | ✅ `security` job |
| Static analysis (injection, XSS, etc.) | CodeQL | ✅ `CodeQL` workflow |

`npm run security` runs the first two locally.

## 2. AI-assisted review
In Claude Code, on the feature branch, run `/security-review`. It reviews the branch's pending changes. Fix or explain every finding, then note the result in the PR.

## 3. Manual checklist (tick what applies to the change)
**Per-user data isolation**: the most important rule
- [ ] Every DB read and write goes through `backend/src/db/repos/*` and is scoped to the signed-in user's id from the session, never to an id sent by the client alone. New tables and repo functions have a cross-account isolation test (`*.db.test.ts`)
- [ ] The backend connects as `sola_app` (never the owner). New tables get explicit grants in `backend/db/grants.sql`. Migrations are new files, never edits
- [ ] Photos are stored under the owner's id and served only through short-lived signed URLs issued to the owner
- [ ] No user's photos or data are used in another user's recommendations

**Auth**
- [ ] New backend routes are behind `requireUser` (and `requireTrustedOrigin` for non-GET); new pages call `requireProfile()`/`requireOnboarded()` (the proxy redirect is only a convenience)
- [ ] The frontend reaches the backend only through `lib/api/backend.ts`. No new browser→backend path, no new cookie forwarded
- [ ] Onboarding steps advance only through step-specific endpoints that check the step's own data
- [ ] Auth errors shown to users are friendly and don't leak internals (`friendlyAuthError`)

**Input and AI output**
- [ ] All input from forms, APIs and uploads is validated with zod (types, lengths, allowed values)
- [ ] Uploads check file type and size
- [ ] AI output is parsed as JSON, validated with zod, and outfit item ids are checked against the user's wardrobe before display
- [ ] User text sent to the AI can't change the system instructions (keep it in the user turn, not the system prompt)

**Secrets and config**
- [ ] No keys in code, logs or client bundles. Server-only secrets are never `NEXT_PUBLIC_*`
- [ ] `.env.example` lists new variables with empty values

**Deployment** (see CLAUDE.md, *Deployment security requirements*)
- [ ] Backend still has no public domain; `BETTER_AUTH_URL` is the exact https frontend origin; the edge overwrites client-IP headers; each environment has its own secret

**Environments**
- [ ] Production, dev and test use separate databases and buckets, and real user data is never copied into dev or test
