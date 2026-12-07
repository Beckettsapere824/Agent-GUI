# Contributing

AgentPanel is an independent MIT project. It is not an official xAI or Grok product, and it is not a client of Grok Bot or Grok Build.

Participation is covered by [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md). Report conduct issues to beckett114191@gmail.com.

## Setup

Node.js 22 is what CI uses. Rust (stable, via rustup) is only required for the desktop shell. `rust-toolchain.toml` selects stable.

```bash
npm install
npm test
npm run build
npm run dev
```

Open http://localhost:1420. The app starts with no API key. Do not put a real key in a commit, a screenshot, or `tauri.conf.json`.

Desktop shell, when you have the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/):

```bash
npm run tauri:dev
cargo test --manifest-path src-tauri/Cargo.toml
```

`./init.sh` runs the web build and the Grok protocol check. `./audit-harness.sh` checks the in-repo operating harness. Do not modify [agent-harness](https://github.com/Beckettsapere824/agent-harness) as part of a change here.

## What to keep true

- Demo mode, the scripted loop, and handoff make no network call.
- A missing key does not throw on launch and does not call `api.x.ai`.
- Tool calls, handoff, and stdio `tool_call` lines share the approval dialog. Reject does not run the tool.
- The shell allowlist in `src/platform/allowlist.ts` and `src-tauri/src/allowlist.rs` must stay in agreement. The Rust copy is what actually runs.
- Packaged Grok traffic uses the Rust command. Do not point a production window at `/__agent-os/xai`.
- Do not add a plugin store, billing, RBAC, or a claim of an official partnership.

## Tests

`npm test` covers the tool loop, harness files, the Grok response parser, the transport choice, and the allowlist. `npm run check:grok` locks the SSE sample. `cargo test --manifest-path src-tauri/Cargo.toml` covers the desktop allowlist, the xAI path allowlist, key resolution, and atomic writes.

## Pull requests

Describe what changed, how to try it without a key, and what still does not work. If you touch the Grok path, say that this is not an official xAI integration.
