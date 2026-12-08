# progress.md — Session Continuity

---

## Current

- **Active implementation feature:** R1 Cursor ACP attach (`in_progress`). R2 MCP stdio, R3 voice, and R4 N-agent ownership are `todo`. R5 release preparation is `todo` until R1–R4 acceptance is complete. R6 post-tag verification and R7 identifier migration are `todo`. R0 is `done`.
- **Published baseline:** `v0.1.0-pre.1` at `ccea00f` has Linux deb, rpm, and AppImage. Its macOS and Windows workflow runs failed.
- **Release target:** `v0.2.0-pre.1`, Linux-first. A tag run creates a draft prerelease; a maintainer publishes it after verification. Builds are unsigned by default, with optional minisign/GPG signatures documented in `docs/SIGNING.md`.
- **Naming/compatibility:** AgentPanel is the product name. `com.agentos.desktop`, `~/.agent-os`, `agent-os`/`agent_os_lib`, and the `agent-os` executable remain through R6. R7 owns the migration.
- **Next exact:** On a host where `./scripts/desktop-host-preflight.sh` exits 0, run `npm run tauri:dev` or a packaged `agent-os`, attach Cursor ACP, and record prompt plus approval/reject and restart. Do not retry `.tools/gui-sysroot` / Broadway (docs/DESKTOP_SMOKE.md). Then take R2, R3, and R4 in order.
- **Parent follow-up:** Package metadata and both lockfiles now agree at `0.2.0-pre.1`; preserve this agreement through R5.
- **Blockers:** Live Cursor ACP/desktop acceptance and the R5 Linux bundle/smoke run remain. No CI gate is failing.

---

## Recent

### 2026-12-08 — Desktop-smoke dead end recorded

- Recovered the last sandbox GTK/Broadway attempt (HKT 02:36). Broadway bound a socket; `agent-os` aborted on gdk-pixbuf PNG; `LD_PRELOAD` of `gtk-png-compat.so` never loaded.
- Added `docs/DESKTOP_SMOKE.md` and `scripts/desktop-host-preflight.sh`. Preflight on this Cursor/WSL session: DISPLAY=:0, WAYLAND_DISPLAY=wayland-0, exit 0. That is not ACP evidence.

### 2026-12-07 — CI restoration and acceptance gates

- Preserved the interrupted R1–R4 work and repaired the nested repository's missing Git metadata against upstream `70e4010`.
- CI now installs Chromium, runs the Playwright flow, and retains failure evidence. Unit tests exclude Playwright files.
- Fixed the Runtime infinite update, todo/done creation while another feature is active, Tauri command registration, Cargo dependency/type errors, and desktop compile configuration.
- `npm ci`, 79 unit tests, production build, Grok protocol check, locked Cargo tests (5), browser E2E, and both harness audits pass. Desktop and 720px screenshots are under `.artifacts/`.
- E2E runs in an isolated copy; source harness checksums remained unchanged.

### 2026-12-07 — R0 documentation and release planning

- Updated README, ROADMAP, CHANGELOG, AGENT, MEMORY, handoff, run log, RELEASE, EXIT_CRITERIA, and new SIGNING docs.
- Added R0–R7 feature rows with dependencies and acceptance/evidence.
- Set package, Tauri, and Cargo versions to `0.2.0-pre.1`; Tauri product/window title is AgentPanel. Identifier and Rust crate names are retained.
- Release workflow: required Linux gate, experimental macOS/Windows, tag drafts, `-` prerelease detection, optional minisign/GPG signatures, checksums, and Linux asset verification.
- CI: `npm ci` plus clean-lockfile check, web tests/build, Cargo tests with lockfile check, and both harness audits.
- `./audit-harness.sh` and `./tools/assert_no_stub.sh` passed. No commit, npm install, source change, or lockfile edit.

### 2026-12-05 — CP23 desktop cut

- Packaged xAI command, process allowlist, native-watch fallback, atomic writes, release docs. The release workflow existed but no tag was pushed in that cut.
- README, GitHub-facing docs, CI typecheck. Grok profile + `grok` transport.
- K1–K4: semantic tools, approval-gated loop, harness file round-trip, inspectable steps, two-agent handoff, stdio stdin.

### 2026-11-21

- Re-read agent-harness (read-only); synced docs + assert_no_stub.
- CP22: `ProjectSnapshot.links` + profile pair links.

### 2026-11-12

- H001 transplant; CP21 linkStore + live edges.
