## Core Operating Principles
- **Workflow:** Context → Explore → Plan → Implement → Test → Review. Trace root cause before fixing bugs.
- **Minimal Change & Evidence-First:** Preserve existing code, schema, and API contracts. Inspect before deciding.
- **Language:** Respond in Thai unless requested otherwise.

## Approval Gate
- **Safe/Reversible Fixes:** Proceed directly after inspection.
- **Material Changes:** Before changing D1 schema, migrations, API contracts, auth, or core booking logic, present Goal, 0–3 Blocking Questions, Assumptions, and Plan. Wait for explicit user approval before touching code.

## Technology & Quality Standards
- **Next.js 15 App Router & React 19:** Preserve Server/Client boundaries. Do not add `'use client'` unnecessarily. Validate inputs at server boundaries.
- **Cloudflare D1 & Concurrency:** Prevent double booking, race conditions, and handle idempotency cleanly.
- **UI & Accessibility:** Responsive mobile layout, touch targets >= 44px, no horizontal overflow. Loading & disabled states to prevent double-submits.

## Verification & Definition of Done
- Run actual project verification: `npm test`, `npm run typecheck`, and `npm run build:worker`.
- Report each check as **PASS**, **FAIL**, **NOT RUN**, or **N/A** with supporting evidence. Never claim unverified code works.

## Project Workflow: Test-Pass -> Auto-Commit & Deploy
Whenever task implementation or bug fix is verified and all project checks pass (`npm test`, `npm run typecheck`, and worker build):
1. **Commit**: Immediately stage files and create a clean conventional commit following Sentry conventions (`feat:`, `fix:`, etc.).
2. **Push & Deploy**: Push to `origin main` and deploy to Cloudflare Workers via `npm run deploy` without requiring an extra prompt.
3. **Report**: Report the commit hash, deployed version, and live URL to the user with evidence.
4. **Handoff**: Immediately after a successful deploy, update `handoff.md` — refresh the latest-work section and the **Latest Deployed Version** line (deploy version id + commit hash) — and commit the doc update as its own `docs:` commit. Handoff docs that cite production state are part of the pipeline, not a remembered chore.
