# AGENT.md — Operating Contract for Any Agent

This file is the **entry point**. Any coding agent working in **AgentPanel** must read it first.

**Read order:** `AGENT.md` → `MEMORY.md` → `docs/HARNESS_LESSONS.md` (skim) → `feature_list.json` → `progress.md` → `session-handoff.md` / `runs.md` → run `./init.sh`.

Portable harness pattern from [agent-harness](https://github.com/Beckettsapere824/agent-harness) (**read-only** upstream — do not modify that repo unless the human explicitly asks).

---

## Mission

Build **AgentPanel**: a production desktop control panel (Tauri 2 + React) for attaching general local agents, seeing and approving their actions, and resuming work from graph and harness files.

---

## Startup Workflow (mandatory)

1. Confirm repo context (`AgentPanel`) and current branch/tag.
2. Read this file completely.
3. Read `MEMORY.md`.
4. Skim `docs/HARNESS_LESSONS.md`, `docs/EXIT_CRITERIA.md`, and `docs/RELEASE.md`.
5. Run `./init.sh`. Fix failures before new scope.
6. Optionally `./audit-harness.sh` and `./tools/assert_no_stub.sh`.
7. Read `feature_list.json`. Select the active implementation feature; R5 is the parallel release-preparation row.
8. Read `progress.md` (**Next exact**), `session-handoff.md`, and recent `runs.md`.
9. Load `ROADMAP.md` / `src/` only as needed for that feature.

---

## Working Rules (invariants)

- **One implementation feature at a time** with evidence before `done`. R5 release preparation may run alongside R1–R4.
- **Repo is system of record** — chat is ephemeral.
- **Log every run** in `runs.md`.
- **Evidence before claims** — a dependency, workflow configuration, or passing unit test is not a completed browser/desktop feature.
- **Linux-first releases** — Linux is required; macOS and Windows are experimental continue-on-error jobs.
- **Draft safety** — tags create draft releases; publication is a separate maintainer action.
- **Unsigned by default** — optional signing follows `docs/SIGNING.md`; never expose private keys.
- **Compatibility** — retain `com.agentos.desktop`, `~/.agent-os`, Rust crate names, and the `agent-os` executable until R7 provides a tested migration.
- **Never touch upstream agent-harness** unless explicitly requested.

---

## Definition of Done

- [ ] Behavior implemented
- [ ] Verification ran (`./init.sh` / `npm run build` / relevant browser or desktop smoke)
- [ ] Evidence in `feature_list.json` or `progress.md`
- [ ] Tree restartable from standard startup path
- [ ] Release claims match the verified feature set

---

## End of Session

1. Update `progress.md` with **Next exact**.
2. Update `feature_list.json`.
3. Refresh `session-handoff.md` if incomplete (Timing, Resume checklist, Known failure modes).
4. Prepend `runs.md`.
5. Append new failure classes to `docs/HARNESS_LESSONS.md`.
6. Commit only when safe.

---

## Verification Commands

```bash
./init.sh
./audit-harness.sh
./tools/assert_no_stub.sh
npm run build
cargo test --locked --manifest-path src-tauri/Cargo.toml
```

---

## Pointers

| Path | Role |
|------|------|
| `MEMORY.md` | Status, pitfalls, log |
| `docs/HARNESS_LESSONS.md` | Binding failure ledger |
| `docs/HARNESS_PUSH_GATE.md` | Anti-stub gate |
| `docs/EXIT_CRITERIA.md` | Product and release bars |
| `docs/RELEASE.md` | Published baseline and Linux-first release procedure |
| `docs/SIGNING.md` | Optional minisign/GPG secrets, verification, rotation |
| `feature_list.json` | Features, dependencies, and evidence |
| `progress.md` | Continuity + **Next exact** |
| `ROADMAP.md` | R0–R7 launch train and completed checkpoints |
| `src/` | Application |
| `.grok/README.md` | Operating-harness notes (not the product Grok runtime) |
| `docs/GROK.md` | Grok agent runtime: optional xAI Responses turn |
