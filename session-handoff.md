# session-handoff.md

## Last updated

2026-12-07

## Active feature

**R1 Cursor ACP attach** is `in_progress`. R5 release preparation is also `in_progress`; R2, R3, R4, R6, and R7 are `todo`. **R0 documentation/planning truth is `done`.**

`v0.1.0-pre.1` is published from `ccea00f` with Linux deb, rpm, and AppImage. Its macOS and Windows workflow runs failed. `v0.2.0-pre.1` is in preparation.

## Timing

| Field | Value |
|-------|-------|
| Last run duration | R0 documentation/planning update |
| Feature started | R1 work has begun with the ACP SDK dependency |
| Expected remaining | R1–R4 acceptance evidence, R5 Linux build/smoke, R6 post-tag verification; R7 is a later migration |

## What was done

- README, ROADMAP, CHANGELOG, AGENT, MEMORY, progress, and run log now record the published baseline and R0–R7 status.
- `feature_list.json` has concrete R0–R7 dependencies, acceptance criteria, and evidence fields.
- Package, Tauri, and Cargo versions are `0.2.0-pre.1`; Tauri product/window title is Agent-GUI.
- `com.agentos.desktop`, `~/.agent-os`, `agent-os`/`agent_os_lib`, and the `agent-os` executable are retained for compatibility.
- Release workflow uses `tauri-action`, a required Linux build/smoke gate, experimental continue-on-error macOS/Windows jobs, tag drafts, prerelease detection for tags containing `-`, optional minisign/GPG signatures, checksums, and verified Linux assets.
- CI uses `npm ci` with a clean-lockfile check, Cargo tests with a clean-lockfile check, and both harness audits.
- `docs/SIGNING.md` documents secrets, verification, and rotation. `docs/RELEASE.md` records the release policy.
- `./audit-harness.sh` and `./tools/assert_no_stub.sh` passed.
- No source code, lockfile, or upstream agent-harness change was made. No commit was created.

## What remains

1. **R1:** prove Cursor ACP attach, prompt/session updates, shared approval, disconnect/restart, automated tests, and desktop smoke.
2. **R2–R4:** implement and verify MCP stdio, voice-first control, and N-agent ownership.
3. **R5:** reconcile lockfile metadata, build Linux deb/rpm/AppImage, run the smoke gate, and create the draft prerelease.
4. **R6:** verify draft/published assets and record a clean-install launch.
5. **R7:** migrate identifier and storage only with tested upgrade, backup, and rollback.
6. Keep auto-update, crash telemetry, native macOS notarization, and Windows code signing outside this release train.

## Resume checklist

- [ ] Read `AGENT.md`
- [ ] Read `MEMORY.md` + `docs/HARNESS_LESSONS.md`
- [ ] Read `feature_list.json` — active implementation feature R1; release row R5
- [ ] Read this file + `runs.md`
- [ ] `./init.sh`
- [ ] Implement only the active implementation feature
- [ ] Update progress, feature_list, runs, handoff

## Known failure modes

| Failure | Mitigation |
|---------|------------|
| Treating the ACP dependency as a completed Cursor attach | Require R1 protocol tests and desktop smoke evidence |
| macOS/Windows failure blocks Linux | Keep experimental jobs continue-on-error and outside the release gate |
| A tag publishes immediately | Keep `releaseDraft`/`--draft`; publication is manual |
| Unsigned default is described as signed | Check for `.minisig`/`.asc` and verify with the published public key |
| Identifier change loses app data | Retain `com.agentos.desktop` and `~/.agent-os` until R7 migration passes |
| Lockfile version drifts from package metadata | Parent reconciles `package-lock.json` before R5; CI checks cleanliness after install |
| Multiple implementation features in progress | Keep one active implementation feature; R5 is release preparation |
| Inventing a second trace file | Keep steps in this file's Step log and the card in Agent handoff |
| Treating web stdin as an OS pipe | The note on the stdin event says when the host is synthetic |

## Agent handoff

- **From:** R0 documentation/planning
- **To:** R1 Cursor ACP implementation
- **From label:** Release planning
- **To label:** Cursor ACP
- **Summary:** Continue Cursor ACP attach with shared approval and inspect; keep v0.2.0-pre.1 release preparation aligned.
- **Status:** pending
- **Session:** R0 2026-12-07
- **Owner:** parent agent

## Step log

No steps recorded.
