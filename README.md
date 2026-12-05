# Agent OS

Graphical operating system for **Agent-driven coding**, **Harness engineering**, and **Graph engineering**.

Not a chat wrapper. Not another Flowise clone. A local-first desktop environment where agent graphs, harness structures, and coding sessions are first-class visual objects.

See [ROADMAP.md](./ROADMAP.md) for positioning, adopted ideas, rejected patterns, and checkpoints.

## Stack

- **Tauri 2** — native desktop, small binary
- **React + TypeScript + Vite**
- **@xyflow/react** — interactive graphs
- **Zustand** — OS + domain state
- **Tailwind** — dense dark UI

## Status

Local kernel slice on top of the desktop shell. Not a production agent, and not an official xAI integration.

What actually runs:

- **Tool nodes.** `read_file`, `write_file`, and `bash` execute. A `reads` or `writes` edge limits the path to that file. Bash goes through the existing allowlist (`pwd`, `ls`, `echo`, `git status/log/diff/branch`, `cargo check/test/build`, version checks). Other labels refuse and say why.
- **Approval loop.** Scripted loop (no API key) proposes those tools one at a time. Reject stops the loop and does not run the tool. Approve runs the same executor as the inspector and lights the tool, the file, and the uses/reads/writes edges.
- **Optional Grok loop.** If you type an `XAI_API_KEY` into Runtime, a short multi-turn client calls `POST https://api.x.ai/v1/responses` (dev server proxies it). Empty key does not call the network. The key stays in tab memory. See [docs/GROK.md](./docs/GROK.md).
- **Stdio tool calls.** A stdout line `{"type":"tool_call",...}` opens the same approval dialog and runs the tool. The result is not written back to the process stdin.
- **Harness files.** Harness → Tasks reads `feature_list.json` and `progress.md`. Marking a feature in progress or done (evidence required) writes those files. Under `npm run dev`, a reload restores that status from the files. Project snapshots do not own this state.
- **Demo.** Run demo is still a scripted transcript. It lights nodes and does not execute tools or call xAI.

On the web, tool file I/O uses an in-memory workspace seeded with `Cargo.toml` and `src/main.rs`. The desktop build uses the process working directory for those reads and writes.

## Run

```bash
npm install
npm test             # vitest
npm run dev          # browser
npm run tauri:dev    # desktop (needs Rust)
```

### Demo the three kernel pieces

1. **Tools.** Open Agent Graph, select `read_file`, click **Run tool**. The result names the reads edge and a byte count. `write_file` is bound to `src/main.rs`. `bash` with `rm -rf` is refused by the allowlist.
2. **Loop.** Runtime → **Scripted loop**. Approve `read_file`, then reject `bash`. The loop stops and `src/main.rs` is unchanged. **Run demo** still plays with no key and no approval dialog. **Grok loop** with an empty key explains that it did not call the API.
3. **Harness sync.** Harness → Tasks. Pick a `todo` feature, click **In progress**, then reload the page. The status comes back from `feature_list.json`. **Mark done** stays disabled until the evidence field is filled.

## Design principles

1. Graph is the primary surface
2. High information density
3. Local-first
4. Harness / progressive disclosure as a first-class concept
5. Observation (events lighting structure) over pure authoring chrome

---

MIT License
