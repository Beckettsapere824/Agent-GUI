# Agent OS

A local-first desktop **Agent OS** for agent-driven coding, harness engineering, and graph engineering.

You work on a graph of agents, tools, skills, and files. A harness is the same system as a tree. A runtime attaches sessions — a built-in demo, a file tail, a stdio process, or a **Grok** node — and events light the nodes they touch.

## What it is

- A multi-agent GUI. Several agents can sit on one graph. Grok is one of them.
- A desktop shell (windows, taskbar, command palette) with a graph workspace, a harness panel, and a session runtime.
- Local. Projects save on the machine. The app starts with no API key and no network call.

## What it is not

- Not a chat window with a graph decoration.
- Not a hosted bot, and not a client of Grok Bot or a Grok Build cloud workspace.
- Not an official xAI or Grok product. The Grok path is an optional adapter in this repo.
- Not Flowise, and not a general multi-provider SDK.

## Status

Checkpoints **CP0–CP22** are in the tree, plus a Grok graph runtime and a kernel slice (K1–K3). **CP23** (Tauri packaging / native-watch hardening) is still open. See [ROADMAP.md](./ROADMAP.md) and [docs/EXIT_CRITERIA.md](./docs/EXIT_CRITERIA.md).

This is not a production agent and not an official xAI integration.

What actually runs:

- **Tool nodes.** `read_file`, `write_file`, and `bash` execute. A `reads` or `writes` edge limits the path to that file. Bash goes through the existing allowlist. Other labels refuse and say why.
- **Approval loop.** Scripted loop (no API key) proposes those tools one at a time. Reject stops the loop and does not run the tool. Approve runs the same executor as the inspector and lights the tool, the file, and the uses/reads/writes edges.
- **Grok loop.** Runtime's Grok bar targets a graph agent. A missing key or model id does not call the network. With both set, `POST https://api.x.ai/v1/responses` can run several turns. Tool calls use the same approval dialog. See [docs/GROK.md](./docs/GROK.md).
- **Stdio tool calls.** A stdout line `{"type":"tool_call",...}` opens the same dialog. The result is not written back to the process stdin.
- **Harness files.** Harness → Tasks reads `feature_list.json` and `progress.md`. Marking a feature in progress or done (evidence required) writes those files. Under `npm run dev`, a reload restores that status from the files.
- **Demo.** Run demo is still a scripted transcript. It lights nodes and does not execute tools or call xAI.

On the web, tool file I/O uses an in-memory workspace seeded with `Cargo.toml` and `src/main.rs`. The desktop build uses the process working directory.

### Demo the three kernel pieces

1. **Tools.** Open Agent Graph, select `read_file`, click **Run tool**. The result names the reads edge and a byte count. `bash` with `rm -rf` is refused by the allowlist.
2. **Loop.** Runtime → **Scripted loop**. Approve `read_file`, then reject `bash`. The loop stops and `src/main.rs` is unchanged. **Run demo** still plays with no key and no approval dialog. **Run loop** on the Grok bar with an empty key records an error and does not fetch.
3. **Harness sync.** Harness → Tasks. Pick a `todo` feature, click **In progress**, then reload. The status comes back from `feature_list.json`. **Mark done** stays disabled until the evidence field is filled.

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
  Runtime -->|POST /v1/responses only when a key and model are set| XAI[api.x.ai]
```

| Surface | Role |
| --- | --- |
| Graph | Agents, tools, skills, files. Profiles swap a whole graph. Tool nodes can execute. |
| Harness | Progressive-disclosure tree, plus Tasks bound to `feature_list.json` and `progress.md`. |
| Runtime | Sessions. Transports: `demo`, `file-tail`, `stdio`, `scripted`, `grok`. |
| Files / Shell | Local read and command helpers. Shell uses the same allowlist as `bash`. |

State is Zustand. The graph view is [@xyflow/react](https://reactflow.dev/). The shell is React + Vite, and the desktop host is [Tauri 2](https://v2.tauri.app/).

## Relation to agent-harness

[agent-harness](https://github.com/Beckettsapere824/agent-harness) is the sibling operating harness: the contract, memory, and gates an agent follows while working a repo (`AGENT.md`, `init.sh`, lessons, push gate). Agent-GUI vendors that pattern at the repo root so work here can resume from files.

That root harness is not the visual harness in the app (`src/harness`). Upstream agent-harness stays read-only unless you mean to change it.

## Stack

Tauri 2, React 18, TypeScript, Vite, `@xyflow/react`, Zustand, Tailwind.

`package.json` sets `"private": true` so this desktop app is not published to npm by accident. The public distribution is this MIT GitHub repository.

## Quick start

Node.js 22 is what CI uses. Rust is only required for the desktop shell ([Tauri prerequisites](https://v2.tauri.app/start/prerequisites/)).

```bash
git clone https://github.com/Beckettsapere824/Agent-GUI.git
cd Agent-GUI
npm install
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

`npm run build` typechecks and builds the web bundle. `./init.sh` does that plus the Grok protocol check. Neither needs an API key.

```bash
npm run tauri:dev    # desktop shell, needs Rust
```

## Grok

Grok is a **runtime on a graph node**, same session list as the demo and stdio attaches.

1. Press `3` to open Runtime. The Grok bar is at the top.
2. With no key, the bar says so. **Run loop** records an error on the event list and does not call the network. The app stays up.
3. Optional: set `VITE_XAI_API_KEY` in `.env.local` (see `.env.example`) or paste a key and choose "remember on this machine". The key is never written to the repo.
4. Paste a **model id from the Grok console** ([console.x.ai](https://console.x.ai/)). This repo does not pin one, because ids change.
5. **Apply Grok profile** on the graph (or the Grok button in the graph toolbar) to put a Grok node next to a local observe agent. Select an agent to aim the loop. Then run.

These two shots are the web shell (`npm run dev`) with no key set. The graph change does not call the API. Run loop records the missing-key error and leaves the app open.

![Grok profile: a Grok node beside a local observe agent](./docs/images/grok-profile.png)

![Runtime refuses a Grok turn when XAI_API_KEY is unset](./docs/images/grok-runtime-no-key.png)

The call is `POST https://api.x.ai/v1/responses` with `store: false` and the three graph tools. That is the Responses API xAI documents for new integrations. Chat Completions is the older endpoint; this app does not call it. Tool calls wait for approval.

There is no Grok Bot webhook and no Grok Build cloud hook in this repository. A log from some other process can still be attached with file-tail or stdio; that path is generic and does not talk to xAI.

Full notes, request shape, and the official doc links: [docs/GROK.md](./docs/GROK.md).

[Grok for Builders](https://grok.com/builders) is xAI's program for people building with Grok. This repository is an independent MIT project.

## Development

```bash
npm test
npm run dev
npm run build
npm run check:grok
npm run tauri:dev
```

CI (`.github/workflows/ci.yml`) runs `npm ci`, `npm run build`, and `npm run check:grok` with no secrets.

## License

[MIT](./LICENSE)
