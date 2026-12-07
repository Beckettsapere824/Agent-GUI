# MEMORY.md — Persistent Project Memory

Newest at top of each section.

---

## Status

### Current focus

- **v0.1.0-pre.1 is published** from `ccea00f` with Linux deb, rpm, and AppImage. macOS and Windows workflow runs failed.
- **v0.2.0-pre.1 is in preparation** as a Linux-first release. R0 documentation/configuration is done; R1 Cursor ACP and R5 release preparation are in progress; R2–R4 and R6–R7 are to do.
- The ACP SDK dependency is present. Cursor attach still needs its acceptance evidence.
- Product naming is Agent-GUI. Keep `com.agentos.desktop`, `~/.agent-os`, `agent-os`/`agent_os_lib`, and the `agent-os` executable through R6.
- R7 owns the identifier and storage migration. It must include upgrade, clean-install, backup, and rollback evidence.

### Next exact

Continue R1 Cursor ACP attach. Keep R5 metadata/workflow preparation aligned, and do not publish the `v0.2.0-pre.1` draft until R1–R4 acceptance evidence and the Linux build/smoke gate pass.

### Done

- CP0–CP22 product arc.
- H001 / H003 portable harness + hardening docs (upstream read-only).
- H002 init.sh build gate (confirm G7 on clean clone).
- CP23 Tauri hardening.
- GROK1 and K1–K4 tools, approval, inspect, two-agent handoff, harness sync, stdio stdin.
- R0 release truth, Agent-GUI naming, compatibility decision, workflows, and signing documentation.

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

### 2026-12-07 — R0 documentation and release planning

- Recorded the published v0.1.0-pre.1 baseline and failed macOS/Windows workflow runs.
- Added R0–R7 dependencies and acceptance/evidence rows.
- Updated Agent-GUI naming and version metadata to `0.2.0-pre.1`.
- Added Linux-first release gates, draft prerelease handling, optional signing, and CI lockfile/Cargo/harness checks.
- Ran `./audit-harness.sh` and `./tools/assert_no_stub.sh` successfully.

### 2026-12-05

- Public README and Grok session transport on a named graph node.
- K1–K3 merged in. Bash stays on the existing allowlist. A missing Grok key does not fetch. Harness sync uses feature_list.json and progress.md.

### 2026-11-21

- Re-sync from agent-harness docs; CP22 links persistence.

### 2026-11-12

- Initial harness transplant; CP21 links UI.
