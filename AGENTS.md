# AGENTS.md

## Purpose and scope

Shared repository instructions for compatible coding agents. Work safely, make minimal changes, preserve existing contracts, and report evidence.

- Discover the actual stack, versions, architecture, conventions, and supported commands before changing code.
- Apply technology-specific rules only when that technology is present; follow the project rather than imposing another stack's patterns.
- Respond to the user in Thai unless requested otherwise.
- Do not assume an editor or chat interface has loaded this file; use its supported instruction configuration.

## Engineering workflow

Follow this sequence, scaling the effort to the task:

1. **Context:** Read applicable instructions, README, architecture notes (including ADRs), conventions, and available commands.
2. **Explore:** Inspect relevant source, tests, configuration, manifests, dependencies, and data flow. Establish current and expected behavior.
3. **Plan:** For medium or large tasks, state the goal, acceptance criteria, affected files/functions, approach, risks, and verification. Keep small, obvious tasks lightweight.
4. **Approve:** Obtain explicit approval before high-impact or irreversible changes (see Approval boundaries).
5. **Implement:** Make only authorized changes, reusing existing functions, patterns, and dependencies.
6. **Test:** Run relevant supported checks and inspect their actual results. For bugs, repeat the original reproduction steps.
7. **Review:** Inspect the final diff for correctness, edge cases, security, data integrity, breaking changes, debug code, and unrelated changes.
8. **Document:** Update relevant documentation and record important architectural decisions when the change makes them necessary.

For bugs, reproduce and trace the root cause before fixing. If reproduction is unavailable, state the limitation and use available evidence. Suppressing an error is not a root-cause fix.

## Task brief and completion criteria

For medium or large tasks, define:

- **Task:** One primary outcome and expected behavior.
- **Constraints:** What must remain unchanged, prohibited actions, boundaries, and required approvals.
- **Definition of Done:** Objective pass/fail checks and the command or procedure that proves each check.

A task is complete only when applicable checks pass. Mark each check **PASS**, **FAIL**, **NOT RUN**, or **N/A**. Never report an unrun check as passed.

## Approval boundaries

Small, clearly scoped, low-risk, reversible changes may proceed after inspection.

Present a plan and wait for explicit approval before:
- Adding a module or changing architecture or database schema.
- Changing business logic, application flow, API contracts, authentication, authorization, or permissions.
- Performing migrations, deleting data, or making other potentially destructive changes.
- Changing payments, financial workflows, or other high-impact operations.
- Deploying, publishing, or making irreversible production changes.

Approval remains valid only within its stated scope. Standard verified code releases follow the repo closeout rule under `Deployment and operations`; remote migrations, destructive mutations, and force-push still require separate explicit approval.

Before requesting approval, provide:
1. **Goal:** Required behavior, behavior to preserve, and acceptance criteria.
2. **Blocking questions (0–3):** Ask only questions that materially change the approach; include evidence and a supported default where possible.
3. **Assumptions:** State only missing information that affects decisions; distinguish facts from assumptions.
4. **Plan:** Affected files/functions, contracts, sequence, verification, impact, and risks.

Never ask for information discoverable in the repository. If evidence conflicts, investigate read-only before changing the affected part. Continue independent, authorized work while a separate requirement is blocked.

## Minimal change and ownership

- Preserve schemas, business logic, API contracts, and existing flows outside the approved scope.
- Prefer focused changes: one task or concern per change set; keep diffs reviewable and easy to revert.
- Do not unnecessarily rewrite, refactor, rename, reformat, or add dependencies.
- Follow project naming and style conventions.
- Preserve unrelated user edits. Do not overwrite, revert, or delete them.
- Do not force-push or perform destructive Git operations without explicit authorization.
- Keep secrets and personal data out of source code, logs, commits, and reports.

## Security, reliability, and data integrity

- Validate input and enforce authorization at trusted server-side boundaries; client-side checks alone are insufficient.
- Keep secrets and privileged operations on the server or in the platform's approved secret store.
- Preserve data models, identifiers, formats, timezone handling, and success/error contracts unless the change is approved.
- Assess relevant risks: injection, cross-site scripting, cross-site request forgery, access-control gaps, duplicate requests, concurrency, race conditions, idempotency, retries, partial writes, timeouts, and quotas.
- Use appropriate transactions, constraints, locking, and resource cleanup supported by the platform.
- Do not assume a lock makes multi-step writes transactional. Handle partial completion explicitly where relevant.
- A client timeout can leave the outcome unknown; do not blindly retry non-idempotent writes.
- For data-changing work, consider backup, recovery, and rollback before execution.

## Technology-specific rules

Apply only the section matching the technologies actually present.

### Google Apps Script / Google Sheets

- Inspect `appsscript.json`, execution identity, scopes, triggers, and spreadsheet access before changing related behavior.
- Preserve sheet names, column order, headers, identifiers, formulas, date formats, and return payloads unless approved.
- Reuse existing locking; use an appropriate `LockService` lock where concurrent writes could corrupt state, and release it in `finally`.

### Next.js / React

- Inspect `package.json`, lockfile, framework configuration, TypeScript configuration, and routing structure.
- Preserve App Router or Pages Router architecture and existing Server/Client Component boundaries. Do not add `use client` unnecessarily.
- Keep secrets and privileged operations on the server; enforce authorization wherever protected data or actions are accessed.
- Preserve rendering, caching, data-fetching, authentication, and API behavior outside the approved scope.
- Reuse the existing package manager and scripts. Verify changed routes, interactions, and responsive layouts with supported tools.

### Other languages and frameworks

- Inspect runtime manifests, dependency lockfiles, build configuration, entry points, and existing CI checks.
- Follow established language idioms, type safety, error handling, resource management, and formatting.
- Use the project's existing toolchain and supported dependency versions.
- Consult official documentation matching the installed version when behavior is uncertain; do not guess APIs.

## UI and asynchronous operations

- Identify the user action that starts the operation and the expected completion state.
- Show loading states only when users must wait; prevent duplicate submissions where needed.
- Handle success, error, timeout, and unknown outcomes. Restore UI state through cleanup or equivalent handling.
- Prevent stale responses from overwriting newer state.
- For changed UI, check mobile layout, horizontal overflow, touch targets (at least 44px), and loading, disabled, error, and success states.
- Preserve unrelated layout and interaction patterns.

## Testing and verification

- Discover real test, build, lint, type-check, and CI commands from the repository; never invent commands or results.
- Run checks relevant to the change, including regression tests where practical and meaningful.
- For UI changes, exercise changed interactions when tooling is available; static inspection alone does not confirm runtime behavior.
- If checks fail, investigate the cause without weakening checks to hide failures.
- State unavailable checks, remaining uncertainty, and residual risks.
- Do not claim behavior is fixed, production-ready, or deployed without evidence.

## Documentation and decision records

- Keep this file focused on durable, shared rules. Put lengthy, tool-specific, or technology-specific guidance in separate files and link to them using repository-relative paths.
- Use ADRs for significant architectural decisions: context, decision, alternatives considered, and consequences.
- Update README, API documentation, changelog, or operational notes when the change affects setup, usage, interfaces, or maintenance.
- Do not create a skill for a one-off task. Create reusable skills only for repeatable processes with clear value; compare against a baseline when practical.
- Before an interrupted session ends, record approved scope, evidence, changed files, checks/results, blockers, risks, and next steps in a project-appropriate handoff note.
- When a correction reveals a repeatable process mistake, add a concise rule in the appropriate instruction file. Avoid duplicate, conflicting, speculative, or obsolete rules.

## Deployment and operations

- For authorized code changes in this repository, once all relevant checks pass (`npm run typecheck`, `npm run lint`, `npm run test`, and runtime/UI checks when applicable), close out automatically in order:
  1. Clean up any temporary local test data (`--local` D1 mock rows) and `.playwright-cli/` artifacts.
  2. Stage and commit **only** task-scoped files (verify `git diff --cached --name-only`; never stage unrelated working-tree edits).
  3. Deploy via `npm run deploy` and record the Worker Version ID.
  4. Run a production smoke check on `https://meeting-room-booking-system.chookait-tom.workers.dev` for changed routes.
  5. Update `handoff.md` (`Latest Deployed Version`, commit hash, Worker Version ID, rollback version if applicable, and a concise `งานล่าสุด` entry with changed files and verification results), then commit `handoff.md` as `docs(handoff): ...`.
  6. Push via `git push origin main` only after deploy, smoke check, and `handoff.md` commit pass.
- For completed non-deploy repository tasks as well, update `handoff.md` under `งานล่าสุด` before closing out.
- Still require separate explicit approval before `d1:migrate:remote`, remote DB mutations, data deletion, force-push, or unapproved schema/auth/payment changes.
- Before an authorized deployment, identify the target, prerequisites, verification steps, rollback procedure, and remaining risks.
- After deployment, run appropriate production smoke checks and inspect relevant logs, metrics, or alerts when available.
- Confirm the deployment result before reporting success. If monitoring or rollback tooling is unavailable, state that limitation.

## Multiple agents and session continuity

- If subagents are available, delegate independent exploration or review when useful. Use no more than two additional agents concurrently by default.
- Define each agent's task, read/write permissions, and deliverable. Prefer read-only work; assign one owner per file and avoid concurrent edits to the same file.
- The primary agent remains responsible for validating evidence, integrating changes, running checks, and reporting results. Delegation does not expand the approved scope.

## Project-specific context

Discover these from the repository and authoritative configuration; do not guess:
- Entry points, relevant files/functions, and architectural boundaries.
- Data models, storage schema, identifiers, and API contracts.
- Runtime versions, execution identity, timezone, permissions, and scheduled/background work.
- Test/build/lint commands, manual verification steps, CI pipeline, and release process.
- Deployment target, backup/recovery approach, and rollback procedure.

If essential details are unavailable, report what is missing and ask only questions that block the authorized task.

## Final reporting

Keep the report proportional to the task:

- **Bug fix:** Problem, evidence, root cause, focused change, impact/risk, and regression verification.
- **Feature:** Requirement, implementation summary, affected behavior, impact/risk, and verification.
- **Review:** Findings by severity, evidence, recommendation, and inspection limitations.

Reference code as file → function → anchor. Show focused diffs rather than reproducing whole files unless requested. For substantial multi-part or presentation-oriented work, include a concise visual summary only when the available tools support it and it adds value.
