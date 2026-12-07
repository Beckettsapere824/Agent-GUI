# Agent-GUI — Roadmap

The shell is for general local agents. The long-term goal is thorough functional visualization: if an operation can be seen and clicked, it should not hide behind a terminal or a chat transcript. Graph and harness files stay one system of record. Grok stays an optional runtime on a graph node.

The verified public baseline is **v0.1.0-pre.1** at `ccea00f`: Linux deb, rpm, and AppImage were published; macOS and Windows workflow runs failed. **v0.2.0-pre.1** is the Linux-first release now in preparation.

## R0–R7 launch train

Acceptance criteria and evidence live in [feature_list.json](./feature_list.json). One implementation feature is active at a time; R5 tracks release preparation alongside it.

| ID | Status | Depends on | Outcome |
| --- | --- | --- | --- |
| **R0** | Done | CP23 | Truthful release/naming docs, compatibility decision, release and CI gates, signing docs |
| **R1** | In progress | R0, K2 | Cursor ACP attach through Runtime, Inspect, and the shared approval gate |
| **R2** | To do | R0, K2, R1 | MCP stdio tools with the same approval, inspect, and harness path |
| **R3** | To do | R0, K2, R1 | Voice-first control with keyboard fallback |
| **R4** | To do | R0, K4, R1, R2 | N-agent ownership, queues, and resume from harness files |
| **R5** | In progress | R0–R4 | Linux `v0.2.0-pre.1` bundles, smoke gate, optional signatures, draft prerelease |
| **R6** | To do | R5 | Post-tag asset verification and clean-install launch evidence |
| **R7** | To do | R0, R6 | Compatibility-preserving identifier and storage migration |

### Release rules

- Linux is the required release gate. macOS and Windows are experimental, continue-on-error jobs.
- A `v*` tag creates a **draft** release. A tag containing `-` is marked as a prerelease. Publication remains a maintainer action.
- Manual workflow runs upload workflow artifacts and create no release.
- Builds are unsigned by default. Optional Linux minisign/GPG signatures use repository secrets; see [docs/SIGNING.md](./docs/SIGNING.md).
- The Tauri identifier stays `com.agentos.desktop`, and the key directory stays `~/.agent-os`, through R6. R7 owns the migration.

## Product sequence

### Attach and tools

R1 connects Cursor through Agent Client Protocol. R2 adds MCP stdio servers, starting with Filesystem, Git, and Fetch. Both use the existing approval dialog, Inspect pane, and harness logs. A declared SDK dependency is progress toward R1, not evidence that Cursor attach works.

### Input and ownership

R3 makes voice a default input option while keeping the keyboard available. R4 extends the shipped two-agent handoff to N agents with explicit ownership, queues, and resume state. K4 remains complete for its two-agent scope.

### Trust and distribution

R5 builds the Linux-first prerelease and verifies the executable and deb/rpm/AppImage outputs. R6 verifies the draft and published assets and records a clean-install launch. Auto-update and crash telemetry remain outside this release train.

## Naming and compatibility

The product is **Agent-GUI**. “Agent OS” is retained only where changing a name would break compatibility:

- `com.agentos.desktop` preserves the Tauri app identity and data location.
- `~/.agent-os` preserves the desktop API-key file.
- `agent-os`, `agent_os_lib`, and the `agent-os` executable preserve the current Rust build and launch path.

R7 must test upgrade, clean install, backup, and rollback before adopting a new identifier or storage directory.

## Completed history

These checkpoints are in the tree. They are not the forward plan.

| ID | Status | Scope |
| --- | --- | --- |
| CP0–CP21 | Done | Shell through links and live edges |
| CP22 | Done | Persist the link table in the project snapshot |
| Grok | Done | Named graph agent and optional xAI Responses transport ([docs/GROK.md](./docs/GROK.md)) |
| K1–K3 | Done | Executable tools, approval loop, harness file sync |
| K4 | Done | Inspectable steps, two-agent handoff, `session-handoff.md` restore, stdio stdin write-back |
| CP23 | Done | Tauri hardening: native watch with poll fallback, packaged xAI command, process allowlist, atomic writes |
| v0.1.0-pre.1 | Published | Linux deb/rpm/AppImage from `ccea00f`; macOS and Windows workflow runs failed |
