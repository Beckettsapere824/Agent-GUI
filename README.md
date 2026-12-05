# Agent OS

A local desktop shell for a graph of agents, the harness files they share, and the session that is attached right now.

You work on a graph of agents, tools, skills, and files. A harness is the same system as a tree. A runtime attaches sessions — a built-in demo, a file tail, a stdio process, a scripted tool loop, a handoff between two agents, or a **Grok** node — and events light the nodes they touch. The app starts with no API key and no network call.

## What it is

- A multi-agent GUI. Several agents can sit on one graph. Grok is one of them.
- A desktop shell (windows, taskbar, command palette) with a graph workspace, a harness panel, and a session runtime.
- Local. Projects save on the machine. File and shell tools run as you, behind an allowlist and an approval dialog.

## What it is not

- Not a chat window with a graph decoration.
- Not a hosted bot, and not a client of Grok Bot or a Grok Build cloud workspace.
- Not an official xAI or Grok product. The Grok path is an optional adapter in this repo.
- Not Flowise, and not a general multi-provider SDK.
- Not a signed, auto-updating product. Installers from CI are unsigned. There is no crash telemetry. See [docs/RELEASE.md](./docs/RELEASE.md).

## Status

Checkpoints **CP0–CP23** are in the tree, plus kernel slices **K1–K4**. CP23 is the desktop cut: native file watch, a packaged xAI path that does not use the Vite proxy, the shell allowlist enforced in the Tauri process, and crash handling for child processes and project writes. See [ROADMAP.md](./ROADMAP.md) and [docs/EXIT_CRITERIA.md](./docs/EXIT_CRITERIA.md).

This is not a production agent and not an official xAI integration.

What actually runs:

- **Tool nodes.** `read_file`, `write_file`, and `bash` execute. A `reads` or `writes` edge limits the path to that file. Bash goes through the allowlist. Other labels refuse and say why.
- **Approval loop.** Scripted loop (no API key) proposes those tools one at a time. Reject stops the loop and does not run the tool. Approve runs the same executor as the inspector and lights the tool, the file, and the uses/reads/writes edges.
- **Inspect.** Click a session event or a graph node that a step touched. The pane shows input, output, target node, and session id, and each field can be copied.
- **Handoff.** Two agent nodes can pass a task card. **Hand off** opens the same approval dialog as a tool call. Approve stamps ownership on the graph (`handed to` / `owns · from`). Reject or Stop does not move ownership.
- **Harness files.** Harness → Tasks reads and writes `feature_list.json` and `progress.md`. Step history and the handoff card are written into `session-handoff.md`. A handoff also prepends `runs.md`. Under `npm run dev`, a reload that only reads those files restores the card and the steps. The [agent-harness](https://github.com/Beckettsapere824/agent-harness) repo was not modified.
- **Grok loop.** Runtime's Grok bar targets a graph agent. A missing key or model id does not call the network. With both set, `POST https://api.x.ai/v1/responses` can run several turns (`store: false`, `stream: true`). Tool calls use the same approval dialog. See [docs/GROK.md](./docs/GROK.md).
- **Stdio tool calls.** A stdout line `{"type":"tool_call",...}` opens the same dialog. On approve, one `tool_result` JSON line is written to that session's stdin. The web host has no OS pipe. The desktop host writes the process stdin (`write_stream_stdin`).
- **Demo.** Run demo is still a scripted transcript. It lights nodes and does not execute tools or call xAI.

On the web, tool file I/O uses an in-memory workspace seeded with `Cargo.toml` and `src/main.rs`. The desktop build uses the process working directory.

### Demo inspect, handoff, and the file round-trip

Apply the **Coding** profile first if a saved project is missing the Reviewer node. The sample graph has Coding Agent and Reviewer. No API key.

1. **Inspect.** Runtime → **Scripted loop**. Approve `read_file`. Click that event. The pane shows the call JSON as input, the read output, target node `tool-1`, and the session id. **Copy** works on each field. The same fields are on the graph: click `read_file` or `Cargo.toml`.
2. **Handoff.** Runtime → **Hand off** (or select Coding Agent and use **Hand off** in the inspector). The dialog names both agents and the summary. **Reject** leaves both nodes without an owner line. Run it again and **Approve**. Reviewer shows `owns · from Coding Agent` and the summary. Coding Agent shows `handed to Reviewer`.
3. **File round-trip.** Those writes land in `session-handoff.md` (`## Agent handoff` and `## Step log`) and a new block at the top of `runs.md`. Reload the page. The event list comes back from the step log, and the ownership lines come back from the handoff section. Clear only hides them until the next reload.
4. **Stdio stdin.** Runtime → Attach → **Stdio: tool_call**. Approve. A `stdin` event records the `tool_result` line. On the web host the note says the stdin was synthetic. Reject writes nothing and stops the session.

`npm test` and `npm run build` do not need a key.

The graph, an inspected `read_file` step, and an approved handoff, from `npm run dev` with no API key:

![Coding profile graph](./docs/images/graph.png)

![Inspect shows the read_file input, the file output, and the target node](./docs/images/inspect-step.png)

![Approved handoff: Coding Agent handed to Reviewer, who owns the task](./docs/images/handoff.png)

## Architecture

```mermaid
flowchart LR
  subgraph desktop [Agent OS]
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
| Graph | Agents, tools, skills, files. Profiles swap a whole graph. Tool nodes can execute. |
| Harness | Progressive-disclosure tree, plus Tasks bound to `feature_list.json` and `progress.md`. Step and handoff state also round-trip through `session-handoff.md` and `runs.md`. |
| Runtime | Sessions. Transports: `demo`, `file-tail`, `stdio`, `scripted`, `handoff`, `grok`. |
| Files / Shell | Local read and command helpers. Shell uses the same allowlist as `bash`. |

State is Zustand. The graph view is [@xyflow/react](https://reactflow.dev/). The shell is React + Vite, and the desktop host is [Tauri 2](https://v2.tauri.app/).

File watch: the web shell polls file metadata. The desktop shell uses the `notify` crate and falls back to that poll if the watch errors. Detail is in `src/platform/watchMode.ts`.

## Relation to agent-harness

[agent-harness](https://github.com/Beckettsapere824/agent-harness) is the sibling operating harness: the contract, memory, and gates an agent follows while working a repo (`AGENT.md`, `init.sh`, lessons, push gate). Agent-GUI vendors that pattern at the repo root so work here can resume from files.

That root harness is not the visual harness in the app (`src/harness`). Upstream agent-harness stays read-only unless you mean to change it.

## Stack

Tauri 2, React 18, TypeScript, Vite, `@xyflow/react`, Zustand, Tailwind. Rust stable (`rust-toolchain.toml`) for the desktop crate.

`package.json` sets `"private": true` so this desktop app is not published to npm. The public distribution is this MIT GitHub repository.

## Quick start

Node.js 22 is what CI uses. Rust is only required for the desktop shell ([Tauri prerequisites](https://v2.tauri.app/start/prerequisites/)).

```bash
git clone https://github.com/Beckettsapere824/Agent-GUI.git
cd Agent-GUI
npm install
npm test
npm run dev
```

Open http://localhost:1420.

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

Transports:

| Transport | Network | What it does |
| --- | --- | --- |
| `demo` | no | Plays a built-in transcript. |
| `file-tail` | no | Watches a local file. Web polls. Desktop uses `notify`, then poll. |
| `stdio` | no | Streams a process. Desktop writes stdin. Web holds a synthetic session after a `tool_call`. |
| `scripted` | no | Proposes `read_file`, `bash`, `write_file` through the approval dialog. |
| `handoff` | no | Passes a task card between two agent nodes. |
| `grok` | only with a key and a model id | `POST /v1/responses`. |

## Grok

Grok is a **runtime on a graph node**, same session list as the demo and stdio attaches.

1. Press `3` to open Runtime. The Grok bar is at the top.
2. With no key, the bar says so. **Run loop** records an error on the event list and does not call the network. The app stays up.
3. Optional, for `npm run dev`: set `VITE_XAI_API_KEY` in `.env.local` or paste a key and choose "remember on this machine".
4. Optional, for the desktop app: export `XAI_API_KEY` or write `~/.agent-os/xai_api_key`. The packaged window does not use the dev-server proxy.
5. Paste a **model id from the Grok console**, or use **Models**.
6. **Apply Grok profile** on the graph to put a Grok node next to a local observe agent. Select an agent to aim the loop. Then run.

This shot is the web shell with no key set. **Models** and **Run loop** do not call the API in that state.

![Runtime refuses a Grok loop when no key is set](./docs/images/grok-runtime-no-key.png)

Applying the Grok profile adds a Grok node beside a local observe agent and does not call the API.

![Grok profile: a Grok node beside a local observe agent](./docs/images/grok-profile.png)

The call is `POST https://api.x.ai/v1/responses` with `store: false` and `stream: true`. That is the Responses API xAI documents for new integrations. Chat Completions is the older endpoint. This app does not call it. Tool calls wait for approval. A failed or incomplete response does not run a tool.

There is no Grok Bot webhook and no Grok Build cloud hook in this repository. MCP is not wired. A log from some other process can still be attached with file-tail or stdio.

Full notes: [docs/GROK.md](./docs/GROK.md). Permissions: [SECURITY.md](./SECURITY.md).

[Grok for Builders](https://grok.com/builders) is xAI's program for people building with Grok. This repository is an independent MIT project.

## Development

```bash
npm test
npm run dev
npm run build
npm run check:grok
npm run tauri:dev
cargo test --manifest-path src-tauri/Cargo.toml
```

CI (`.github/workflows/ci.yml`) runs the web checks and `cargo test` with no secrets. A separate workflow builds unsigned desktop bundles. How to cut a GitHub Release: [docs/RELEASE.md](./docs/RELEASE.md). Changes: [CHANGELOG.md](./CHANGELOG.md).

## Contributing

[CONTRIBUTING.md](./CONTRIBUTING.md). [SECURITY.md](./SECURITY.md) covers keys, the allowlist, and what this app does not sandbox.

## License

[MIT](./LICENSE)
