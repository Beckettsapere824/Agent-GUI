# progress.md — Session Continuity

---

## Current

- **Active feature:** none in progress. CP23, GROK1, and K1–K4 are done.
- **State:** The desktop shell calls api.x.ai from Rust when a key is present, and does not use the Vite proxy. The process allowlist blocks shell metacharacters before spawn. Native watch falls back to poll. Demo, scripted loop, and handoff still start with no key and no network call. This is not a production agent and not an official xAI integration. Installers are unsigned.
- **Next exact:** Do not start MCP, a multi-provider SDK, or Grok Build hooks. Do not push a version tag until `npm run tauri:build` has succeeded for the owner. Signing, auto-update, and crash telemetry are still open. See docs/RELEASE.md.
- **Blockers:** None.

---

## Recent

### 2026-12-05

- CP23: packaged xAI command, process allowlist, native-watch fallback, atomic writes, release docs. No tag pushed.
- README, GitHub-facing docs, CI typecheck. Grok profile + `grok` transport.
- Kernel slice: semantic tools, approval-gated loop (including Grok tool calls), harness file round-trip for feature_list.json and progress.md.
- K4: inspectable steps, two-agent handoff, session-handoff.md / runs.md restore, stdio stdin write-back. agent-harness was not modified. CP23 left todo.

### 2026-11-21

- Re-read agent-harness (read-only); synced docs + assert_no_stub.
- CP22: `ProjectSnapshot.links` + profile pair links.

### 2026-11-12

- H001 transplant; CP21 linkStore + live edges.
