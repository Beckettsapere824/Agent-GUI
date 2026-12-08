# MEMORY.md — Persistent Project Memory

Newest at top of each section.

---

## Status

### Current focus

- **v0.1.0-pre.1 is published** from `ccea00f` with Linux deb, rpm, and AppImage. macOS and Windows workflow runs failed.
- **v0.2.0-pre.1 is in preparation.** R0 and the automated CI/browser/Cargo gates are complete; R1 is the only active implementation feature. R2–R4 implementations await desktop acceptance; R5–R7 remain todo.
- Cursor protocol tests and browser fallback flows pass. Live Cursor CLI attach/restart evidence is still required.
- Product naming is AgentPanel. Keep `com.agentos.desktop`, `~/.agent-os`, `agent-os`/`agent_os_lib`, and the `agent-os` executable through R6.
- R7 owns the identifier and storage migration. It must include upgrade, clean-install, backup, and rollback evidence.

### Next exact

Attach a real Cursor ACP session in the desktop host and record prompt, approval/reject, and restart evidence. Then record MCP, voice, and N-agent desktop acceptance before starting R5.

### Done

- CP0–CP22 product arc.
- H001 / H003 portable harness + hardening docs (upstream read-only).
- H002 init.sh build gate (confirm G7 on clean clone).
- CP23 Tauri hardening.
- GROK1 and K1–K4 tools, approval, inspect, two-agent handoff, harness sync, stdio stdin.
- R0 release truth, AgentPanel naming, compatibility decision, workflows, and signing documentation.
- Automated CI restoration: isolated browser tests, 79 unit tests, production build, protocol check, locked Cargo tests, and harness audits.

---

## Pitfalls / decisions

- Never modify upstream agent-harness unless asked.
- Operating harness (root) ≠ visual harness (`src/harness`).
- Links must live in ProjectSnapshot (CP22) or they evaporate.
- Do not describe declared dependencies or workflow YAML as shipped behavior.
- Linux release jobs are required. macOS and Windows are experimental and must not gate Linux.
- Tags create drafts; tags containing `-` create prereleases. Manual runs create workflow artifacts only.
- Signing is optional. A missing secret produces an unsigned build; malformed configured credentials must fail before drafting.
- Changing the Tauri identifier can split app storage. Preserve it until R7 has a tested migration.
- The parent must reconcile the pre-existing `package-lock.json` version change with `package.json` before release; R0 did not edit the lockfile.
- This is not an official xAI product.

---

## Log

### 2026-12-08 — Desktop smoke is a pixbuf dead end, not ACP evidence

- Broadway in the Docker sandbox started; GTK aborted on Adwaita PNG (`gdk-pixbuf-error-quark`). The preload `.so` did not load.
- Next Cursor attach is on a real display (`docs/DESKTOP_SMOKE.md`, `scripts/desktop-host-preflight.sh`), not a sysroot.

### 2026-12-07 — CI restoration and automated acceptance

- Preserved R1–R4 implementation work, repaired Git metadata, isolated E2E from real harness files, added Chromium CI, and fixed Runtime/Tauri/Cargo/feature-editing defects.
- Verified clean npm install, 79 unit tests, build, Grok protocol, 5 locked Cargo tests, Playwright E2E, 18 harness checks, no-stub, and source checksum integrity.
- R1 remains active; live Cursor and R2–R4 desktop evidence plus R5 Linux bundle/smoke remain.

### 2026-12-07 — R0 documentation and release planning

- Recorded the published v0.1.0-pre.1 baseline and failed macOS/Windows workflow runs.
- Added R0–R7 dependencies and acceptance/evidence rows.
- Updated AgentPanel naming and version metadata to `0.2.0-pre.1`.
- Added Linux-first release gates, draft prerelease handling, optional signing, and CI lockfile/Cargo/harness checks.
- Ran `./audit-harness.sh` and `./tools/assert_no_stub.sh` successfully.

### 2026-12-05

- Public README and Grok session transport on a named graph node.
- K1–K3 merged in. Bash stays on the existing allowlist. A missing Grok key does not fetch. Harness sync uses feature_list.json and progress.md.

### 2026-11-21

- Re-sync from agent-harness docs; CP22 links persistence.

### 2026-11-12

- Initial harness transplant; CP21 links UI.
