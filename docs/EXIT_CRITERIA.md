# EXIT_CRITERIA.md — Measurable bars for AgentPanel

Updated: 2026-12-07

Product bars for **AgentPanel** (not the upstream agent-harness eval packs).

## Thesis

The desktop is ready when a developer can open AgentPanel, load a project (graph + harness + links + profile/layout), attach a local agent session, approve consequential actions, and resume work from repository files without chat history.

## Product bars

| ID | Bar | Status |
|----|-----|--------|
| **G1** | Desktop shell: windows, graph, harness panel, runtime, files, shell | Met (CP0–CP15) |
| **G2** | Profiles + layouts + palette + project snapshot (profile/layout) | Met (CP16–CP19) |
| **G3** | Attach presets + transcript profile hints | Met (CP20) |
| **G4** | Editable graph↔harness links + live edge emphasis | Met (CP21) |
| **G5** | Links persist in project snapshot / export / import | Met (CP22) |
| **G6** | Portable operating harness in-repo (AGENT.md … init/audit) | Met (H001) |
| **G7** | `./init.sh` green on clean clone (`npm run build`) | Soft — confirm locally |
| **G8** | Native Tauri desktop path (FS notify, packaged xAI command, process allowlist) | Met for the CP23 baseline. v0.1.0-pre.1 Linux assets are published. |
| **G9** | Real agent attach beyond demo/replay | Partial — stdio, file-tail, approval-gated tools, and Grok are shipped. Cursor ACP is R1 and needs acceptance evidence. |

### Soft product exit

**DECLARED when G1–G6 are green.** G7–G9 remain ongoing production pressure.

## v0.2.0-pre.1 release bars

| ID | Bar | Status |
|----|-----|--------|
| **R0** | Release truth, AgentPanel naming, compatibility decision, workflows, signing docs | Met — 2026-12-07 |
| **R1** | Cursor ACP attach, prompt/update, approval, restart, tests, desktop smoke | In progress |
| **R2** | MCP stdio server lifecycle, tool visibility, approval, inspect, harness log, failure smoke | To do |
| **R3** | Voice default, hold-to-speak, spoken GUI verbs, keyboard and permission fallback | To do |
| **R4** | Three-or-more-agent ownership, queues, reject/stop, reload resume, handoff-chain smoke | To do |
| **R5** | Linux deb/rpm/AppImage build and smoke; draft prerelease; optional signatures; experimental mac/Windows | In progress — metadata/workflows updated, build pending |
| **R6** | Draft inspection, asset/signature verification, clean-install launch, recorded evidence | To do |
| **R7** | Identifier/storage migration with upgrade, clean-install, backup, and rollback evidence | To do |

The release draft stays unpublished until R1–R5 pass. R6 completes after the tag run. R7 is a separate migration release.
