# DEV-WORKFLOW.md - how 3DAnywhere gets built

Last updated: 2026-11-30

Who does the work, with which tools, and how a change moves from idea to merged code. **Building started 2026-11-28:** the repo is https://github.com/cyborgpencil/3DAnywhere and step 0 has started. The architecture is in `ARCHITECTURE.md`, tests in `TESTING.md`, design in `design\DESIGN.md`, project rules in `AGENTS.md`.

## 1. Who and what does the work

- **the project agent runs about 99% of the work**, mainly through **Antigravity's `agy` CLI on the development machine** (the main workhorse), run from the repo root so the root `AGENTS.md` loads. **Grok Build Cloud Agents (formerly Cursor cloud agents) are a backup coder only, used when the owner asks for one** (2026-11-30; see Switching to a cloud agent below). the owner can jump in at any time.
- **Tools on the development machine:** `agy`, the Grok Build app and its CLI, git, `gh`, Node and npm. Installed versions and machine-specific CLI notes are in `AGENTS.local.md` (git-ignored). Call the Grok Build CLI as `grok` (the legacy `cursor-agent` still works if not yet updated).
- **Model order** (use the first one that fits; move down only when needed; ids from `agy models`):
  1. **Orchestrator (Neon)** (`--model "Orchestrator (Neon)"`): the default for everything. Gemini 4 Neon plans and reviews, Gemini 4 Hydrogen edits and runs tests. Effort is fixed.
  2. **Gemini 4 Neon on Extra** (`--model gemini-4-neon-xhigh`): hard work (design-heavy code, tricky debugging).
  3. **Gemini 4 Carbon High** (`--model gemini-4-carbon-high`): the **second-model review** of features (§3 step 6) and architecture questions. It is built for deep verification and uses more tokens _(guess: reviewer role)_.
  4. **Antigravity Claude**: Claude Sonnet 5.5 (`claude-sonnet-5-5-high`) when Claude is needed. **Save Claude Opus 5.5 for the heaviest tasks only.**
  5. **Grok Build (Composer 2.5**, still the newest Composer): backup when Antigravity is unavailable or out of quota, through `grok -p` (or legacy `cursor-agent -p`) or the Grok Build app.
  6. **Grok 4.7**: last backup.
- **Leaving Antigravity on 2026-11-30:** Gemini 4 Argon, Gemini 3.8 Flash, Claude 4.6 and GPT-OSS-120b. Never pin them in commands or docs.
- **Quota check (token-free):** `agy -p /usage --output-format json`. Plan pools and limits are in `AGENTS.local.md`; never record account quota or plan details in this repo.
  - Run it **at the start of every session, before any Claude task, and before any long run.**
  - Low quota: stay on the default model, defer Claude tasks, or fall back one step down the order and say so in the report.
- **Headless runs** (how the project agent drives `agy`): `agy -p "<task>" --model "Orchestrator (Neon)" --mode auto --output-format json --print-timeout 60m` from the repo root, on the task's branch. Exit code `3` means the timeout cut the turn short. Machine-specific headless flags are in `AGENTS.local.md`. In Windows PowerShell 5.1 pass the prompt as one `"--print=$prompt"` argument with no double quotes inside the prompt (quoted words otherwise split into extra arguments). Never use `--dangerously-skip-permissions`. the project agent reviews the diff, then pushes and opens the PR with `gh`.
- **Parallel agents:** Antigravity `/swarm` (preview since 2026-11-10) runs a coordinator, named workers and a verifier on one board; it shares the plan quota and burns it fast. Grok Build's `/multitask`, `/worktree` and `/best-of-n` (one worktree per model) do the same in the Grok Build app. **Not used by default**: only for a task that splits cleanly, with the owner's OK. Bugbot is not used; cloud agents only as below (`ARCHITECTURE.md` §18 Q9).
- **No unattended agent swarm.** The old app merged PRs from an automated queue. Here, every change has a human-readable report. Remaining Phase 1 steps 2–6 are merged by the project agent after green checks; only step 7 is left open for the owner's review (§5, §6).

### Switching to a cloud agent (backup only, 2026-11-30)

- **When:** only when the owner asks for it by name for a task (for example the development machine is off, or `agy` is blocked). Never by default and never unattended.
- **Same prompt:** give the cloud agent the same step-spec prompt that `agy` would get (one plain paragraph: what to read, the task, tests first, the size caps and boundaries, "do not change the .3da format, do not disable lint rules", run `npm run check` and `npm run test:e2e` in `app\`, report results, files changed and guesses).
- **Same branch names** as §4 (`fix/<topic>`, `feat/<design-folder>-<topic>`, …); put the branch name in the prompt.
- **PR only:** the cloud agent pushes its branch and opens a PR. It never pushes to `main`, never merges and never changes repo settings.
- **Same landing:** the project agent reviews the diff against the step spec, runs the privacy scan on every commit **including the commit author and committer fields** on the PR branch, and lands with the method in §5 (no-reply identity, fast-forward, never force). The PR branch is deleted after landing.
- **Repo setup for a cloud machine:** Linux, Node 26 (as in CI), working directory `app\`. Install: `npm ci`, then `npx playwright install --with-deps chromium` (Chromium only). No secrets or `.env` files are needed or allowed. Checks are the same as CI (`TESTING.md` §6): `npm run check` and `npm run test:e2e`. The install steps can be kept in `.cursor\environment.json` (`"install"` command; Grok Build still reads this path) so every cloud run starts ready.
- **Sources:** https://docs.grok.com/build/agents-window/cloud-agent and https://docs.grok.com/build/agents-window/cloud-agent/setup (checked 2026-12-01).

## 2. Rules for every agent (also in `AGENTS.md`)

1. **Ask clarifying questions before any new doc or feature work.** Question cards: multi-select, type-in field on, no "Something else" option. Don't ask what the owner already answered.
2. **Read the open questions first.** Before coding, check the open questions in `ARCHITECTURE.md` §18 and `design\DESIGN.md` §15. If one affects the task, ask before building.
3. **List guesses.** State a guess plainly before acting on it, and write every guess that stays in the docs as an open question.
4. **Design first.** No feature code without a design folder (`design\<name>\`) approved by the owner.
5. **Stay inside the boundaries** (`ARCHITECTURE.md` §4, §7, §9). Never disable a lint rule to get past it; ask instead.
6. **Log every change in `CHANGELOG.md`; never delete** (move replaced files to `_superseded\<YYYY-MM-DD>\`, which cleanups zip into the history folder (outside the repo)); remove outdated info.
7. **Never name specific group chats** in project docs (the owner creates and deletes them often).
8. Say **"inner screen"**, never "portrait".
9. **Public repo — no personal or local information.** Never commit machine names, IP addresses, local folder paths, machine IDs, usernames, emails, account or quota/plan details, bot names or ids, family names, or anything about a private device or home setup. Generic tech specs (for example 2256 × 2504 inner screen, 2560 × 1600 desktop) are fine without naming devices. Keep local specifics in the git-ignored `AGENTS.local.md` and read it if it is present. **Scan every commit and PR for this information before pushing.** Never commit secrets or `.env` files.

## 3. From idea to merged code

Every feature follows these gates. Nothing skips one.

1. **Design** - a design folder with mockups, walked through with the owner (the existing process in `AGENTS.md`).
2. **Open questions** - collect and answer them (cards). Record answers in `DESIGN.md` and the docs.
3. **Plan** - a short plan in the PR description or an ADR: which package and tool folders change, which commands and tests are added, and what is _not_ included. Check it against the Phase 1 scope list.
4. **Tests first** - write the test triple for the tool (`TESTING.md`). They fail first.
5. **Code** - small steps, small files, inside the boundaries. One feature per branch.
6. **Review** - self-review against the design frames and `TESTING.md` "must pass before merge"; a second agent or model reviews features. Screenshots of the result at the inner screen size **and on the desktop** are attached to the PR for the owner. Every change also gets a **desktop pass** (`design\DESIGN.md` §4 Desktop UI/UX rules) with `desktop-mouse` tests.
7. **Merge** - by the merge policy below.
8. **Log** - `CHANGELOG.md` entry (what, why, where old files went).

## 4. Branches, commits, PRs

- **Branches:** `feat/<design-folder>-<topic>`, `fix/<topic>`, `chore/<topic>`, `docs/<topic>`. One topic per branch.
- **Commits:** short imperative subject, conventional prefix (`feat:`, `fix:`, `chore:`, `docs:`, `test:`). No force-push to `main`.
- **PR description:** what and why, the design frame(s) it follows, tests added, screenshots (inner screen and desktop), guesses made, open questions touched.
- **Merge style:** one commit per PR on `main` (squash-equivalent), merged with the method in §5.
- **Checks:** CI runs every gate in `TESTING.md` §6. A red check blocks the merge, with no exceptions.

## 5. Merge policy (2026-11-28)

- **Merge method (decided 2026-11-28):** never use GitHub's merge button or `gh pr merge` (they stamp the account's profile name and email on the commit). Instead: keep each step as one commit authored and committed with the GitHub no-reply identity; after checks are green, fast-forward `main` locally to that commit (squash a multi-commit branch with `git commit-tree` if needed, keeping the no-reply author and committer), run the privacy scan, then `git push origin main` (never force). Then delete the feature branch.
- The step-1 sketch UI is merged. The owner later directed remaining Phase 1 steps to continue without mid-roadmap review PRs: **steps 2–6** are squash-merged by the project agent after green checks; only **step 7 (hardening and acceptance)** is left open for the owner's review, with a preview link, inner-screen test steps, and every guess listed. Stop early only for a real blocker.
- After Phase 1, **small fixes** may be merged by the project agent after all tests pass. A small fix is a bug fix with **no design or behavior change, no new dependency, and no file-format change**. Anything else is a **feature** and needs the owner's approval before merge. If unsure, treat it as a feature and ask.

## 6. Build order, Phase 1 (each step ends with something that can be tried)

The step-1 sketch UI (rails, popups and number pad on screen) is merged. The owner later directed remaining Phase 1 steps to continue without mid-roadmap review PRs: steps 2–6 are built, squash-merged, and deployed in order; only **step 7 (hardening and acceptance)** is left open for the owner's review, with a preview link, inner-screen test steps, and every guess listed. Stop early only for a real blocker (sign-in, paid service, licence, or a failing kernel gate).

| Step                             | Content                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Exit check                                                                                                                             |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| **0 Foundations + spike (gate)** | Repo at the project folder (the repo root) (created 2026-11-28; code and configs in `app\`), install, prove lint boundaries with fixtures, CI workflow (section 8), PWA shell and update prompt (no mid-edit reload), document model, commands and undo, tool interface, input layer with the parity harness, `FakeKernel` and `FakeSolver`, `new-tool` generator, storage persist hook and a minimal recover-on-launch prompt. **Phase 0 spike on the real inner-screen device in Chrome:** OCCT 8 worker, planegcs, a STEP round-trip, a pen/finger/mouse event trace, first memory and load numbers. | **Gate** - see below. A dummy tool passes parity on all three drivers.                                                                 |
| **1 Sketch basics**              | Planes, nodes, lines, rect, circle, arc; snapping; rails, popups and number pad; closed-profile detection; close-gap; **autosave of the working document** (snapshots, so work is not lost).                                                                                                                                                                                                                                                                                                                                                                                                            | Draw a closed profile with finger, mouse and stylus with identical results.                                                             |
| **2 Dimensions and constraints** | Solver adapter, dimension tool, typed X/Y locks, circles by diameter, the 11 constraint types, auto-constraints, over-constraint flow, delete constraints.                                                                                                                                                                                                                                                                                                                                                                                                                                              | Fully constrain a bracket sketch and edit a dimension.                                                                                 |
| **3 3D view**                    | Camera, view cube, mode menu, rotating out of a sketch keeps it open and editable, add plane or use a selected face.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Switch Sketch ↔ 3D view without losing state.                                                                                          |
| **4 Model: Extrude**             | Real kernel, Extrude (add and cut), rebuild engine, keep-last-good, preview lane, **Model selection** (face, edge, body, box select), **full timeline** (rollback, reorder, edit, suppress).                                                                                                                                                                                                                                                                                                                                                                                                            | Extrude, edit the sketch, the model updates; roll back and suppress a feature.                                                         |
| **5 Outliner and hierarchy**     | Assembly › Component (nested) › Body/Sketch, folders, show/hide, isolate, lock, rename, delete, duplicate, reorder, search; dockable panel.                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Organize a multi-part project.                                                                                                         |
| **6 Import / export, save**      | STL, 3MF, STEP import and export with safety caps; project new/open/export/share; 10 snapshots; recovery prompt; import units; offline.                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | A print-ready part opens in a slicer; the STEP opens in another CAD app; a project file round-trips between the phone and the desktop. |
| **7 Hardening and acceptance**   | Design and print one of the owner's own parts; performance and memory pass; docs.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Phase 1 accepted by the owner.                                                                                                         |
| **Held until Extrude is solid**  | Fillet/chamfer, hole, combine. Not started before the owner says so after step 4.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | -                                                                                                                                      |

The design folders for project files, timeline, selection and errors (names guessed in `design\DESIGN.md` §1) must exist and be approved before the steps that build them: a minimal recover prompt can ship in steps 0–1, selection and the timeline before step 4, and the full file UI and error states before step 6.

**Phase 0 gate** (2026-11-28): on the inner-screen device in Chrome, the chosen kernel loads and runs a ten-feature rebuild with the app still responsive. Limits: cold start of the kernel **3 s or less** (warm start much faster from the cache), a ten-feature rebuild **1 s or less**, worker memory **under about 300 MiB**, STEP round-trip volume equal within tolerance, and **no crash after repeated rebuilds**. If any limit fails, stop and bring the numbers to the owner before building anything else _(guess: this stop rule still applies; see `ARCHITECTURE.md` §18)_. The old app measured 2.6 s cold start with the old build and 0.2 to 0.7 s with OCCT 8 builds, on a desktop harness (not the phone).

## 7. Documentation and logging rules

- **The development-machine copy is the master** (the repo root). The backup-mirror procedure is in `AGENTS.local.md`.
- **CHANGELOG.md:** every change, newest first: what changed, why, where old files went. Third-party packages and licences are logged when added. Salvaged old-app code is logged with its source path and the review result.
- **Old files:** replaced or removed files go to `_superseded\<YYYY-MM-DD>\` inside the project. During a cleanup they are zipped, one zip per day, into the daily zip in the history folder (outside the repo); each zip is verified (file count and MD5 per file) before the loose folder is removed. Older material lives in the history folder's `archive\` (outside the repo). **Only the owner approves permanent deletion** (the nightly cleanup check asks the owner).
- **Remove outdated info** in the same change that makes it outdated. Update `AGENTS.md` whenever instructions change.
- **Design docs stay design-only** (`design\DESIGN.md`); project and bot info stays in `AGENTS.md`; code structure in `ARCHITECTURE.md`.
- **File transfer** onto the development machine is described in `AGENTS.local.md`.

## 8. CI and deploy (planned)

- **CI** (2026-11-28): **GitHub Actions** on every PR and on `main`, with the working directory `app\` (the repo root is the project folder), running every gate in `TESTING.md` §6 and the budget checks in `TESTING.md` §7. A red check blocks the merge, with no exceptions (already in §4). The repo is public on GitHub (`cyborgpencil/3DAnywhere`); standard runners are free and unlimited for public repos.
- **Playwright:** Chromium only; journeys on the three projects (desktop-mouse, inner-screen-touch, inner-screen-pen). Shard the jobs if the suite gets slow _(guess)_.
- **Budgets:** bundle size, the Phase 0 gate numbers, and the figures in `ARCHITECTURE.md` §16 fail the build when exceeded. Numbers are set from the spike and only ratcheted down, never relaxed without the owner.
- **Hosting** (2026-11-28): **Vercel Hobby now.** A preview URL for the step 7 review PR; production deploy from `main` after checks pass (steps 2–6 are merged by the project agent; only step 7 waits for the owner's review, §5). Hobby is for non-commercial use; revisit (for example Cloudflare Pages or Vercel Pro) if the app is ever sold. Rollback is a redeploy of the previous production build _(guess)_.
- **PWA updates** use the prompt already set in `app\vite.config.ts` (`registerType: 'prompt'`): show "Update available", never auto-reload mid-edit; accepting saves first, then reloads (`design\DESIGN.md` §14).
- **Versioning:** **SemVer, shown in Settings › About** (2026-11-28), with release notes taken from `CHANGELOG.md`. Stamping the version in the project file is still an open question (`ARCHITECTURE.md` §18). **Only the owner gets builds for now** (2026-11-28).
- **Third-party licence notices** (LGPL texts, source or version pointers, replace instructions) are a deliverable before any release (`ARCHITECTURE.md` §10).
- **Security basics** from step 0 (2026-11-28): a Content Security Policy, the lockfile committed, and `npm audit` in CI. Versions are already pinned.
- **Diagnostics:** no telemetry and no remote crash reporting (`ARCHITECTURE.md` §17).

## 9. Work tracking (2026-11-30)

- **Where work is tracked:** **a private Notion tracker only, for now** (decided 2026-11-30). No public GitHub Issues, no GitHub Projects and no other public tracking surface. GitHub tracking can be added later, when the project is open-sourced.
- Tasks, status and follow-ups live in that private tracker; PRs, `CHANGELOG.md` and these docs stay the public record of what changed and why.
- Never copy tracker links, workspace names or other private tracker details into this repo.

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
