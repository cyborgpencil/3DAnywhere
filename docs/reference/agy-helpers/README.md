# Subagents and helpers

Technical reference for scoped Flash helper subagents used alongside main agent sessions.

## Policy summary (2026-12-08)

- **Build helpers:** mockup renderer, Ship Loop checker, docs sync, Tracker writer, PR auditor.
- **Docs Keeper helpers:** live verifier, Tracker writer, docs sync.
- **Limits:** helpers run on Gemini Flash, never push, land, deploy, edit app code, or touch rewrite-scope work. Custom agent definitions stay outside the public repository in private user config, and a low remaining session-usage floor stops new helper launches cleanly.
- **Keeper isolation:** the Docs Keeper remains an independent sibling session (subagents terminate when their parent exits).
- **Owner-ask-only modes:** swarm, boost, teamwork, and dynamic workflow orchestration remain disabled unless the owner explicitly requests them.

## Pilot findings (mockup renderer, 2026-12-08)

- **Clean execution:** 13 frame PNGs rendered rapidly with zero hangs, catching a real UI inset overlap before app code began.
- **Known limitation:** a Flash tracker-writer helper can fail at startup if MCP tools are not registered for subagent executors; when that occurs, the parent session handles tracker updates inline.

## Implementation notes

- Verify exact tool names in custom agent definitions so subagent startup does not fail or hang.
- Avoid writing leading-slash mode commands inside headless prompts.
- Track helper events cleanly (`START`, `DONE`, `FAIL`, `SKIPPED`) in local handoff logs.

## Sources

- Project workflow and helper policy: [DEV-WORKFLOW.md](../../../DEV-WORKFLOW.md) and [AGENTS.md](../../../AGENTS.md)
- Public customization docs: `antigravity.google/docs`
