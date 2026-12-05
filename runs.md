# runs.md — Session Run Log

Newest at top.

---

### 2026-12-05 — CP23 desktop cut
- **Feature:** CP23
- **Outcome:** completed
- **What advanced:** Packaged Grok calls use a Rust command instead of the Vite proxy. The process enforces the shell allowlist. Native watch falls back to poll. Project writes are atomic. Docs and an unsigned release workflow are in the tree. No tag was pushed.
- **Handoff quality:** clean
- **Notes:** Not an official xAI integration. Demo still starts with no key. Signing, auto-update, and crash telemetry remain out.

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
- **What advanced:** Portable harness core into Agent-GUI
- **Handoff quality:** clean
- **Notes:** —
