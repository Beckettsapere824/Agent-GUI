# progress.md — Session Continuity

---

## Current

- **Active feature:** none in progress. GROK1 and K1–K3 are done. CP23 remains todo.
- **State:** Tool nodes execute read_file, write_file, and allowlisted bash. The scripted loop and the graph Grok runtime share one approval gate. Missing key or model does not call the network. Tasks reads and writes feature_list.json and progress.md. This is not a production agent and not an official xAI integration.
- **Next exact:** Do not start MCP, a multi-provider SDK, or Grok Build hooks. The next kernel gap is writing a stdio tool result back to that process stdin. CP23 (Tauri packaging notes) is still the unfinished packaging item if that is the feature you pick.
- **Blockers:** None.

---

## Recent

### 2026-12-05

- README, GitHub-facing docs, CI typecheck. Grok profile + `grok` transport.
- Kernel slice merged onto that runtime: semantic tools, approval-gated loop (including Grok tool calls), harness file round-trip. CP23 left todo.

### 2026-11-21

- Re-read agent-harness (read-only); synced docs + assert_no_stub.
- CP22: `ProjectSnapshot.links` + profile pair links.

### 2026-11-12

- H001 transplant; CP21 linkStore + live edges.
