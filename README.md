# AgentPanel

A local desktop for watching and approving general agents. The harness files in the repo are the system of record.

[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![CI](https://github.com/Beckettsapere824/Agent-GUI/actions/workflows/ci.yml/badge.svg)](https://github.com/Beckettsapere824/Agent-GUI/actions/workflows/ci.yml)
[![Node.js 22](https://img.shields.io/badge/node-22-339933)](https://nodejs.org/)
[![Tauri 2](https://img.shields.io/badge/Tauri-2-FFC131)](https://v2.tauri.app/)

AgentPanel is a control panel for local agents. Attach a session, see its steps, approve actions that can change files or run commands, and keep the record in Markdown and JSON that Git can track. The graph maps agents, tools, files, and ownership. Grok is an optional runtime on a graph node.

The verified public baseline is **v0.1.0-pre.1**, published from `ccea00f` with Linux deb, rpm, and AppImage assets. Its macOS and Windows workflow runs failed. **v0.2.0-pre.1 is in preparation** for a Linux-first release; Cursor ACP, MCP stdio, voice control, and N-agent ownership are not claimed as shipped until their acceptance evidence is recorded.

![Coding profile graph](./docs/images/graph.png)

![Inspect shows the read_file input, the file output, and the target node](./docs/images/inspect-step.png)

![Approved handoff: Coding Agent handed to Reviewer, who owns the task](./docs/images/handoff.png)

## What runs today

| | |
| --- | --- |
| **Executable tools** | `read_file`, `write_file`, and `bash` run. A `reads` or `writes` edge limits the path to that file. Bash goes through the allowlist, checked again in the Tauri process. Other labels refuse and say why. |
| **One approval gate** | The scripted loop, stdio `tool_call` lines, handoff, and Grok tool calls share one dialog. Reject stops the action. Approve uses the executor and lights the tool, file, and ownership or file edges. |
| **Inspect** | Click a session event or a graph node a step touched. The pane shows input, output, target node, and session id. Each field can be copied. |
| **Two-agent handoff** | **Hand off** opens the approval dialog. Approve stamps ownership (`handed to` / `owns · from`). Reject or Stop does not move ownership. |
| **Harness files** | Harness → Tasks reads and writes `feature_list.json` and `progress.md`. Step history and the handoff card are written into `session-handoff.md`. A handoff also prepends `runs.md`. |
| **Desktop host** | Packaged calls to `api.x.ai` go through Rust. File watch uses `notify` and falls back to polling. Project writes are atomic. A panic hook kills stdio child processes. |

On the web, tool file I/O uses an in-memory workspace seeded with `Cargo.toml` and `src/main.rs`. The desktop build uses the process working directory.

**Demo** is a scripted transcript. It lights nodes. It does not execute tools or call xAI.

### Try inspect, handoff, and the file round-trip

Apply the **Coding** profile first if a saved project is missing the Reviewer node. The sample graph has Coding Agent and Reviewer. No API key.

1. **Inspect.** Runtime → **Scripted loop**. Approve `read_file`. Click that event. The pane shows the call JSON as input, the read output, target node `tool-1`, and the session id. **Copy** works on each field.
2. **Handoff.** Runtime → **Hand off**. Approve. Reviewer shows `owns · from Coding Agent` and the summary. Coding Agent shows `handed to Reviewer`. Reject leaves ownership unchanged.
3. **File round-trip.** Those writes land in `session-handoff.md` and a new block at the top of `runs.md`. Reload the page. The event list and ownership lines come back from those files.
4. **Stdio stdin.** Runtime → Attach → **Stdio: tool_call**. Approve. A `stdin` event records the `tool_result` line. On the web host the note says the stdin was synthetic. Reject writes nothing and stops the session.

`npm test` and `npm run build` do not need a key.

## v0.2.0-pre.1 work

The launch train is tracked as R0–R7 in [ROADMAP.md](./ROADMAP.md) and [feature_list.json](./feature_list.json).

| ID | Status | Scope |
| --- | --- | --- |
| **R0** | Done | Release truth, AgentPanel naming, compatibility decision, workflows, signing docs |
| **R1** | In progress | Cursor ACP attach through the existing Runtime, Inspect, and approval surfaces |
| **R2** | To do | MCP stdio client with shared approval, inspect, and harness logging |
| **R3** | To do | Voice-first control with keyboard fallback |
| **R4** | To do | N-agent ownership, queues, and resume from harness files |
| **R5** | In progress | Linux-first `v0.2.0-pre.1` build, smoke gate, and draft prerelease |
| **R6** | To do | Post-tag asset verification and clean-install launch evidence |
| **R7** | To do | Compatibility-preserving bundle-identifier and storage migration |

The ACP SDK is declared in `package.json`; that dependency alone does not establish a working Cursor attach. Each feature needs its recorded tests and smoke evidence before it can be described as shipped.

## Naming and compatibility

The product name is **AgentPanel**. The earlier “Agent OS” label described a broader product than this control panel. The GitHub repository remains `Beckettsapere824/Agent-GUI`.

For `v0.2.0-pre.1`, these legacy names remain intentionally:

- Tauri bundle identifier: `com.agentos.desktop`
- Desktop key directory: `~/.agent-os`
- Rust crate and library: `agent-os` / `agent_os_lib`
- Release executable: `agent-os`

Keeping the identifier preserves the existing app identity and its data location across upgrades. Keeping the key directory preserves `~/.agent-os/xai_api_key`. R7 will migrate these names only with a tested import, backup, and rollback path. Changing the identifier without that migration can make an upgraded app appear to have lost its data.

## Release status

| Release | Result |
| --- | --- |
| **v0.1.0-pre.1** (`ccea00f`) | Published with Linux deb, rpm, and AppImage. macOS and Windows workflow runs failed. |
| **v0.2.0-pre.1** | In preparation. Linux is the required release gate. A tag run creates a draft; a maintainer publishes it after verification. |

Builds are unsigned by default. Optional Linux minisign or GPG signatures are configured through repository secrets. macOS and Windows builds are experimental and continue-on-error. See [docs/RELEASE.md](./docs/RELEASE.md) and [docs/SIGNING.md](./docs/SIGNING.md).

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
| Harness | Progressive-disclosure tree, plus Tasks bound to `feature_list.json` and `progress.md`. Step and handoff state round-trip through `session-handoff.md` and `runs.md`. |
| Runtime | Sessions. Current transports: `demo`, `file-tail`, `stdio`, `scripted`, `handoff`, `grok`. Cursor ACP is R1 work. |
| Files / Shell | Local read and command helpers. Shell uses the same allowlist as `bash`. |

State is Zustand. The graph view is [@xyflow/react](https://reactflow.dev/). The shell is React + Vite, and the desktop host is [Tauri 2](https://v2.tauri.app/).

File watch: the web shell polls file metadata. The desktop shell uses the `notify` crate and falls back to that poll if the watch errors.

## Compatible ecosystem

Nothing in this table is a partnership.

| Ecosystem | Today | Planned |
| --- | --- | --- |
| **xAI / Grok** | Optional Grok agent node. `POST https://api.x.ai/v1/responses` with `store: false` and `stream: true`. Key via paste, `XAI_API_KEY`, or `~/.agent-os/xai_api_key`. | Richer visual model controls and clearer tool-trace display. |
| **agent-harness** | Sibling MIT file contract. The GUI binds Tasks, progress, and handoff files. Upstream stays read-only. | Deeper GUI for harness update, audit, and init. |
| **Stdio, file-tail, scripted agents** | Working transports. No network. | A clearer attach path for terminal agents. |
| **Cursor** | ACP SDK dependency declared; no completed attach evidence. | R1 Cursor ACP session with shared approval and inspect. |
| **MCP** | No MCP client is wired. | R2 stdio client; Filesystem, Git, and Fetch first. |
| **Typeless, Superwhisper, Wispr Flow** | Compatible as OS-level dictation into focused fields. | R3 native hold-to-speak and spoken GUI commands. Keyboard remains available. |

## Stack

Tauri 2, React 18, TypeScript, Vite, `@xyflow/react`, Zustand, Tailwind. Rust stable (`rust-toolchain.toml`) for the desktop crate.

`package.json` sets `"private": true`. This desktop app is not published to npm. The public distribution is this MIT GitHub repository.

## Quick start

Node.js 22 is what CI uses. Rust is required only for the desktop shell ([Tauri prerequisites](https://v2.tauri.app/start/prerequisites/)).

```bash
git clone https://github.com/Beckettsapere824/Agent-GUI.git
cd AgentPanel
npm ci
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

`npm run tauri build -- --no-bundle` produces the release executable under `src-tauri/target/release/`. The retained Rust package name keeps the Linux binary named `agent-os`. The window badge reads TAURI. With no key, the Grok bar stays local.

![Packaged app, no dev server, status TAURI](./docs/images/packaged-launch.png)

![Packaged Runtime with no API key](./docs/images/packaged-runtime.png)

`./init.sh` runs the web build, tests, and the Grok protocol check.

## Configuration

Copy `.env.example` to `.env.local` only if you want a dev key. Leave it empty to run the demo.

| Variable or file | Who reads it | When |
| --- | --- | --- |
| `VITE_XAI_API_KEY` | Vite, dev only | `npm run dev`. Not included in a production bundle. Do not set it for `tauri build`. |
| `XAI_API_KEY` | Desktop process | `tauri dev` and the packaged app. |
| `~/.agent-os/xai_api_key` | Desktop process | One line, when the launcher does not pass the environment. Mode `0600` is a good idea. Retained for compatibility. |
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
2. With no key, **Run loop** records an error and does not call the network.
3. Optional, for `npm run dev`: set `VITE_XAI_API_KEY` in `.env.local`, or paste a key and choose "remember on this machine".
4. Optional, for the desktop app: export `XAI_API_KEY` or write `~/.agent-os/xai_api_key`. The packaged window does not use the dev-server proxy.
5. Paste a model id from the Grok console, or use **Models**.
6. **Apply Grok profile** on the graph to put a Grok node next to a local observe agent. Select an agent to aim the loop. Then run.

The call is `POST https://api.x.ai/v1/responses` with `store: false` and `stream: true`. Tool calls wait for approval. A failed or incomplete response does not run a tool.

Full notes: [docs/GROK.md](./docs/GROK.md). Permissions: [SECURITY.md](./SECURITY.md). This repository is an independent MIT project.

## Relation to agent-harness

[agent-harness](https://github.com/Beckettsapere824/agent-harness) is the sibling operating harness: the contract, memory, and gates an agent follows while working a repo. AgentPanel vendors that pattern at the repo root so work here can resume from files.

That root harness is separate from the visual harness in the app (`src/harness`). Upstream agent-harness stays read-only.

## Documentation

| Doc | What it answers |
| --- | --- |
| [docs/RELEASE.md](./docs/RELEASE.md) | Published baseline, Linux-first release gate, drafts, and artifacts |
| [docs/SIGNING.md](./docs/SIGNING.md) | Optional minisign/GPG secrets, verification, and rotation |
| [docs/GROK.md](./docs/GROK.md) | Optional Grok node, keys, and the Responses request |
| [CONTRIBUTING.md](./CONTRIBUTING.md) | Setup, invariants, and pull requests |
| [SECURITY.md](./SECURITY.md) | Keys, the allowlist, and crash behavior |
| [CHANGELOG.md](./CHANGELOG.md) | User-visible product changes |
| [ROADMAP.md](./ROADMAP.md) | R0–R7 launch train and completed history |
| [docs/EXIT_CRITERIA.md](./docs/EXIT_CRITERIA.md) | Product and release bars |

## Development

```bash
npm ci
npm test
npm run build
npm run check:grok
cargo test --manifest-path src-tauri/Cargo.toml
./audit-harness.sh
./tools/assert_no_stub.sh
```

CI runs a lockfile-clean `npm ci`, web tests and build, the Grok protocol check, Cargo tests, and both harness audits without secrets. The release workflow builds Linux as a required gate and macOS/Windows as experimental jobs. See [docs/RELEASE.md](./docs/RELEASE.md).

## Contributing

[CONTRIBUTING.md](./CONTRIBUTING.md). Conduct is covered by [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md). [SECURITY.md](./SECURITY.md) covers keys, the allowlist, and what this app does not sandbox.

## Maintainers

Maintained by **Rick Beckett** ([@Beckettsapere824](https://github.com/Beckettsapere824)). Founder at Noesyx Lab. Co-founder at Zenno-X.

- Email: [beckett114191@gmail.com](mailto:beckett114191@gmail.com)
- Site: [beckettsapere824.github.io](https://beckettsapere824.github.io/)

## License

[MIT](./LICENSE). Independent project. Not affiliated with xAI.
