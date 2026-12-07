# Building and cutting a release

**v0.1.0-pre.1 is already published** from `ccea00f` with Linux deb, rpm, and AppImage assets. Its macOS and Windows workflow runs failed. **v0.2.0-pre.1 is in preparation** as a Linux-first release.

This is not an official xAI build.

## Release policy

| Rule | Behavior |
| --- | --- |
| Linux | Required release gate: tests, harness audits, bundle checks, and an Xvfb smoke launch must pass |
| macOS / Windows | Experimental jobs with `continue-on-error`; workflow artifacts only |
| Tag `v*` | Creates a **draft** GitHub Release after the Linux gate passes |
| Tag containing `-` | Marks the draft as a prerelease |
| Manual dispatch | Builds and uploads workflow artifacts; creates no release |
| Signing | Unsigned by default; optional Linux minisign/GPG signatures when secrets are configured |
| Publication | Separate maintainer action after inspecting the draft and assets |

A draft can remain after a failed or interrupted run. Inspect it before publishing. The workflow refuses to upload to an already-published release with the same tag.

## Local verification

Prerequisites: Node 22, stable Rust (`rust-toolchain.toml`), and [Tauri 2 prerequisites](https://v2.tauri.app/start/prerequisites/).

```bash
npm ci
npm test
npm run check:grok
cargo test --manifest-path src-tauri/Cargo.toml
./audit-harness.sh
./tools/assert_no_stub.sh
npm run tauri:build
```

`npm run tauri build -- --no-bundle` stops after the executable. The retained Rust package name produces `src-tauri/target/release/agent-os` on Linux. It does not start Vite.

A full `npm run tauri:build` tries `bundle.targets: all`: deb, rpm, and AppImage on Linux; dmg on macOS; MSI or NSIS on Windows. A missing packager can fail a target after the binary links.

Confirm a production bundle does not contain a dev key:

```bash
VITE_XAI_API_KEY=sk-should-not-ship npm run build
grep -R sk-should-not-ship dist && echo LEAK || echo "no baked key"
```

To try the desktop path without a key, open the app, press `3`, and run the scripted loop or Hand off. The Grok bar should say there is no key. **Run loop** records an error and does not call the network.

## GitHub Actions

### CI

`.github/workflows/ci.yml` runs on pull requests and `main`:

- `npm ci`, followed by a check that `package-lock.json` stayed unchanged
- `npm test`
- `npm run build`
- `npm run check:grok`
- `cargo test --manifest-path src-tauri/Cargo.toml`
- `./audit-harness.sh`
- `./tools/assert_no_stub.sh`

CI uses no repository secrets.

### Release workflow

`.github/workflows/release.yml` uses `tauri-apps/tauri-action@v0` for builds.

1. **Linux build — required.** Installs Tauri prerequisites, runs tests and harness audits, builds bundles, checks that deb/rpm/AppImage exist, and smoke-launches the release executable under Xvfb. The app must stay alive for the smoke interval; an early exit fails the gate.
2. **Optional Linux signing.** Copies the bundles into the release asset set, adds minisign and/or GPG signatures when the corresponding secrets exist, and writes `SHA256SUMS`.
3. **Experimental builds.** macOS and Windows run with `continue-on-error`. Their bundles are workflow artifacts and are not attached to the GitHub Release.
4. **Draft publication.** On a tag, a separate job downloads the verified Linux asset set and creates or updates a draft. It sets `--prerelease` when the tag contains `-`. Manual runs stop after artifact upload.

The Linux asset set contains the deb, rpm, AppImage, any `.minisig`/`.asc` signatures, and `SHA256SUMS`. Secret names and verification commands are in [docs/SIGNING.md](./SIGNING.md).

## Cut v0.2.0-pre.1

Complete R1–R4 acceptance evidence and the R5 Linux gate first. Keep the package, Tauri, Cargo, and tag versions aligned at `0.2.0-pre.1`.

```bash
git tag -a v0.2.0-pre.1 -m "AgentPanel v0.2.0-pre.1"
git push origin v0.2.0-pre.1
```

Then inspect **GitHub → Releases → v0.2.0-pre.1**:

- The release is a draft and a prerelease.
- Linux deb, rpm, AppImage, `SHA256SUMS`, and configured signatures are present.
- The Linux workflow, smoke step, and tests passed.
- Release notes state that macOS and Windows are experimental.
- Any configured signature verifies with the published public key.

Publish only after those checks. R6 records the post-tag and clean-install evidence.

## Compatibility

`v0.2.0-pre.1` retains `com.agentos.desktop`, `~/.agent-os`, the `agent-os` Rust crate/library, and the `agent-os` executable. This preserves app identity, stored data, API-key lookup, and the current launch path. R7 owns the migration to new names.

## Outside this release

- Auto-update
- Crash telemetry
- Native macOS notarization and Windows code signing
- A default model id (paste one or use **Models**)
- R7 identifier and storage migration
