# progress.md — Session Continuity

---

## Current

- **Active feature:** none in progress. K1, K2, and K3 are done. CP23 remains todo.
- **State:** Tool nodes execute read_file, write_file, and allowlisted bash. A scripted loop and an optional Grok Responses client share one approval gate. The Tasks view reads and writes feature_list.json and progress.md. This is not a production agent and not an official xAI integration.
- **Next exact:** Do not start MCP, a multi-provider SDK, or Grok Build hooks. The next kernel gap is writing a stdio tool result back to that process stdin. CP23 (Tauri packaging notes) is still the unfinished packaging item if that is the feature you pick.
- **Blockers:** None.

---

## Recent

### 2026-12-05

- Kernel slice: semantic tools, approval-gated loop, harness file round-trip. Browser marked CP23 in_progress and a reload restored it; CP23 was returned to todo.

### 2026-11-21

- Re-read agent-harness (read-only); synced docs + assert_no_stub.
- CP22: `ProjectSnapshot.links` + profile pair links.

### 2026-11-12

- H001 transplant; CP21 linkStore + live edges.
