# progress.md — Session Continuity

---

## Current

- **Active feature:** none. GROK1 (docs + Grok runtime) completed this dialog. CP23 remains `todo`.
- **State:** README matches CP0–CP22. Grok is a session transport on a graph node; missing `XAI_API_KEY` does not call the network.
- **Next exact:** Mark **CP23** `in_progress` in `feature_list.json` only when starting it; document Tauri native FS watch vs web poll; smoke `npm run dev` with and without a Grok key.
- **Blockers:** None.

---

## Recent

### 2026-12-05

- README, GitHub-facing docs, CI typecheck.
- Grok profile + `grok` transport (`POST /v1/responses`), degrades when the key is absent.

### 2026-11-21

- Re-read agent-harness (read-only); synced docs + assert_no_stub.
- CP22: `ProjectSnapshot.links` + profile pair links.

### 2026-11-12

- H001 transplant; CP21 linkStore + live edges.
