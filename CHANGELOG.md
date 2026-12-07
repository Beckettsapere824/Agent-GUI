# Changelog

User-visible changes. Versions follow `package.json`, `src-tauri/tauri.conf.json`, and `src-tauri/Cargo.toml`. Release procedure: [docs/RELEASE.md](./docs/RELEASE.md).

## 0.2.0-pre.1 — in preparation

### Added

- R0–R7 launch plan with dependencies and acceptance evidence in `feature_list.json`.
- Linux-first release workflow: required Linux build and smoke gate, experimental macOS/Windows jobs, draft releases for tags, and prerelease marking when the tag contains `-`.
- Optional Linux minisign/GPG artifact signing and checksums. Builds remain unsigned when secrets are absent. See [docs/SIGNING.md](./docs/SIGNING.md).
- CI lockfile-clean install check, Cargo tests, and harness audits.

### Changed

- Product name is AgentPanel in the window title, interface, ACP client identity, release notes, and documentation. The repository URL and compatibility identifiers remain unchanged.
- Package, Tauri, and Cargo versions are `0.2.0-pre.1`.
- `com.agentos.desktop`, `~/.agent-os`, and the Rust/executable names remain for compatibility. R7 covers their migration.

### Pending verification

- R1 Cursor ACP attach.
- R2 MCP stdio client.
- R3 voice-first control.
- R4 N-agent ownership.
- R5 Linux `v0.2.0-pre.1` build and draft prerelease.
- R6 post-tag verification and clean-install evidence.

## 0.1.0-pre.1

Published from `ccea00f`.

- Linux deb, rpm, and AppImage assets were published.
- macOS and Windows workflow runs failed; no assets from those runs are claimed.
- The release established the AgentPanel control-panel baseline: graph, harness files, approval-gated tools, inspect, two-agent handoff, stdio stdin, and the optional Grok runtime.

## 0.1.0

Historical local version before the first GitHub Release. Checkpoints CP0–CP22, the Grok graph runtime, and kernel slices K1–K4 are in that history. No GitHub Release was published under the `0.1.0` version.
