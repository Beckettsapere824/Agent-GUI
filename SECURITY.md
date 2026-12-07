# Security

AgentPanel runs on your machine as your user. It is not a remote sandbox and it does not apply another product's VM limits.

## API keys

- Do not commit a key. `.env.example` is empty. `.env.local` is gitignored.
- `VITE_XAI_API_KEY` is read only in dev. A production bundle is built so that value is not included. Do not set it when you run `npm run tauri:build`.
- The packaged app reads `XAI_API_KEY` from the process environment, or the first non-comment line of `~/.agent-os/xai_api_key`. Prefer mode `0600` on that file. The desktop UI is told only that a key exists, not the value.
- A key you paste is sent to the API as `Authorization: Bearer …`. "Remember on this machine" stores it in `localStorage` under `agent-os.grok.v1` on the web host. It is not written into a project snapshot.
- Error text is redacted before it is shown. The Vite proxy and the Rust client do not log the bearer token.

## Commands and files

- `run_command` and `stream_command` check the allowlist in the webview and again in Rust before `sh -c` / `cmd /C`. Metacharacters (`;`, `|`, `&`, backticks, `$(`, redirection) are rejected. One exact stdio demo command is allowlisted because it chains `echo`, `read`, and `printf`.
- `bash` tool calls use that same allowlist, after you approve them.
- File tools run as you. A `reads` or `writes` edge limits a tool node to the bound path. There is no hidden quota on output size beyond a UI cap (long stdio lines and command output are truncated so the window does not try to render megabytes).
- The Tauri capability grants this app's own commands. The shell plugin is initialized and is not granted execute. Content Security Policy on the packaged window does not allow the webview to connect to arbitrary hosts. xAI is called from Rust.

## Crash behavior

Release builds abort on panic, so destructors do not run. A panic hook kills stdio children first. Leaving the app also kills them. Project snapshots and text writes go to a temporary file and then rename.

There is no crash telemetry.

## Reporting

Open a GitHub issue, or a private advisory if the report includes a way to steal a key or escape the allowlist. Do not include a live key in the report.
