# MEMORY.md — Persistent Project Memory

Newest at top of each section.

---

## Status

### Current focus

- Soft product exit **G1–G6** met (shell through link persistence).
- Grok graph runtime plus kernel slices K1–K4: executable tools, approval loop, inspectable steps, two-agent handoff, harness file sync including session-handoff.md. Not a production agent.
- **Next exact product work:** CP23 Tauri packaging notes and native-watch vs web poll. Do not require `XAI_API_KEY`.

### Done

- CP0–CP22 product arc.
- H001 / H003 portable harness + hardening docs (upstream read-only).
- H002 init.sh build gate (confirm G7 on clean clone).

### Next

- CP23 / G8 Tauri path.
- G9 deeper real-agent attach reliability.

---

## Pitfalls / decisions

- Never modify upstream agent-harness unless asked.
- Operating harness (root) ≠ visual harness (`src/harness`).
- Links must live in ProjectSnapshot (CP22) or they evaporate.

---

## Log

### 2026-12-05

- Public README and Grok session transport on a named graph node.
- K1–K3 merged in. Bash stays on the existing allowlist. A missing Grok key does not fetch. Harness sync uses feature_list.json and progress.md.

### 2026-11-21

- Re-sync from agent-harness docs; CP22 links persistence.

### 2026-11-12

- Initial harness transplant; CP21 links UI.
