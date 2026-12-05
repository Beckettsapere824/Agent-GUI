# Agent OS — Production Roadmap

| CP | Status | Scope |
|----|--------|--------|
| CP0–CP21 | done | Shell → links + live edges |
| CP22 | done | Persist link table in project snapshot |
| Grok | done | Named graph agent + optional xAI Responses transport (`docs/GROK.md`) |
| K1–K3 | done | Executable tools, approval loop, harness file sync |
| K4 | done | Inspectable steps, two-agent handoff, session-handoff.md restore, stdio stdin write-back |
| CP23 | done | Tauri hardening: native watch with poll fallback, packaged xAI command, process allowlist, atomic writes |

## CP22

- `ProjectSnapshot.links` saved/loaded with project
- Profile pair export/import carries `links`
- Missing `links` on old saves → seed `sampleLinks`

```bash
git pull && npm run dev
# Bind a node → Ctrl+S → reload → bindings remain
```
