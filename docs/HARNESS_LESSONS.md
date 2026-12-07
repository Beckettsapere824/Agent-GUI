# HARNESS_LESSONS.md — Binding Failure Ledger

Newest classes at the **top**. **This file is binding for agents.**

Portable lessons adapted from [agent-harness](https://github.com/Beckettsapere824/agent-harness) (read-only upstream). Product-specific notes live under AgentPanel.

---

## Hard rules (extract)

### Continuity

- Chat is ephemeral. Only repo state counts across dialogs.
- `progress.md` must contain an **exact** next step. "Continue" alone is insufficient.
- `session-handoff.md` must include Timing, Resume checklist, and Known failure modes when work is incomplete.

### Verification & evidence

- Never mark a feature `done` without runnable verification evidence in `feature_list.json` or `progress.md`.
- Prefer mechanical checks (`./init.sh`, `npm run build`, `./tools/assert_no_stub.sh`) over self-assessment.
- Duration must be logged in `runs.md` before ending a dialog.

### File push / content integrity

- See `docs/HARNESS_PUSH_GATE.md`. No placeholder or stub content for critical paths.
- After any non-trivial push, verify file size + required markers when tools allow.

### Scope

- Exactly one active feature (`in_progress`) at a time.
- **Do not modify** upstream `Beckettsapere824/agent-harness` unless the human explicitly asks.

### Product dual-surface

- Root operating harness (AGENT.md …) and visual harness (`src/harness`) coexist. Do not delete one when evolving the other.

---

## Lessons captured

### 2026-12-07 — Gates must preserve the corpus they verify

1. **Browser tests wrote real ownership and run records** — The E2E handoff changed `session-handoff.md` and `runs.md`, then the GUI treated that test owner as live plan state. Mitigation: run Playwright in a disposable copy, copy back only evidence, and compare source checksums.
2. **One active feature does not forbid todo additions** — `saveFeature` rejected every new non-`in_progress` row while any feature was active. Mitigation: enforce mutual exclusion only for a second `in_progress` row; cover todo/done additions with a regression test.
3. **Compile the desktop host after protocol work** — The interrupted tree omitted the new commands from `build.rs`, removed a still-used Tokio dependency, and held stale RMCP field types. Mitigation: keep `cargo test --locked` in CI and drive the desktop compile before calling a runtime change complete.

### 2026-12-05 — Inspect, handoff, and the harness files

1. **Step history is not a second schema** — Input, output, target, and session id are sections of `session-handoff.md` (progress-style bullets for the card, action-ledger blocks for the step log) plus a `runs.md` entry. Mitigation: patch only those sections and keep Timing, Resume checklist, and Known failure modes.
2. **Web stdin is not a pipe** — The browser holds a synthetic session after a `tool_call` and accepts one line. The desktop host writes the process stdin. The event note has to say which one happened.

### 2026-12-05 — Public face and Grok

1. **README lagged the roadmap** — Public README still said CP1 while CP22 was done. Mitigation: README status tracks ROADMAP, and Grok claims stay inside what `src/agent/grok/` actually does.
2. **A Grok key must not be required to boot** — Missing `XAI_API_KEY` is an error event, not an exception, and the key is never committed.

### 2026-11-21 — AgentPanel product

1. **Link table not in snapshot** — Graph↔harness binds were runtime-only and vanished on reload. Mitigation: CP22 `ProjectSnapshot.links` + profile pair export.
2. **workspaceStore name collision** — Files panel expected FS API; profile/layout store overwrote it. Mitigation: single store with both FS + chrome fields.

### From agent-harness upstream (2026-11-17)

3. **Missing mechanical push gate** — Mitigation: `docs/HARNESS_PUSH_GATE.md` + `tools/assert_no_stub.sh`.
4. **Shallow handoff** — Mitigation: enforce "Next exact" in progress.md.
5. **Failure classes evaporate** — Mitigation: this binding ledger.
6. **AGENT.md encyclopedia risk** — Keep entry point short; details in docs/.
