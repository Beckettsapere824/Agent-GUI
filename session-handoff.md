# session-handoff.md

## Last updated

2026-12-08

## Active feature

**R1 Cursor ACP attach** is the only `in_progress` feature. R2, R3, R4, R5, R6, and R7 are `todo`. **R0 documentation/planning truth is `done`.**

`v0.1.0-pre.1` is published from `ccea00f` with Linux deb, rpm, and AppImage. Its macOS and Windows workflow runs failed. `v0.2.0-pre.1` is in preparation.

## Timing

| Field | Value |
|-------|-------|
| Last run duration | Recorded GTK/Broadway dead end; preflight on Cursor/WSL |
| Feature started | R1 automated protocol and browser evidence complete; live Cursor desktop attach remains |
| Expected remaining | R1 live Cursor attach/restart, R2–R4 desktop acceptance, R5 Linux build/smoke/tag; R6–R7 follow |

## What was done

- README, ROADMAP, CHANGELOG, AGENT, MEMORY, progress, and run log now record the published baseline and R0–R7 status.
- `feature_list.json` has concrete R0–R7 dependencies, acceptance criteria, and evidence fields.
- Package, Tauri, and Cargo versions are `0.2.0-pre.1`; Tauri product/window title is AgentPanel.
- `com.agentos.desktop`, `~/.agent-os`, `agent-os`/`agent_os_lib`, and the `agent-os` executable are retained for compatibility.
- Release workflow uses `tauri-action`, a required Linux build/smoke gate, experimental continue-on-error macOS/Windows jobs, tag drafts, prerelease detection for tags containing `-`, optional minisign/GPG signatures, checksums, and verified Linux assets.
- CI uses `npm ci` with a clean-lockfile check, Cargo tests with a clean-lockfile check, and both harness audits.
- `docs/SIGNING.md` documents secrets, verification, and rotation. `docs/RELEASE.md` records the release policy.
- `./audit-harness.sh` and `./tools/assert_no_stub.sh` pass after the interrupted work is repaired.
- Clean `npm ci`, 79 unit tests, production build, Grok protocol check, locked Cargo tests (5), and Playwright E2E pass. Screenshots are in `.artifacts/`.
- Browser tests run in an isolated copy. Source `feature_list.json`, `progress.md`, `session-handoff.md`, and `runs.md` checksums stayed unchanged during E2E.
- Headless Broadway + `.tools/gui-sysroot` is a documented dead end (`docs/DESKTOP_SMOKE.md`). Preflight exists; it is not ACP evidence.
- Nested history was restored at upstream `70e4010`; current `main` includes the desktop-smoke notes. No upstream agent-harness change.

## What remains

1. **R1:** attach a real Cursor ACP session in the desktop host; prove prompt/update, shared approval/reject, disconnect/restart, and record the exact CLI/setup.
2. **R2–R4:** record MCP stdio, voice, and N-agent desktop acceptance against the implemented flows and existing automated tests.
3. **R5:** build Linux deb/rpm/AppImage, run executable/package smoke, and create the draft prerelease after R1–R4 pass.
4. **R6:** verify draft/published assets and record a clean-install launch.
5. **R7:** migrate identifier and storage only with tested upgrade, backup, and rollback.
6. Keep auto-update, crash telemetry, native macOS notarization, and Windows code signing outside this release train.

## Resume checklist

- [ ] Read `AGENT.md`
- [ ] Read `MEMORY.md` + `docs/HARNESS_LESSONS.md`
- [x] Read `feature_list.json` — active implementation feature R1
- [x] Read this file + `runs.md`
- [x] `./init.sh`
- [ ] Implement only the active implementation feature
- [ ] Update progress, feature_list, runs, handoff

## Known failure modes

| Failure | Mitigation |
|---------|------------|
| Treating the ACP dependency as a completed Cursor attach | Require R1 protocol tests and desktop smoke evidence |
| Retrying Broadway + `.tools/gui-sysroot` | gdk-pixbuf cannot decode PNG there; use a host that already shows GTK apps |
| macOS/Windows failure blocks Linux | Keep experimental jobs continue-on-error and outside the release gate |
| A tag publishes immediately | Keep `releaseDraft`/`--draft`; publication is manual |
| Unsigned default is described as signed | Check for `.minisig`/`.asc` and verify with the published public key |
| Identifier change loses app data | Retain `com.agentos.desktop` and `~/.agent-os` until R7 migration passes |
| Lockfile version drifts from package metadata | Parent reconciles `package-lock.json` before R5; CI checks cleanliness after install |
| Multiple implementation features in progress | Keep one active implementation feature; R5 waits for R1–R4 |
| E2E writes ownership into real harness files | Run Playwright in an isolated copy and compare source checksums |
| Inventing a second trace file | Keep steps in this file's Step log and the card in Agent handoff |
| Treating web stdin as an OS pipe | The note on the stdin event says when the host is synthetic |

## Agent handoff

- **From:** R0 documentation/planning
- **To:** R1 Cursor ACP implementation
- **From label:** Release planning
- **To label:** Cursor ACP
- **Summary:** Automated CI and browser/Cargo gates pass. Attach live Cursor ACP in the desktop host, record approval/reject and restart evidence, then complete R2–R4 desktop acceptance before R5.
- **Status:** pending
- **Session:** CI restoration 2026-12-07
- **Owner:** parent agent

## Step log

No steps recorded.
