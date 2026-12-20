## What this changes
<!-- One or two sentences. Link the issue or plan step if there is one. -->

## How it was tested
<!-- What you ran or clicked, on which screen sizes. Screenshots for UI changes. -->

## Checklist — all required before review ([docs/WORKFLOW.md](../docs/WORKFLOW.md))
- [ ] Branch is a feature branch (`feat/…`, `fix/…`, `chore/…`, `docs/…`) targeting **`dev`** (only release PRs target `main`)
- [ ] `npm run lint` and `npm run typecheck` pass
- [ ] `npm test` passes, and new logic has unit tests
- [ ] `npm run build` passes
- [ ] `npm run test:e2e` passes (the **whole** regression suite, desktop + mobile), and new user-facing behavior has E2E coverage
- [ ] Security review done ([docs/SECURITY_REVIEW.md](../docs/SECURITY_REVIEW.md)): `/security-review` run on the diff, `npm run security` passes, checklist reviewed. Findings and how they were handled:
  <!-- "none", or list them -->
- [ ] UI matches the Quiet Atelier design and works on a phone-sized screen
- [ ] Stays within MVP scope (CLAUDE.md), and docs / `.env.example` are updated if needed
