# runs.md — Session Run Log

Newest at top.

---

### 2026-12-08 — Record GTK/Broadway desktop-smoke dead end
- **Feature:** R1
- **Outcome:** diagnosis committed; live attach still open
- **What advanced:** Wrote the last sandbox failure (Broadway up, pixbuf PNG abort, preload miss) into `docs/DESKTOP_SMOKE.md`. Added `scripts/desktop-host-preflight.sh`. Corrected `docs/HARNESS_GUI.md` so Playwright is not described as missing.
- **Verification:** `./scripts/desktop-host-preflight.sh` exit 0 on Cursor/WSL (`DISPLAY=:0`). No Tauri window and no Cursor ACP session in this run.
- **Handoff quality:** clean
- **Notes:** `.tools/` stays gitignored. Next is `tauri:dev` or packaged `agent-os` on a host that already shows GTK/WebKit apps.

### 2026-12-08 — AgentPanel product name
- **Feature:** R0 naming
- **Outcome:** completed
- **What advanced:** Renamed the window title, taskbar, ACP client identity, help text, release notes, and documentation to AgentPanel. Repository URL, bundle identifier, storage directory, Rust crate, and executable remain compatible.
- **Verification:** 79 unit tests, production build, Grok protocol check, and Chromium E2E pass. The 1440px screenshot shows AgentPanel in the taskbar.
- **Handoff quality:** clean
- **Notes:** R1 real Cursor desktop acceptance is next.

### 2026-12-07 — CI restoration and acceptance gates
- **Feature:** R1–R4 verification and R5 gate preparation
- **Outcome:** automated gates completed; live desktop acceptance remains
- **What advanced:** Preserved interrupted implementation work, repaired Git metadata, isolated Playwright from Vitest and real harness files, added browser CI evidence, and fixed Runtime, feature-editing, Tauri permission, and Cargo compile failures.
- **Verification:** clean `npm ci`; 79 unit tests; production build; Grok protocol check; `cargo test --locked` (5 tests); Playwright E2E with 1440px/720px screenshots; harness audit 18/18; no-stub gate; `git diff --check`; source harness checksums unchanged.
- **Handoff quality:** clean
- **Notes:** R1 remains the only `in_progress` row. Live Cursor attach/restart, MCP/voice desktop evidence, and the R5 Linux bundle/smoke/tag run remain. No commit or push was created.

### 2026-12-07 — R0 documentation and release planning
- **Feature:** R0
- **Outcome:** completed
- **What advanced:** Recorded published v0.1.0-pre.1 at ccea00f and failed macOS/Windows workflow runs. Added R0–R7 dependencies and acceptance/evidence. Updated AgentPanel naming and version metadata. Added Linux-first release gating, draft prerelease handling, optional minisign/GPG signing, checksums, and CI lockfile/Cargo/harness checks.
- **Verification:** `./audit-harness.sh` passed (18 checks, 0 failures); `./tools/assert_no_stub.sh` passed. JSON and version consistency checks passed.
- **Handoff quality:** clean
- **Notes:** R1 Cursor ACP and R5 release preparation are in progress; R2–R4 and R6–R7 are to do. Parent must reconcile the pre-existing package-lock.json change before release. No commit, npm install, source edit, or lockfile edit.

### 2026-12-05 — CP23 desktop cut
- **Feature:** CP23
- **Outcome:** completed
- **What advanced:** Packaged Grok calls use a Rust command instead of the Vite proxy. The process enforces the shell allowlist. Native watch falls back to poll. Project writes are atomic. Docs and an unsigned release workflow are in the tree. No tag was pushed in that cut.
- **Handoff quality:** clean
- **Notes:** Not an official xAI integration. Demo still starts with no key. Signing, auto-update, and crash telemetry remained out of that cut.

### 2026-12-05 — inspectable steps and agent handoff
- **Feature:** K4
- **Outcome:** completed
- **What advanced:** Click shows input, output, target node, and session id. Two agents pass a task card through the approval gate. session-handoff.md and runs.md restore that state. Approved stdio tool_result is written to stdin (desktop pipe, web synthetic hold).
- **Handoff quality:** clean
- **Notes:** agent-harness was not modified. CP23 left todo. No key committed. Not a production agent.

### 2026-12-05 — kernel slice on the Grok runtime
- **Feature:** K1, K2, K3 (after GROK1)
- **Outcome:** completed
- **What advanced:** Executable read_file / write_file / bash; approval gate shared by the scripted loop, the graph Grok runtime, and stdio tool_call lines; Tasks view round-trips feature_list.json and progress.md
- **Handoff quality:** clean
- **Notes:** Merged with main's Grok profile. Missing key still does not fetch. CP23 left todo. No key committed.

### 2026-12-05 — public docs + Grok runtime
- **Feature:** GROK1
- **Outcome:** completed
- **What advanced:** README matches CP22; Grok is a named graph runtime (`POST /v1/responses`) that no-ops cleanly without `XAI_API_KEY`. CI typechecks without secrets.
- **Handoff quality:** clean
- **Notes:** Landed on main before the kernel merge. Tool execution arrived with K2.

### 2026-11-21 ~20:50 HKT — duration ~35m
- **Feature:** H003 + CP22
- **Outcome:** completed
- **What advanced:** Synced agent-harness hardening docs (read-only); persisted graph↔harness links in project snapshot / profile pair
- **Handoff quality:** clean
- **Notes:** Next exact = CP23 Tauri hardening docs / native watch.

### 2026-11-12 ~16:30 HKT — duration ~25m
- **Feature:** CP21
- **Outcome:** completed
- **What advanced:** linkStore + bidirectional inspectors + live edges
- **Handoff quality:** clean
- **Notes:** —

### 2026-11-12 ~16:20 HKT — duration ~20m
- **Feature:** H001
- **Outcome:** completed
- **What advanced:** Portable harness core into AgentPanel
- **Handoff quality:** clean
- **Notes:** —
