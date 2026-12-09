# DEV-WORKFLOW.md - how 3DAnywhere gets built

Last updated: 2026-12-08

Who does the work, with which tools, and how a change moves from idea to merged code. **Building started 2026-11-28:** the repo is https://github.com/cyborgpencil/3DAnywhere and step 0 has started. The architecture is in `ARCHITECTURE.md`, tests in `TESTING.md`, design in `design\DESIGN.md`, project rules in `AGENTS.md`.

## 1. Who and what does the work

- **the project agent runs about 99% of the work**, mainly through **Antigravity's `agy` CLI on the development machine** (the main workhorse), run from the repo root so the root `AGENTS.md` loads. **Grok Build Cloud Agents (formerly Cursor cloud agents) are used only when the owner asks for one** (see Switching to a cloud agent below). The owner can jump in at any time.
- **Who handles what:**
  - **Build agent:** implements batched features and fixes, updates live docs and mockups, runs tests and the two-phase Ship Loop (§5: landing, preview/production deploy, Stage 2 live verification, rollback only on broken live site), and updates tracker rows.
  - **Docs keeper:** always runs in parallel with the build agent; takes small non-app fixes, user guides, live-site checks, and docs/mockup PRs (never edits app code or lands PRs; the build agent lands Keeper PRs between its own lands).
  - **Project manager:** writes task briefs, coordinates handoffs, and handles owner check-ins.
  - **Cloud agents:** run only when the owner explicitly asks (never by an automatic low-quota switch); their PRs go through the same Ship Loop gates.
- **Tools on the development machine:** `agy`, the Grok Build app and its CLI, git, `gh`, Node and npm. Installed versions and machine-specific CLI notes are in `AGENTS.local.md` (git-ignored). Call the Grok Build CLI as `grok` (the legacy `cursor-agent` still works if not yet updated).
- **Model order** (use the first one that fits; move down only when needed; ids from `agy models`):
  1. **Orchestrator (Neon)** (`--model "Orchestrator (Neon)"`): the default for everything. Gemini 4 Neon plans and reviews, Gemini 4 Hydrogen edits and runs tests. Effort is fixed.
  2. **Gemini 4 Neon on Extra** (`--model gemini-4-neon-xhigh`): hard work (design-heavy code, tricky debugging).
  3. **Gemini 4 Carbon High** (`--model gemini-4-carbon-high`): the **second-model review** of features (§3 step 6) and architecture questions. It is built for deep verification and uses more tokens _(guess: reviewer role)_.
  4. **Antigravity Claude**: Claude Sonnet 5.5 (`claude-sonnet-5-5-high`) when Claude is needed. **Save Claude Opus 5.5 for the heaviest tasks only.**
  5. **Grok Build (Composer 2.5**, still the newest Composer): cloud-agent option only when the owner explicitly asks, through `grok -p` (or legacy `cursor-agent -p`) or the Grok Build app.
  6. **Grok 4.7**: last backup.
- **Leaving Antigravity on 2026-11-30:** Gemini 4 Argon, Gemini 3.8 Flash, Claude 4.6 and GPT-OSS-120b. Never pin them in commands or docs.
- **Quota check (token-free):** `agy -p /usage --output-format json`. Plan pools and limits are in `AGENTS.local.md`; never record account quota or plan details in this repo.
  - Run it **at the start of every session, before any Claude task, and before any long run.**
  - Low quota: stay on the default model, defer Claude tasks, or fall back one step down the order and say so in the report.
- **Headless runs** (how the project agent drives `agy`): `agy -p "<task>" --model "Orchestrator (Neon)" --mode auto --output-format json --print-timeout 60m` from the repo root, on the task's branch. Exit code `3` means the timeout cut the turn short. Machine-specific headless flags are in `AGENTS.local.md`. In Windows PowerShell 5.1 pass the prompt as one `"--print=$prompt"` argument with no double quotes inside the prompt (quoted words otherwise split into extra arguments). Never use `--dangerously-skip-permissions`. the project agent reviews the diff, then pushes and opens the PR with `gh`.
- **Parallel agents:** Antigravity `/swarm` (preview since 2026-11-10) runs a coordinator, named workers and a verifier on one board; it shares the plan quota and burns it fast. Grok Build's `/multitask`, `/worktree` and `/best-of-n` (one worktree per model) do the same in the Grok Build app. **Not used by default**: only for a task that splits cleanly; the project agent decides, watching the shared quota. Bugbot is not used; cloud agents only as below (`ARCHITECTURE.md` §18 Q9).
- **No unattended agent swarm.** The old app merged PRs from an automated queue. Here, every change has a human-readable report. Landing follows §5: the project agent lands its own PRs once every gate passes; outside PRs go through the same gates, with no owner gate.

### Scoped helper agents

- **What helpers may do:** the build agent may delegate mockup PNG rendering (and later docs sync, verification checks, and work-item tracking) to scoped helper agents.
- **Where definitions live:** helper definitions belong in the maintainer's private user configuration, never in the repo (no bot names, local paths, machine names, quota numbers, or plan details in repo docs).
- **Hard limits & accountability:** helpers never push, create PRs, land changes, deploy, edit app code or rewrite-scope files, or start swarm or team modes. The parent build agent remains accountable for the side-by-side frame comparison, the PR, and the landing.

### Switching to a cloud agent (only when the owner asks)

- **When:** only when the owner explicitly asks for a cloud agent for a task (never by an automatic low-quota or token switch). Never unattended.
- **Same prompt:** give the cloud agent the same step-spec prompt that `agy` would get (one plain paragraph: what to read, the task, tests first, the size caps and boundaries, "do not change the .3da format, do not disable lint rules, do not add co-author trailers or any other commit trailer", run `npm run check` and `npm run test:e2e` in `app\`, report results, files changed and guesses).
- **Same branch names** as §4 (`fix/<topic>`, `feat/<design-folder>-<topic>`, …); put the branch name in the prompt.
- **PR only:** the cloud agent pushes its branch and opens a PR. It never pushes to `main`, never merges and never changes repo settings.
- **Same landing:** the project agent reviews the diff against the step spec, runs the privacy scan on every commit **including the author and committer fields and the commit message** on the PR branch, and on the PR title and body, and lands with the method in §5 (no-reply identity, fast-forward, never force). The PR branch is deleted after landing.
- **Repo setup for a cloud machine:** Linux, Node 26 (as in CI), working directory `app\`. Install: `npm ci`, then `npx playwright install --with-deps chromium` (Chromium only). No secrets or `.env` files are needed or allowed. Checks are the same as CI (`TESTING.md` §6): `npm run check` and `npm run test:e2e`. The install steps can be kept in `.cursor\environment.json` (`"install"` command; Grok Build still reads this path) so every cloud run starts ready.
- **Sources:** https://docs.grok.com/build/agents-window/cloud-agent and https://docs.grok.com/build/agents-window/cloud-agent/setup (checked 2026-12-01).

## 2. Rules for every agent (also in `AGENTS.md`)

1. **Decide, don't wait (owner, 2026-12-04).** The project agent approves its own design and behaviour guesses, states them, and records them as RESOLVED (`design\DESIGN.md` §15 or `ARCHITECTURE.md` §18). Ask the owner only when a step is irreversible or consequential, the answer changes the result, or only the owner knows it (question cards: multi-select, type-in field on, no "Something else" option; don't ask what the owner already answered).
2. **Read the open questions first.** Before coding, check the open questions in `ARCHITECTURE.md` §18 and `design\DESIGN.md` §15. If one affects the task, decide it under item 1 and record it; ask only under item 1's conditions.
3. **List guesses.** State a guess plainly before acting on it, and write every guess that stays in the docs as an open question.
4. **Design first.** No feature code without an approved design folder (`design/<name>/`): approved by the owner, or by the project agent under item 1 with its guesses recorded as RESOLVED. An approved design is built (designed means build, owner 2026-12-04). Every PR names its desktop frame(s) or states "guess:"; the PR template has the line. Render only the frames a decision needs.
5. **Stay inside the boundaries** (`ARCHITECTURE.md` §4, §7, §9). Never disable a lint rule to get past it; fix the code instead.
6. **Single source of truth & logging:** One live document per topic. No backup, copy or superseded versions of a doc or frame in the repo; merge unique content and delete replaced docs/frames in the same change, and remove outdated info. History lives in `git log`, the PR descriptions and the 3DA Tracker; there is no changelog file.
7. **Never name specific group chats** in project docs (the owner creates and deletes them often).
8. Say **"inner screen"**, never "portrait".
9. **Public repo — no personal or local information.** The owner's personal information never goes anywhere public: the GitHub repository, commits (use the GitHub no-reply identity for both author and committer), PRs, issues, public docs and guides, mockups, test data, and the live site. Never include personal names, emails, phone numbers, addresses, family details, machine names, IP addresses, local folder paths, machine or account IDs, quota or plan details, or internal bot names anywhere in public files. Generic hardware or viewport specs (for example 2256 × 2504 inner screen, 2560 × 1600 desktop) are fine without naming devices. Keep local specifics in the git-ignored `AGENTS.local.md`. **Run `app/tools/privacy-scan.ts` on every commit and PR before pushing.** Never commit secrets or `.env` files.
11. **Reference first:** before researching, planning, or designing a specialized topic, search `docs/reference/` and reuse what is already documented; add new research under `docs/reference/<topic>/`.
10. **3-step retry ladder:** (1) diagnose and fix an issue yourself; (2) on a 2nd retry, search online for a fix and cite the sources; (3) if a 3rd retry still fails, write a blocker report describing the failure and attempts, stop that item, and move on rather than looping.

## 3. From idea to merged code

Every feature follows these gates. Nothing skips one.

1. **Design** - a design folder with mockups and stated guesses (`AGENTS.md` §3); the project agent approves its own guesses (§2 item 1).
2. **Open questions** - collect and resolve them (§2 item 1; cards only for the owner's calls). Record answers in `DESIGN.md` and the docs.
3. **Plan** - a short plan in the PR description or an ADR: which package and tool folders change, which commands and tests are added, and what is _not_ included. Check it against the Phase 1 scope list.
4. **Tests first** - write the test triple for the tool (`TESTING.md`). They fail first.
5. **Code** - small steps, small files, inside the boundaries. One feature per branch.
6. **Review** - self-review against the design frames and `TESTING.md` "must pass before merge"; a second agent or model reviews features. Before review, compare the build **side by side** with every frame the change cites (desktop `1280 × 720` screenshots; phone inner-screen screenshots too when the change touches phone behaviour), walking the region checklist: **top (hint pill), left rail, right rail, bottom tabs, view cube and fan, dialogs, sliders and pull tabs**, plus the **UI consistency checklist** in `design\DESIGN.md` §4. Use `npm run frame-check -- <frame> [...]` in `app\` (`TESTING.md` §4) to capture the side-by-side image and region report locally for registered frames. Attach the side-by-side screenshots to the PR (`.github\pull_request_template.md`), and update the status column (`built` / `partial` / `not built`) in the **frame registry** (`design\README.md`) for every frame the PR touches. Any guess that departs from an existing frame names the frame; the project agent decides it (§2 item 1), records it as RESOLVED in `design\DESIGN.md` §15 and redraws the frame in the same PR (live documents, `AGENTS.md` §0). Every change also gets a **desktop pass** (`design\DESIGN.md` §4 Desktop UI/UX rules) with `desktop-mouse` tests.
7. **Merge** - by the merge policy below.

## 4. Branches, commits, PRs

- **Branches:** `feat/<design-folder>-<topic>`, `fix/<topic>`, `chore/<topic>`, `docs/<topic>`. One topic per branch.
- **Commits:** short imperative subject, conventional prefix (`feat:`, `fix:`, `chore:`, `docs:`, `test:`). No force-push to `main`.
- **PR description:** follow `.github\pull_request_template.md` — Summary, Docs read (the docs from the `AGENTS.md` table you read), Frames (required; desktop frame file names from the `design/README.md` registry, or "guess:" with the guess listed in `design/DESIGN.md` §15 before code; `none` only for non-UI changes), Screenshots (desktop 1280 × 720, side by side with the frames; phone only when asked), Tests, Guesses / open questions touched, Docs updated.
- **Merge style:** one commit per PR on `main` (squash-equivalent), merged with the method in §5.
- **Checks:** CI runs every gate in `TESTING.md` §6. A red check blocks the merge, with no exceptions.

## 5. Merge policy (2026-11-28)

- **Merge method (decided 2026-11-28):** never use GitHub's merge button or `gh pr merge` (they stamp the account's profile name and email on the commit). Instead: keep each step as one commit authored and committed with the GitHub no-reply identity; after checks are green, fast-forward `main` locally to that commit (squash a multi-commit branch with `git commit-tree` if needed, keeping the no-reply author and committer), run the privacy scan, then `git push origin main` (never force). Then delete the feature branch.
- **Lean Dev Loop & PR Line (2026-12-08):** Full operational reference in [docs/reference/dev-loop-and-ci/README.md](docs/reference/dev-loop-and-ci/README.md).
  - **Parallel chunk/topic branches, one PR line:** independent chunks code concurrently in isolated worktrees off latest `main` (no shared integration branch); PRs to `main` advance strictly one open PR at a time (owner hotfixes first, then features, then tests, tooling, and docs). A PR that cannot merge returns to its branch for fixes while the next ready PR advances.
  - **Lean gate & retry:** PRs run the minimal Phase 1 gate plus changed-file tests (docs-only PRs skip build CI); retry until pass with a fresh approach each round, quarantine single unrelated test flakes (log, do not retry blindly), rebase only on real conflicts, keep feature docs inside the feature PR, deploy for one live smoke (`LAST GOOD`), run the full suite and perf suite once per cycle in the background (never blocking), raise budgets only from measured sizes, and roll back only if the live site itself is broken.
- **Ship Loop: two-phase loop and who may land (updated 2026-12-07):** the **Ship Loop** runs a **two-phase** cycle with **one CI run per PR** (no post-land `main` CI run — live Stage 2 replaces it) and **ship partial over perfect**:
  - **Phase 1 (fast ship) vs Phase 2 (hardening):** Phase 1 ships batched features fast behind a minimal CI gate (**frame check + one boot-and-render smoke test**), with partial features behind flags and only use-blocking bugs fixed. Phase 2 is a later hardening pass that expands and enforces the full regression and perf suites.
  - **Stage 1 (fast push tier → land → preview or production deploy):** run the fast tier on the PR head (`typecheck`, `lint`, `format:check`, unit/golden tests, `build` + `budget`, Phase 1 E2E gate `test:e2e:phase1`, `privacy`, `licenses`; docs-only PRs skip heavy `checks` steps via path gating). Once green, fast-forward `main` locally using the GitHub no-reply identity (`git push origin main`, never force, never GitHub's merge button or `gh pr merge`), delete the merged branch, and deploy for Stage 2.
  - **Stage 2 (preview copy or live-site checks → `LAST GOOD` or fix-forward):** Stage 2 may run against a **Vercel preview copy** of the PR head before or instead of production (replacing the old no-preview-deploy rule), or against production (`https://3danywhere.vercel.app/?3da-test=1`). Verify HTTP 200 + COOP/COEP/CORP headers, `crossOriginIsolated`, offline reload, `/` without `?3da-test=1` leaving `window.__3DA_TEST__` undefined, `npm run frame-check -- --all --url <url>` (the sole Stage 2 frame-check entry; do not run bare `e2e/journeys/frame-check.spec.ts` for Stage 2), and changed screens (docs-only PRs need no production redeploy beyond the headers/docs smoke gate). A deploy that passes the Phase 1 Stage 2 gate becomes **`LAST GOOD`** (looser gate under ship partial). **No standalone deploys:** never ship stuck or pending work as its own deploy — fold it into the next batch PR. **Rollback rule:** roll production back to **`LAST GOOD`** ONLY if the live site itself is broken; degraded-but-running beats a clean rollback, and red CI is never a rollback trigger — fix forward inside the next batch PR. Verify PR `Docs updated:` lists match the actual diff before landing. Update the PR's row in the 3DA Tracker (§9) and summarize SHAs, deploy, and checks for the owner.
    The project agent lands **its own PRs** and parallel **Docs Keeper PRs** without asking once every Stage 1 gate passes on the exact PR head. **Outside PRs** go through the same gates, with no owner gate (owner, 2026-12-05). A failing gate stops the landing.
- **Gates before any landing:** single PR CI run green (`checks`, `privacy`, `licenses`; path-gated for docs-only PRs); bundle under the cap (`ARCHITECTURE.md` §16); privacy scan clean over file content, file names, commit messages (no trailers, no-reply identity) and PR title/body (`app/tools/privacy-scan.ts`); licence check clean (`npm run license-check`); desktop proof and frame check when UI changes. Branch protection stays off so the landing method can fast-forward `main` directly. There is **no second CI run on `main`**; live Stage 2 verifies the deployed app instead.
- **Small fixes** (bug fixes with **no design or behavior change, no new dependency, and no file-format change**) follow the same landing rule. Anything else is a **feature** and its design folder must exist first. If unsure, treat it as a feature.
- **Idle merges:** there is no auto-merge and no merge queue; every landing is one commit pushed by the project agent after all gates pass, for its own PRs and outside PRs alike. Fetch `main` right before each landing; fast-forward only, never force-push `main`, and delete the branch after.

## 6. Build order

The build order and the queue are in `AGENTS.md` §2 (the Phase 1 steps 0 to 7 are built and on `main`). **Live-test priority:** bugs and changes the owner finds while testing the live app go to the front of the queue, after the work in progress and any land in progress. **Topic batches:** all queued work is grouped by topic and built in parallel streams, each in its own worktree and branch with one PR per topic batch (not per chunk), at most 3 streams at once; landing is serial (one CI run per PR, land lock, deploy, live Stage 2); topics that share a hot file stay in one stream; new requests join the single queue and are picked up by the next free stream; nothing running is interrupted. **Rewrite-scope rule:** if an item needs a broader architectural or data-model rewrite, stop that item, write a REWRITE SCOPE note, and wait for the owner's go-ahead. Stop early only for a real blocker (sign-in, paid service, licence, or a failing kernel gate).

**Phase 0 gate** (2026-11-28): on the inner-screen device in Chrome, the chosen kernel loads and runs a ten-feature rebuild with the app still responsive. Limits: cold start of the kernel **3 s or less** (warm start much faster from the cache), a ten-feature rebuild **1 s or less**, worker memory **under about 300 MiB**, STEP round-trip volume equal within tolerance, and **no crash after repeated rebuilds**. If any limit fails, stop and record the numbers and the blocker in the PR before building anything else. The old app measured 2.6 s cold start with the old build and 0.2 to 0.7 s with OCCT 8 builds, on a desktop harness (not the phone).

## 7. Documentation and logging rules

- **Rollback policy (2026-12-07):** roll back production to `LAST GOOD` **only if the live site itself is broken**. A red `main` CI run (or a failed Phase 2/non-blocking check) is never a rollback trigger; degraded-but-running beats a clean rollback. Fix forward inside the next batch PR (never a standalone deploy).
- **The development-machine copy is the master** (the repo root). The backup-mirror procedure is in `AGENTS.local.md`.
- **No changelog file** (owner, 2026-12-05): `git log`, the PR descriptions and the 3DA Tracker are the history. Third-party packages that ship to users are listed in `licenses/NOTICE.md`; salvaged old-app code is recorded with its source path and review result in its PR description.
- **Single source of truth (2026-11-30):** One live document per topic. No backup, copy or superseded versions of a doc or frame in the repo (no `.bak`, `-old`, `-v3` copies). When a new doc or frame replaces an old one, it becomes the only source of truth and the old one is deleted in the same change, after merging any unique content into the live doc. Every design decision is recorded in `design\DESIGN.md` §15 (Decided list, dated) as it lands. Applies to every future doc or design change.
- **Frame registry (`design\README.md`):** `design\README.md` is the frame registry. Every PR that changes UI cites frames from it and updates the status column (`built` / `partial` / `not built`) of the frames it touches.
- **Mockup change sweep (2026-11-30):** when frames change or are retired, the same PR (or the next one, before any UI work) sweeps docs, tests, and code for the retired terms and controls; each remaining hit is fixed or listed as a gap.
- **Old files:** replaced repo docs and frames are deleted in the same change (git history preserves earlier versions). Local scratch files moved to `_superseded\<YYYY-MM-DD>\` inside the project are zipped during cleanups, one zip per day, into the daily zip in the history folder (outside the repo); each zip is verified (file count and MD5 per file) before the loose folder is removed. Older material lives in the history folder's `archive\` (outside the repo). The project agent cleans up local scratch once the work it belongs to has landed.
- **Remove outdated info** in the same change that makes it outdated. `AGENTS.md`, the design docs and the mockups are live documents (`AGENTS.md` §0): every PR that changes behaviour or status updates them and redraws affected frames in the same PR. Instructions become permanent in `AGENTS.md` only on the owner's keywords (`AGENTS.md` §0).
- **Design docs stay design-only** (`design\DESIGN.md`); project and workflow info stays in `AGENTS.md` and `DEV-WORKFLOW.md`; code structure in `ARCHITECTURE.md`.
- **File transfer** onto the development machine is described in `AGENTS.local.md`.

## 8. CI and deploy

- **CI** (2026-11-28; updated 2026-12-07): **GitHub Actions** runs **once per PR** (`on: pull_request`, no post-land `main` CI run — live Stage 2 replaces it), with working directory `app\`. Docs-only PRs skip heavy `checks` steps via path gating (`changes` job). For code/CI changes, the Phase 1 fast push tier runs `typecheck`, `lint`, `format:check`, `npm test`, `npm run build` (`budget`), `npm run test:e2e:phase1` (frame check + one boot-and-render smoke test), `npm audit`, `privacy`, and `licenses`. Full E2E (`npm run test:e2e`) and perf runs belong to Stage 2 / Phase 2 hardening. The repo is public on GitHub (`cyborgpencil/3DAnywhere`); standard runners are free and unlimited for public repos.
- **Privacy job** (2026-12-02; file content added 2026-12-05): every PR runs `app/tools/privacy-scan.ts` over its commit messages (no trailers, no-reply identity), its title and body, the names of the files it changes and every line it adds (emails, IPs, local paths, secret shapes, `.env` and key files, local-only notes). Private patterns (machine names, usernames) come from `.privacy-local.txt` locally and the optional `PRIVACY_LOCAL_PATTERNS` repository secret in CI.
- **Licence job** (2026-12-05): every PR runs `app/tools/license-check.ts` (`npm run license-check`) against `package-lock.json`: permissive OSI allow-list, dev-only MPL-2.0 and CC-BY-4.0, the two named LGPL WASM libraries; unknown or copyleft fails (`ARCHITECTURE.md` §10). Both jobs are required parts of the gate list (§5).
- **Faster loop** (2026-12-02, zero-risk): the Playwright browser download is cached in CI; every feature brief states its effect on the initial-load bundle (`ARCHITECTURE.md` §16).
- **Playwright:** Chromium only; journeys on the three projects (desktop-mouse, inner-screen-touch, inner-screen-pen). Shard the jobs if the suite gets slow _(guess)_.
- **Budgets:** initial-load JS (cap 512,000 B gzipped) and total precached JS (cap 900,000 B, owner-approved 2026-12-03), the Phase 0 gate numbers, and the figures in `ARCHITECTURE.md` §16 fail the build when exceeded. The spike entry is excluded by policy; new feature code ships as lazy chunks (one per feature module), and a PR that breaks a cap stops. Numbers are set from measurements and ratcheted down; a cap is raised only with a reason recorded in the PR.
- **Perf harness** (built 2026-12-02, `ARCHITECTURE.md` §19 step 1): `npm run perf:fixtures` (Vitest: scene rebuild, pick and box-select CPU cost, plus sketch solver timing in `solverTime.perf.test.ts` at about 10, 40, 100 and 250 entities) and `npm run perf:frame` (a one-worker Playwright orbit probe with an imported mesh) at 10k, 100k and 500k triangles, run once per cycle in the background (enforcing CI perf gates is Phase 2 hardening). Numbers go to `app/perf-results/` and are recorded for stability; caps are only set or adjusted from measured output with headroom (a cap is raised only with a reason recorded in the PR). Long perf runs and other background suites do not block PRs. A PR that touches render, picking, kernel, solver or the document data model states the measured effect (`AGENTS.md` §4a).
- **Hosting** (2026-11-28; updated 2026-12-07): **Vercel Hobby now.** Stage 2 may deploy and verify a **Vercel preview copy** of the PR head before or instead of production, or deploy `main` to production and verify live (§5). Roll back to `LAST GOOD` only if the live site itself is broken; degraded-but-running beats a clean rollback. Hobby is for non-commercial use; revisit (for example Cloudflare Pages or Vercel Pro) if the app is ever sold.
- **PWA updates** use the prompt already set in `app\vite.config.ts` (`registerType: 'prompt'`): show "Update available", never auto-reload mid-edit; accepting saves first, then reloads (`design\DESIGN.md` §14).
- **Versioning:** **SemVer, shown in Settings › About** (2026-11-28). Release notes, when wanted, are generated from the merged PRs. Stamping the version in the project file is still an open question (`ARCHITECTURE.md` §18).
- **Third-party licence notices** (LGPL texts, source or version pointers, replace instructions) are a deliverable before any release (`ARCHITECTURE.md` §10).
- **Security basics** from step 0 (2026-11-28): a Content Security Policy, the lockfile committed, and `npm audit` in CI. Versions are already pinned.
- **Diagnostics:** no telemetry and no remote crash reporting (`ARCHITECTURE.md` §17).

## 9. Work tracking (2026-11-30)

- **Where work is tracked:** **the private Notion database "3DA Tracker", the only tracker** (decided 2026-11-30; link in the git-ignored `AGENTS.local.md`). Every PR updates its tracker row (advance or close it) as part of landing (§5). No public GitHub Issues, no GitHub Projects and no other public tracking surface. GitHub tracking can be added later, when the project is open-sourced.
- Tasks, status and follow-ups live in that private tracker; PRs, `git log` and these docs stay the public record of what changed and why.
- Never copy tracker links, workspace names or row contents into this repo.

## 10. Sources (checked 2026-11-28)

- Antigravity models, Orchestrator, thinking levels, models leaving 2026-11-30: https://antigravity.google/docs/models/
- Antigravity plans and quota: https://antigravity.google/docs/plans/
- `/swarm` (preview): https://antigravity.google/docs/swarm/ and https://antigravity.google/blog/gemini-4-carbon-in-google-antigravity/
- `agy` releases (headless `-p` timeout exit code 3): https://github.com/google-antigravity/antigravity-cli/blob/main/CHANGELOG.md
- `agy` modes and updater: https://antigravity.google/docs/cli/modes/ and https://antigravity.google/docs/cli/troubleshooting/
- Rules (AGENTS.md up to the repo root, 24,000-byte limit): https://antigravity.google/docs/rules/
- Composer 2.5 (Grok Build): https://cursor.com/composer
- Grok Build CLI: https://docs.grok.com/build/overview and https://docs.grok.com/build/whats-new
- Grok Build (formerly Cursor) `/multitask` and worktrees: https://cursor.com/changelog/04-24-26 ; `/best-of-n`: https://forum.cursor.com/t/cursor-3-worktrees-best-of-n/156507/
- Rename (Cursor is now Grok Build, 2026-11-30): https://grok.com/news/cursor-is-now-grok-build
