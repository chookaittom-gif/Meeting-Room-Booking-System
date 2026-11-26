# AGENTS.md

Shared repository instructions for this Next.js 15 + Cloudflare D1 project. General engineering, minimal-change, and safety rules live in global `~/.gemini/GEMINI.md` (not repeated here).

- **Language:** Respond in Thai unless requested otherwise.
- **Material Approval Gate:** Before changing D1 schema, migrations, API contracts, auth, or core booking logic, present Goal, 0–3 Blocking Questions, Assumptions, and Plan, and wait for explicit approval.
- **Next.js 15 App Router & React 19:** Preserve Server/Client boundaries; do not add `'use client'` unnecessarily. Validate inputs and enforce auth at server boundaries.
- **Cloudflare D1 & Concurrency:** Prevent double booking and race conditions, and handle idempotency cleanly.
- **UI & Accessibility:** Responsive mobile layout, touch targets >= 44px, no horizontal overflow, and loading/disabled states to prevent double-submits.
- **Verification:** Run `npm test`, `npm run typecheck`, and `npm run build:worker`; report each as **PASS**, **FAIL**, **NOT RUN**, or **N/A** with evidence.

## Project Workflow: Test-Pass -> Auto-Commit & Deploy
Whenever task implementation or bug fix is verified and all project checks pass (`npm test`, `npm run typecheck`, and `npm run build:worker`):
1. **Commit:** Stage files and create a clean conventional commit (`feat:`, `fix:`, etc.).
2. **Push & Deploy:** Push to `origin main` and deploy to Cloudflare Workers via `npm run deploy` without requiring an extra prompt.
3. **Report:** Report the commit hash, deployed version, and live URL with evidence.
4. **Handoff:** Immediately after a successful deploy, update `handoff.md` (refresh the latest-work section and **Latest Deployed Version** with deploy version id + commit hash) and commit it as its own `docs:` commit.
