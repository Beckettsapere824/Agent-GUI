# Agent-GUI

A local desktop for watching and approving general agents. The harness files in the repo are the system of record.

[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![CI](https://github.com/Beckettsapere824/Agent-GUI/actions/workflows/ci.yml/badge.svg)](https://github.com/Beckettsapere824/Agent-GUI/actions/workflows/ci.yml)
[![Node.js 22](https://img.shields.io/badge/node-22-339933)](https://nodejs.org/)
[![Tauri 2](https://img.shields.io/badge/Tauri-2-FFC131)](https://v2.tauri.app/)

This is a control panel, not an operating system. You attach a local agent, you see the steps, you approve the ones that can change a file or run a command, and the record lands in ordinary Markdown and JSON that Git can track. Any other agent that can read those files can pick up the work. The GUI does not lock the work inside itself.

The graph is a map of agents, tools, files, and ownership. It is not a workflow builder, and it is not a replacement for the terminal or the editor where people already write code. The long-term goal is still thorough functional visualization: if an operation can be seen and clicked, it should not hide in a chat transcript. Text stays for the work it is good at: exact paths, model ids, and code.

The shell is for general local agents. Grok is an optional runtime on a graph node, not the product identity. This repository was not started only to apply to a builder program.

The app starts with no API key and no network call. Checkpoints CP0–CP23 and kernel slices K1–K4 are in the tree. Forward work is [ROADMAP.md](./ROADMAP.md). This is not a production agent and not an official xAI product.

![Coding profile graph](./docs/images/graph.png)

![Inspect shows the read_file input, the file output, and the target node](./docs/images/inspect-step.png)

![Approved handoff: Coding Agent handed to Reviewer, who owns the task](./docs/images/handoff.png)

## What it is

- A local desktop (windows, taskbar, command palette) with Graph, Harness, and Runtime surfaces.
- A shared approval gate and an inspect pane for tool calls, file edits, and two-agent handoffs.
- A file-native record. Inspectable steps, approvals, and handoffs round-trip into `session-handoff.md`, `runs.md`, and Tasks bound to `feature_list.json` and `progress.md`.
- Local by default. Demo, file-tail, stdio, the scripted tool loop, and handoff work with no API key and no network call.
- An optional Grok adapter over the public xAI Responses API, used only when you attach a key and a model id.

## What it is not

- Not an "Agent OS." That label is already used by many unrelated products, and it promises a broader system than this repo ships.
- Not a chat window with a decorative graph, and not a Flowise or Langflow-style workflow canvas.
- Not a hosted bot, and not a client of Grok Bot or a Grok Build cloud workspace.
- Not an official xAI or Grok product. The Grok path is an optional adapter in this repo.
- Not an MCP host. MCP is not wired.
- Not a signed, auto-updating commercial installer. CI builds unsigned bundles. There is no crash telemetry. See [docs/RELEASE.md](./docs/RELEASE.md).
- Not the ETH [AgentGUI](https://agent-gui-project.github.io/) project, which is a separate observe-and-steer interface. The similar name is a coincidence of wording, not a relationship.

## Problems this panel is for

1. A chat transcript is a weak system of record. When the dialog ends, the work survives only if it was written to files.
2. Tool calls, ownership, and handoffs are hard to see when they live in a log.
3. People already run agents in a terminal or an editor. They should not have to abandon that habit to get a visual approval and inspect trail. File-tail and stdio attach are the current path. A tighter sidecar for existing CLIs is planned work, not a claim about today.

Some repeated verbs still have no first-class control. Init, audit, and adding a harness task are the open ones. The scripted loop, attach, and handoff can already be driven from the GUI.

## Where it sits

Daily coding agents live in the terminal, the IDE, and session or diff desktops: [Claude Code](https://claude.com/product/claude-code), [Codex](https://openai.com/codex/), [Cursor](https://cursor.com/), [Aider](https://aider.chat/), [Cline](https://github.com/cline/cline), [goose](https://goose-docs.ai/docs/quickstart). Visual graphs are a real production category for automation and debug: [n8n](https://www.n8n.io/), [Dify](https://dify.ai/), [LangSmith Studio](https://docs.langchain.com/langsmith/studio). This project does not try to replace those, and it does not claim their ideas.

The composition that is specific here:

- **Graph and harness files are one system.** Inspectable steps, approvals, and two-agent handoffs round-trip into `session-handoff.md`, `runs.md`, and Tasks bound to `feature_list.json` and `progress.md`. The sibling [agent-harness](https://github.com/Beckettsapere824/agent-harness) repo is the portable file contract.
- **Determinism is part of the product.** Demo, scripted, stdio, and handoff can be rehearsed with no network call. One approval gate covers tool calls and handoff. A `reads` or `writes` edge limits the file path. The desktop host re-checks the shell allowlist in Rust.
- **Visual completeness is the long-term control goal, not the category claim.** Every operation that can be a node, edge, badge, or pane should become one, including MCP tools once a client exists. The default skill is looking and clicking. The graph remains a map, not a place you should have to drag wires in order to get work done.
- **Local agents come first.** Demo, file-tail, stdio, scripted, and handoff need zero network. Grok is one adapter on a graph node.
- **Typeless-default is a planned input policy**, not a shipped mode and not a unique invention. Voice dictation is already a category. See [Planned](#planned).

## What runs today

| | |
| --- | --- |
| **Executable tools** | `read_file`, `write_file`, and `bash` run. A `reads` or `writes` edge limits the path to that file. Bash goes through the allowlist, checked again in the Tauri process. Other labels refuse and say why. |
| **One approval gate** | The scripted loop, stdio `tool_call` lines, handoff, and Grok tool calls share one dialog. Reject stops the action and does not run the tool. Approve uses the same executor as the inspector and lights the tool, the file, and the uses/reads/writes edges. |
| **Inspect** | Click a session event or a graph node a step touched. The pane shows input, output, target node, and session id. Each field can be copied. |
| **Two-agent handoff** | **Hand off** opens the same approval dialog. Approve stamps ownership (`handed to` / `owns · from`). Reject or Stop does not move ownership. |
| **Harness files** | Harness → Tasks reads and writes `feature_list.json` and `progress.md`. Step history and the handoff card are written into `session-handoff.md`. A handoff also prepends `runs.md`. Under `npm run dev`, a reload that only reads those files restores the card and the steps. The agent-harness repo was not modified. |
| **Desktop host** | Packaged calls to `api.x.ai` go through Rust, not the Vite proxy. File watch uses `notify` and falls back to polling. Project writes are atomic. A panic hook kills stdio child processes. |

On the web, tool file I/O uses an in-memory workspace seeded with `Cargo.toml` and `src/main.rs`. The desktop build uses the process working directory.

**Demo** is still a scripted transcript. It lights nodes. It does not execute tools or call xAI.

### Try inspect, handoff, and the file round-trip

Apply the **Coding** profile first if a saved project is missing the Reviewer node. The sample graph has Coding Agent and Reviewer. No API key.

1. **Inspect.** Runtime → **Scripted loop**. Approve `read_file`. Click that event. The pane shows the call JSON as input, the read output, target node `tool-1`, and the session id. **Copy** works on each field. The same fields are on the graph: click `read_file` or `Cargo.toml`.
2. **Handoff.** Runtime → **Hand off** (or select Coding Agent and use **Hand off** in the inspector). The dialog names both agents and the summary. **Reject** leaves both nodes without an owner line. Run it again and **Approve**. Reviewer shows `owns · from Coding Agent` and the summary. Coding Agent shows `handed to Reviewer`.
3. **File round-trip.** Those writes land in `session-handoff.md` (`## Agent handoff` and `## Step log`) and a new block at the top of `runs.md`. Reload the page. The event list comes back from the step log, and the ownership lines come back from the handoff section. Clear only hides them until the next reload.
4. **Stdio stdin.** Runtime → Attach → **Stdio: tool_call**. Approve. A `stdin` event records the `tool_result` line. On the web host the note says the stdin was synthetic. Reject writes nothing and stops the session.

`npm test` and `npm run build` do not need a key.

## Planned

The forward plan is [ROADMAP.md](./ROADMAP.md). In short:

- **Phase A.** Finish the visual surface of what already runs, and make attach easier for agents people already use from a terminal. Tasks can already change status and save `progress.md`. The palette can already open windows, apply profiles, attach presets, and start the scripted loop. Still to add: a new harness task, run init, run audit, palette entries for Hand off and Approve, and a clearer attach path for file-tail and stdio. Focus order so dictation can reach ordinary fields. The shell panel already shows the allowlist.
- **Phase B.** A typeless-default mode, and MCP tools as graph citizens under the same approval, inspect, and harness path. First servers, when a client exists: Filesystem, Git, and Fetch.
- **Phase C.** Signed and notarized installers, auto-update, optional opt-in crash telemetry, and ownership visualization beyond two agents.

The near-term product path is a harness-aware monitor and approval panel for agents you already run, not a more complete "operating system." Claude Code and Codex already ship first-party desktops. A third-party panel has to add what those do not: the file contract, the shared approval and inspect trail, and attach for general local agents, not only one vendor's runtime.

**Typeless-friendly today, typeless-default later.** [Typeless](https://www.typeless.com/) is a commercial voice-dictation product, not an open library and not a component of this app. Typeless, Superwhisper, and Wispr Flow can already dictate into any focused field, including prompts, approval notes, and harness edits. That is OS-level input. No partnership is implied.

The planned mode makes voice the default way to drive the panel: hold to speak, and map spoken intent onto GUI verbs (start a loop, approve or reject, hand off, update the harness), with the keyboard as fallback. Precise paths, model ids, and code edits may still need a keyboard.

## Architecture

```mermaid
flowchart LR
  subgraph desktop [Desktop]
    Graph[Agent graph]
    Harness[Harness tree]
    Runtime[Runtime sessions]
  end
  Graph --- Harness
  Runtime -->|events light nodes| Graph
  Demo[demo transcript] --> Runtime
  Tail[file tail] --> Runtime
  Stdio[stdio process] --> Runtime
  Grok[Grok agent node] --> Runtime
  Runtime -->|Rust command when packaged| XAI[api.x.ai]
```

| Surface | Role |
| --- | --- |
| Graph | Agents, tools, skills, files. Profiles swap a whole graph. Tool nodes can execute. A map, not a workflow builder. |
| Harness | Progressive-disclosure tree, plus Tasks bound to `feature_list.json` and `progress.md`. Step and handoff state also round-trip through `session-handoff.md` and `runs.md`. |
| Runtime | Sessions. Transports: `demo`, `file-tail`, `stdio`, `scripted`, `handoff`, `grok`. |
| Files / Shell | Local read and command helpers. Shell uses the same allowlist as `bash`. |

State is Zustand. The graph view is [@xyflow/react](https://reactflow.dev/). The shell is React + Vite, and the desktop host is [Tauri 2](https://v2.tauri.app/).

File watch: the web shell polls file metadata. The desktop shell uses the `notify` crate and falls back to that poll if the watch errors. Detail is in `src/platform/watchMode.ts`.

## Compatible ecosystem

Nothing in this table is a partnership. "Planned" means work this repository intends to do itself.

| Ecosystem | Today | Planned |
| --- | --- | --- |
| **xAI / Grok** | Optional Grok agent node. `POST https://api.x.ai/v1/responses` with `store: false` and `stream: true`. Key via paste, `XAI_API_KEY`, or `~/.agent-os/xai_api_key`. **Models** calls `GET /v1/models`. Packaged traffic uses the Rust command. Independent MIT project. | Richer visual model controls and clearer tool-trace display. Still not an official xAI product. |
| **agent-harness** | Sibling MIT file contract. The GUI binds Tasks, progress, and handoff files. Upstream stays read-only. | Deeper GUI for harness update, audit, and init. The harness stays a file contract, not a model-loop runtime. |
| **Stdio, file-tail, scripted agents** | Working transports. No network. | A clearer attach path so a terminal agent can keep running while this desktop watches files, shows the map, and pops the approval gate. |
| **Aider, Claude Code, Codex, and similar CLIs** | Not integrated. They are the habit this panel should sit beside, not replace. | Interop only where a real attach path exists (file contract, stdio, or a documented protocol). Vendor desktops stay first-party. |
| **MCP** | Not wired. | A stdio client whose tools share approval, inspect, and harness logging. Filesystem, Git, and Fetch first. Memory and browser automation only after that approval path is solid. |
| **Typeless, Superwhisper, Wispr Flow** | Compatible as OS-level dictation into focused fields. No integration code. | Native hold-to-speak and spoken commands mapped to GUI verbs. Keyboard remains the fallback. |
| **Claude Desktop, goose, Cline, Manus Studio** | Peers in the local-agent category. Not integrated. | Interop notes only if a real ACP or MCP bridge exists. |

## Stack

Tauri 2, React 18, TypeScript, Vite, `@xyflow/react`, Zustand, Tailwind. Rust stable (`rust-toolchain.toml`) for the desktop crate.

`package.json` sets `"private": true`. This desktop app is not published to npm. The public distribution is this MIT GitHub repository.

## Quick start

Node.js 22 is what CI uses. Rust is required only for the desktop shell ([Tauri prerequisites](https://v2.tauri.app/start/prerequisites/)).

```bash
git clone https://github.com/Beckettsapere824/Agent-GUI.git
cd Agent-GUI
npm install
npm test
npm run dev
```

Open http://localhost:1420. No API key is required for the demo, the scripted loop, inspect, or handoff.

| Key | Window |
| --- | --- |
| `1` | Agent Graph |
| `2` | Harness |
| `3` | Runtime |
| `Ctrl/⌘ K` | Command palette |
| `?` | Keyboard help |

```bash
npm run build       # typecheck and web bundle. No API key.
npm run check:grok  # SSE sample still parses
npm run tauri:dev   # desktop shell, needs Rust
npm run tauri:build # installer bundles. See docs/RELEASE.md
```

`npm run tauri build -- --no-bundle` produces `src-tauri/target/release/agent-os` on Linux. That binary does not start Vite. The window badge reads TAURI. With no key, the Grok bar stays local.

![Packaged app, no dev server, status TAURI](./docs/images/packaged-launch.png)

![Packaged Runtime with no API key](./docs/images/packaged-runtime.png)

`./init.sh` runs the web build, tests, and the Grok protocol check.

## Configuration

Copy `.env.example` to `.env.local` only if you want a dev key. Leave it empty to run the demo.

| Variable or file | Who reads it | When |
| --- | --- | --- |
| `VITE_XAI_API_KEY` | Vite, dev only | `npm run dev`. Not included in a production bundle. Do not set it for `tauri build`. |
| `XAI_API_KEY` | Desktop process | `tauri dev` and the packaged app. |
| `~/.agent-os/xai_api_key` | Desktop process | One line, when the launcher does not pass the environment. Mode `0600` is a good idea. |
| Pasted key | The Grok bar | This turn, or "remember on this machine" (`localStorage` on the web host). |

Model ids change. Paste the current id from [console.x.ai](https://console.x.ai/), or press **Models** when a key is set. That calls `GET /v1/models` and does not run a tool.

| Transport | Network | What it does |
| --- | --- | --- |
| `demo` | no | Plays a built-in transcript. |
| `file-tail` | no | Watches a local file. Web polls. Desktop uses `notify`, then poll. |
| `stdio` | no | Streams a process. Desktop writes stdin. Web holds a synthetic session after a `tool_call`. |
| `scripted` | no | Proposes `read_file`, `bash`, `write_file` through the approval dialog. |
| `handoff` | no | Passes a task card between two agent nodes. |
| `grok` | only with a key and a model id | `POST /v1/responses`. |

## Grok

Grok is a runtime on a graph node, in the same session list as demo and stdio. It is optional.

1. Press `3` to open Runtime. The Grok bar is at the top.
2. With no key, the bar says so. **Run loop** records an error on the event list and does not call the network. The app stays up.
3. Optional, for `npm run dev`: set `VITE_XAI_API_KEY` in `.env.local`, or paste a key and choose "remember on this machine".
4. Optional, for the desktop app: export `XAI_API_KEY` or write `~/.agent-os/xai_api_key`. The packaged window does not use the dev-server proxy.
5. Paste a model id from the Grok console, or use **Models**.
6. **Apply Grok profile** on the graph to put a Grok node next to a local observe agent. Select an agent to aim the loop. Then run.

This shot is the web shell with no key set. **Models** and **Run loop** do not call the API in that state.

![Runtime refuses a Grok loop when no key is set](./docs/images/grok-runtime-no-key.png)

Applying the Grok profile adds a Grok node beside a local observe agent and does not call the API.

![Grok profile: a Grok node beside a local observe agent](./docs/images/grok-profile.png)

The call is `POST https://api.x.ai/v1/responses` with `store: false` and `stream: true`. That is the Responses API xAI documents for new integrations. Chat Completions is the older endpoint. This app does not call it. Tool calls wait for approval. A failed or incomplete response does not run a tool.

There is no Grok Bot webhook and no Grok Build cloud hook in this repository. A log from some other process can still be attached with file-tail or stdio.

Full notes: [docs/GROK.md](./docs/GROK.md). Permissions: [SECURITY.md](./SECURITY.md).

[Grok for Builders](https://grok.com/builders) is xAI's program for people building with Grok. This repository is an independent MIT project.

## Relation to agent-harness

[agent-harness](https://github.com/Beckettsapere824/agent-harness) is the sibling operating harness: the contract, memory, and gates an agent follows while working a repo (`AGENT.md`, `init.sh`, lessons, push gate). Agent-GUI vendors that pattern at the repo root so work here can resume from files.

That root harness is separate from the visual harness in the app (`src/harness`). Upstream agent-harness stays read-only unless you mean to change it.

## Documentation

| Doc | What it answers |
| --- | --- |
| [docs/GROK.md](./docs/GROK.md) | Optional Grok node, keys, and the Responses request |
| [docs/RELEASE.md](./docs/RELEASE.md) | Unsigned installers, tags, and what a release does not include |
| [CONTRIBUTING.md](./CONTRIBUTING.md) | Setup, invariants, and pull requests |
| [SECURITY.md](./SECURITY.md) | Keys, the allowlist, and crash behavior |
| [CHANGELOG.md](./CHANGELOG.md) | User-visible product changes |
| [ROADMAP.md](./ROADMAP.md) | Phase A / B / C, then completed checkpoints |
| [docs/EXIT_CRITERIA.md](./docs/EXIT_CRITERIA.md) | Product bars G1–G9 |
| [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md) | Contributor Covenant 2.1 and how to report |

## Development

```bash
npm test
npm run dev
npm run build
npm run check:grok
npm run tauri:dev
cargo test --manifest-path src-tauri/Cargo.toml
```

CI (`.github/workflows/ci.yml`) runs `npm test`, `npm run build`, `npm run check:grok`, and `cargo test` with no secrets. A separate workflow builds unsigned desktop bundles. How to cut a GitHub Release: [docs/RELEASE.md](./docs/RELEASE.md). Changes: [CHANGELOG.md](./CHANGELOG.md).

## Roadmap

[ROADMAP.md](./ROADMAP.md) is the forward plan. Phase A finishes the visual surface of what already runs and should make attach clearer for existing terminal agents. Phase B adds typeless-default input and MCP as graph citizens. Phase C is signed installers, auto-update, optional crash telemetry, and N-agent ownership. CP0–CP23 and K1–K4 are completed history in that file.

## Contributing

[CONTRIBUTING.md](./CONTRIBUTING.md). Conduct is covered by [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md). [SECURITY.md](./SECURITY.md) covers keys, the allowlist, and what this app does not sandbox.

## Maintainers

Maintained by **Rick Beckett** ([@Beckettsapere824](https://github.com/Beckettsapere824)). Founder at Noesyx Lab. Co-founder at Zenno-X.

- Email: [beckett114191@gmail.com](mailto:beckett114191@gmail.com)
- Site: [beckettsapere824.github.io](https://beckettsapere824.github.io/)

## License

[MIT](./LICENSE). Independent project. Not affiliated with xAI.
