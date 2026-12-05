# GROK.md — Grok loop inside Agent OS

This page is about the optional client in Agent-GUI. It is not an official xAI integration, and the app does not claim production traffic, latency, or cost.

Two paths stay separate, matching [agent-harness `docs/GROK.md`](https://github.com/Beckettsapere824/agent-harness/blob/main/docs/GROK.md):

| Path | What this app does |
| --- | --- |
| Files (`feature_list.json`, `progress.md`) | Harness → Tasks reads and writes them. No API key. |
| `POST https://api.x.ai/v1/responses` | Runtime → Grok loop, only after you type a key |

## No key

Leave the key field empty. **Run demo** replays a transcript and does not execute tools. **Scripted loop** runs `read_file`, `write_file`, and allowlisted `bash` through the approval dialog. Neither path contacts `api.x.ai`.

## With a key

Type the key into the Runtime panel. It is held in memory for that tab. It is not written to `localStorage`, the project snapshot, or the git tree.

The loop sends `POST /v1/responses` with `store: false` and the three tools above. `parallel_tool_calls` is false. Each function call waits for Approve or Reject. Reject stops the loop and does not run the tool. Approve uses the same executor as a selected tool node, then sends `function_call_output` with that call's `call_id`.

If the model field is empty, the client calls `GET /v1/models` and picks a text Grok id from the list (it skips ids that look like image, video, or voice). Set the model field when you want a specific id. This repo does not hard-code one.

During `npm run dev` (and `tauri dev`, which loads that server), the browser talks to `/__agent-os/xai`, and the dev server forwards to `https://api.x.ai/v1`. The bearer token is not logged. A packaged window with no dev server falls back to a direct `fetch` of `api.x.ai`, which the webview may reject on CORS. That failure is shown as an error. It is not reported as a successful call.

The loop stops after 6 rounds. That cap is a guard, not a product limit we measured.

Official references, which win if they disagree with this page:

- [Quickstart](https://docs.x.ai/developers/quickstart)
- [Function calling](https://docs.x.ai/developers/tools/function-calling)
- [Responses](https://docs.x.ai/developers/rest-api-reference/inference/responses)
