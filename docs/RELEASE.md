# Building and cutting a release

No git tag and no GitHub Release were created with the packaging work. The version field is still `0.1.0`. Installers from the workflow below are **unsigned**. There is no auto-update and no crash telemetry.

This is not an official xAI build.

## What you can run today

| How | Needs | Grok network |
| --- | --- | --- |
| `npm run dev` | Node 22 | Vite proxy `/__agent-os/xai`, then `api.x.ai` if that route is missing. Key: `VITE_XAI_API_KEY` or paste. |
| `npm run preview` | A prior `npm run build` | Direct `fetch` to `api.x.ai` from the browser. CORS is up to xAI. No Vite proxy. |
| `npm run tauri:dev` | Node, Rust, Tauri prerequisites | Rust command. Key: paste, `XAI_API_KEY`, or `~/.agent-os/xai_api_key`. |
| `npm run tauri:build` | Same as tauri dev | Same Rust command. The window loads `dist/`. It does not start Vite. |

Demo, scripted loop, and handoff never need a key.

Confirm a production bundle does not contain a dev key:

```bash
VITE_XAI_API_KEY=sk-should-not-ship npm run build
grep -R sk-should-not-ship dist && echo LEAK || echo "no baked key"
```

## Local installer

Prerequisites: [Tauri 2 prerequisites](https://v2.tauri.app/start/prerequisites/) and the stable Rust toolchain (`rust-toolchain.toml`).

```bash
npm install
npm test
npm run tauri:build
```

`npm run tauri build -- --no-bundle` stops after the executable. On this tree that produced `src-tauri/target/release/agent-os` (Linux, release profile). Launched with no `XAI_API_KEY` and with the Vite server stopped, the window badge was TAURI and the Grok bar said there was no key.

A full `npm run tauri:build` also tries installer bundles (`bundle.targets` is `all`: deb, rpm, AppImage on Linux; dmg on macOS; MSI or NSIS on Windows). A machine missing a packager can fail one of those targets after the binary has linked. No installer was published from this change, and no git tag was pushed.

Run it with a key only if you want a live Grok loop:

```bash
XAI_API_KEY="…" ./src-tauri/target/release/agent-os
```

Or put the key in `~/.agent-os/xai_api_key` and start the app from a desktop launcher that does not inherit your shell. The file is one line. Do not commit it.

To try the desktop path without a key: open the app, press `3`, run the scripted loop or Hand off. The Grok bar should say there is no key. **Run loop** records an error and does not call the network.

## GitHub Actions

`.github/workflows/ci.yml` runs on pull requests and on `main`: `npm ci`, `npm test`, `npm run build`, `npm run check:grok`, and `cargo test` for the desktop crate. It does not need secrets.

`.github/workflows/release.yml` builds unsigned desktop bundles.

- **Actions → Desktop release → Run workflow** builds the three OS targets and uploads artifacts. It does not publish a release.
- **Push a tag `v*`** (for example `v0.1.0`) and the same workflow opens a **draft** GitHub Release and attaches the bundles. Review the draft before publishing. The tag message should point at this file and at [CHANGELOG.md](../CHANGELOG.md).

Create the tag only after `npm run tauri:build` has succeeded on a machine you trust. This repository's history does not assume that tags already exist.

```bash
git tag -a v0.1.0 -m "Agent OS 0.1.0"
git push origin v0.1.0
```

Draft releases are not published until you click publish on GitHub. Code signing, Apple notarization, and a Windows certificate are not configured. Users on macOS and Windows will see the usual warning for an unsigned app.

## Still not in this cut

- Signed or notarized installers
- Auto-update
- Crash reporting
- A default model id (ids change; paste one or use **Models** when a key is set)
- MCP as a tool bus
