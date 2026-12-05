# Agent OS — Roadmap

The shell is for general local agents. The long-term goal is thorough functional visualization: if an operation can be seen and clicked, it should not hide behind a terminal or a chat transcript. Graph and harness files stay one system of record. Grok stays an optional runtime on a graph node.

Phases below are the forward plan. CP0–CP23 and K1–K4 are completed history at the end of this file.

## Phase A — Near

**OSS face and visual completeness of operations that already exist.**

The repository should read as a serious desktop Agent OS, and every verb the app can already perform should have a visible control that writes the same files the agent writes.

In this cut:

- README states the thesis, what runs today, and what is only planned.
- This file leads with phases. Checkpoints stay as history.
- `CODE_OF_CONDUCT.md` is present. Badges in the README match the tree: MIT, CI, Node 22, Tauri 2.

Still open:

- Visual audit. Name every operation that is still a script, a typed field, or a control outside the palette, and give it a visible action that writes the same files.
- What already has a control: Tasks can change status (with evidence) and save `progress.md`. The palette opens windows, applies layouts and profiles, attaches presets, runs the demo and the scripted loop, and saves or exports the project. The shell panel prints the allowlist. Runtime has **Hand off**. Tool calls use the approval dialog.
- What is still missing as a first-class action: add a harness feature row, run `./init.sh`, run `./audit-harness.sh`, and palette entries for Hand off and Approve.
- Focus order. Prompt, approval note, and harness fields should accept OS-level dictation from Typeless, Superwhisper, or Wispr Flow. That is compatibility, not a bundled speech engine.
- Good-first issues labeled for the React graph, docs, and the harness panel.

The sibling repository `agent-harness` still describes an older Agent-GUI checkpoint in `docs/ADOPTERS.md`. Correcting that note is a change to agent-harness. This repository does not edit it.

## Phase B — Mid

**Typeless-default mode, and MCP as graph citizens.**

Voice or a short spoken intent becomes the default way to drive the GUI. The keyboard stays available. MCP tools, once connected, use the same approval dialog, inspect pane, and harness logs as `read_file` and `bash`.

- Settings: default input is Voice or Keyboard. First-run preference and primary button placement. The keyboard is not disabled.
- Hold-to-speak prototype (Web Speech API and/or a later platform speech engine).
- A small spoken vocabulary mapped to GUI verbs: start the scripted loop, approve, reject, hand off, open Runtime, apply the Coding or Grok profile.
- Exact paths, model ids, dense code edits, bash allowlist strings, and tiny graph handles may still need a keyboard.
- MCP client, stdio first. Add and remove servers visually. Tools show up as graph nodes or in a Tools dock. Calls share the existing approval gate and inspect pane, and log into `session-handoff.md` and `runs.md`.
- First recommended servers, from the public reference set: Filesystem, Git, Fetch. Memory and browser automation wait until that approval path is solid.
- Harness GUI beyond today's Tasks view: add a feature row, edit titles and definitions of done with validation, and warn when `feature_list.json` or `progress.md` changes on disk. Native file watch is already present. Tasks can already change status (with evidence) and save `progress.md`.

[Typeless](https://www.typeless.com/) remains a commercial dictation product. This phase emulates the *mode* (speak, then a GUI action). It does not ship Typeless, and it does not claim a partnership.

## Phase C — Long

**Production trust, and ownership that scales past two agents.**

Someone who is not a core developer can install the app. Remaining automations are visible. More than two agents can show who owns work, without a chat history as the record.

- Signed and notarized installers. Today’s CI bundles are unsigned. See [docs/RELEASE.md](./docs/RELEASE.md).
- Auto-update.
- Optional crash telemetry, off unless the user opts in. There is no crash telemetry in the tree today.
- Visualize scheduled loops, multi-agent queues, MCP server health, and a bash allowlist editor with a dry run.
- An ownership graph for N agents, beyond the current Coding Agent ↔ Reviewer handoff, with queues and resume-from-files.
- An optional local speech-to-text path for offline voice mode. That path is separate from Typeless.com.
- Discussions or Discord only when a maintainer can actually host them.

## Explicit non-goals

- A C++ or other language rewrite. The stack stays TypeScript, React, Tauri, and Rust.
- Turning agent-harness into a model-loop runtime. It stays a file contract.
- Any claim of an official xAI partnership, or of this app as an xAI product.
- Star-count badges, a Discord badge, or demo GIFs that the repository does not have.

## Completed history

These checkpoints are in the tree. They are not the forward plan.

| ID | Status | Scope |
| --- | --- | --- |
| CP0–CP21 | done | Shell through links and live edges |
| CP22 | done | Persist the link table in the project snapshot |
| Grok | done | Named graph agent and optional xAI Responses transport ([docs/GROK.md](./docs/GROK.md)) |
| K1–K3 | done | Executable tools, approval loop, harness file sync |
| K4 | done | Inspectable steps, two-agent handoff, `session-handoff.md` restore, stdio stdin write-back |
| CP23 | done | Tauri hardening: native watch with poll fallback, packaged xAI command, process allowlist, atomic writes |

### CP22

- `ProjectSnapshot.links` is saved and loaded with the project.
- Profile-pair export and import carry `links`.
- A save that has no `links` field seeds `sampleLinks`.

```bash
git pull && npm run dev
# Bind a node → Ctrl+S → reload → bindings remain
```
