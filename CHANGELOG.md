# Changelog

This file notes user-visible changes. Versions follow the `version` field in `package.json` and `src-tauri/tauri.conf.json`. No GitHub Release has been published from this tree yet. See [docs/RELEASE.md](./docs/RELEASE.md).

## Unreleased

### Added

- Packaged desktop calls to `https://api.x.ai` go through a Rust command. They do not use the Vite `/__agent-os/xai` route, which exists only during `npm run dev`.
- Desktop key lookup: `XAI_API_KEY` in the process environment, or the first line of `~/.agent-os/xai_api_key`. A key is not baked into the production bundle from `VITE_XAI_API_KEY`.
- The shell allowlist is enforced again in the Tauri process before a command is spawned. Shell metacharacters are rejected. The stdio tool-call preset stays allowlisted as one exact command.
- Native file watch watches a file's parent (non-recursive) and falls back to polling if `notify` reports an error.
- Project and text writes use a temp file and rename. A panic hook kills stdio child processes, because release builds abort and skip destructors.
- Grok rounds use `stream: true`. `response.completed` is the final response. An incomplete or failed response does not run a tool. HTTP errors include the status and, for 429, `Retry-After`. The app does not retry.
- Runtime **Models** calls `GET /v1/models` only when a key is present and fills a text Grok id. It does not pin one in the repo.
- GitHub Actions: `npm test` on pull requests, and a desktop workflow that can upload unsigned installer artifacts. Tagging a release is documented and not done in this change.

### Unchanged

- Demo, scripted loop, and handoff still start with no API key and no network call.
- This is not an official xAI product.

## 0.1.0

The version field on `main` before this cut. Checkpoints CP0–CP22, the Grok graph runtime, and kernel slices K1–K4 (tools, approval, inspect, handoff, harness files, stdio stdin) are in that history. There was no GitHub Release for 0.1.0.
