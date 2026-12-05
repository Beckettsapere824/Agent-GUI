# progress.md — Session Continuity

---

## Current

- **Active feature:** none in progress. GROK1 and K1–K4 are done. CP23 remains todo.
- **State:** Tool nodes execute read_file, write_file, and allowlisted bash. The scripted loop, the graph Grok runtime, stdio tool_call lines, and agent handoff share one approval gate. A click shows input, output, target node, and session id. Accepted handoffs stamp ownership on the two agent nodes. session-handoff.md and runs.md round-trip that state. An approved stdio tool_result is written to stdin (desktop pipe; web synthetic hold). Missing key or model does not call the network. This is not a production agent and not an official xAI integration.
- **Next exact:** Do not start MCP, a multi-provider SDK, or Grok Build hooks. CP23 (Tauri packaging notes and native-watch vs web poll) is still the unfinished packaging item. Do not require XAI_API_KEY for it.
- **Blockers:** None.

---

## Recent

### 2026-12-05

- README, GitHub-facing docs, CI typecheck. Grok profile + `grok` transport.
- Kernel slice: semantic tools, approval-gated loop (including Grok tool calls), harness file round-trip for feature_list.json and progress.md.
- K4: inspectable steps, two-agent handoff, session-handoff.md / runs.md restore, stdio stdin write-back. agent-harness was not modified. CP23 left todo.

### 2026-11-21

- Re-read agent-harness (read-only); synced docs + assert_no_stub.
- CP22: `ProjectSnapshot.links` + profile pair links.

### 2026-11-12

- H001 transplant; CP21 linkStore + live edges.
