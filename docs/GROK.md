# Grok in AgentPanel

Grok is one agent runtime on the graph. It is not a chat product, not a hosted bot, and not an official xAI integration.

The app launches and CI passes with no API key. A loop calls the network only after you run it with a key and a model id.

## Why this shape

AgentPanel treats a session as a stream of events that light graph nodes. The transports are `demo`, `file-tail`, `stdio`, `scripted`, `handoff`, and `grok` (`src/agent/runtime.ts`).

Grok stays **one node among several**:

- The Grok profile (`src/domain/grokProfile.ts`) places a Grok agent next to a Local Agent. The local agent is still observed with demo, file-tail, or stdio.
- Runtime shows the target before you run: the selected agent, else the node marked `runtime: "grok"`, else the first agent.
- Events carry that node id, so the activity highlighter lights it.
- A missing key or a missing model id emits an error and does not `fetch`.

When a key and a model id are set, the session is a short multi-turn loop (at most 6 rounds). The model may call `read_file`, `write_file`, and `bash`. Each call opens the same approval dialog as the scripted loop, a handoff, and a stdio `tool_call` line. Reject stops the loop and does not run the tool. Approve uses the same executor as a selected tool node, then sends the result back as `function_call_output` on that call's `call_id`.

A handoff between two graph agents is a local action. It does not call xAI.

Bash still has to pass the shell allowlist. A `reads` or `writes` edge limits the path to the bound file.

This is not a production agent. The round cap is a guard, not a measured product limit. Each round also caps `max_output_tokens` at 4096 so one call cannot stream without bound. That number is this app's cap, not an API maximum. If xAI marks the response `incomplete` or `failed`, the partial tool call is not run.

## Keys

| Where you are | Where the key comes from |
| --- | --- |
| `npm run dev` | `VITE_XAI_API_KEY` in `.env.local`, a pasted key, or "remember on this machine" (`localStorage`, key `agent-os.grok.v1`) |
| Packaged app or `npm run tauri:dev` | Pasted key, remembered key, process `XAI_API_KEY`, or the first non-comment line of `~/.agent-os/xai_api_key` |

`VITE_XAI_API_KEY` is not read in a production bundle, so `tauri build` does not embed it. The desktop command tells the UI that a process or file key exists. It does not copy that secret into the page.

Nothing is written into the git tree or a project snapshot.

## Request

Base URL: `https://api.x.ai/v1`  
Auth: `Authorization: Bearer $XAI_API_KEY`  
Method: `POST /v1/responses` with `store: false`, `stream: true`, `parallel_tool_calls: false`, and the three tools above.

`store: false` asks the API not to retain the response. xAI's default is to store responses for 30 days. The follow-up round replays the output items and `function_call_output`. It does not send `previous_response_id`, because that continues a response the server kept.

`stream: true` matches the current Responses streaming guide. Text and reasoning-summary deltas are shown as they arrive. The streaming guide says `response.completed` carries the complete response, so tool calls are taken from that object when it includes `output`. xAI's function-calling guide says a streamed function call arrives whole in one chunk, not as argument deltas. `response.output_item.done` is the fallback when the completed payload omits `output`.

The model id is whatever you paste from the Grok console, or whatever **Models** selects from `GET /v1/models` (a text id whose name contains `grok` and is not an image, video, or audio model). This repo does not pin one. Docs examples such as `grok-4.7` go stale.

Each round gives up after 10 minutes. xAI's own samples use a longer timeout for reasoning models. **Stop** cancels sooner. On the desktop host, cancel is checked while the body is read; a socket that never sends a byte still ends at the round limit. AgentPanel does not retry a failed call, including HTTP 429. A `Retry-After` header is shown and then left alone.

### Which process talks to api.x.ai

| Host | Path |
| --- | --- |
| `npm run dev` | The page tries `/__agent-os/xai` first. The Vite server forwards `/v1/models` and `/v1/responses` only, streams the body, and does not log the bearer token. If that route is missing, the page calls `https://api.x.ai/v1` directly. |
| `npm run tauri:dev` and the packaged app | A Rust command calls `https://api.x.ai`. The webview does not request `/__agent-os/xai`. That route is not in the packaged window, and a relative POST there was the CORS / index.html failure. |
| `vite preview` / static files | Direct browser `fetch`. If the browser blocks it, use the desktop build. |

A failure is an error event, not a successful turn. The shell stays open.

## Code map

| Path | Role |
| --- | --- |
| `src/agent/grok/config.ts` | Key and model resolution. Never throws on a missing key. |
| `src/agent/grok/session.ts` | `AgentSessionHandle` for transport `grok`. Guards, then the loop. |
| `src/agent/grokLoop.ts` | Multi-turn tool loop and approval. |
| `src/agent/grokProtocol.ts` | JSON and SSE reduction. Incomplete or failed responses yield no calls. |
| `src/agent/xaiClient.ts` | Chooses Vite proxy, Rust command, or direct fetch. |
| `src/agent/xaiTransport.ts` | Pure transport and HTTP error text. |
| `src/agent/grok/models.ts` | `GET /v1/models` when a key exists. |
| `src-tauri/src/xai.rs` | Packaged HTTP client. Fixed host. No network in the unit tests. |
| `src/agent/grok/protocol.ts` | SSE sample locked by `npm run check:grok`. |
| `src/agent/grok/client.ts` | Older one-shot helper. The live loop does not use it. |
| `src/tools/` | `read_file`, `write_file`, `bash`, and the approval gate. |
| `src/domain/grokProfile.ts` | Graph + harness with Grok beside a local agent. |
| `src/runtime/GrokAttach.tsx` | The Runtime bar. |

## Failure behavior

| Situation | What you see |
| --- | --- |
| No key | Amber note on the bar. Run emits an error event. No `fetch`. |
| No model id | Error event. No `fetch`. |
| Bad key or unknown model | Error event with status text. Secret stripped if it echoed. |
| HTTP 429 | Error event with `Retry-After` when present. No automatic retry. |
| `response.incomplete` or `response.failed` | Error event. Tool calls in that body are not run. |
| Tool call | Approval dialog. Reject stops the loop. |
| Network down or round timeout | Error event. Shell stays open. |
| Stop | The request is aborted. No extra error row for the abort. |

Official references, which win if they disagree with this page:

- [API overview](https://docs.x.ai/developers/rest-api-reference/inference)
- [Responses API](https://docs.x.ai/developers/rest-api-reference/inference/responses)
- [Streaming](https://docs.x.ai/developers/model-capabilities/text/streaming)
- [Function calling](https://docs.x.ai/developers/tools/function-calling)
- [Generate text, including `store: false`](https://docs.x.ai/developers/model-capabilities/text/generate-text)
- [Why Responses instead of Chat Completions](https://docs.x.ai/developers/model-capabilities/text/comparison)

Checked against those pages in December 2026. Chat Completions is the legacy endpoint. This app does not call it.

There is no Grok Bot webhook and no Grok Build cloud hook in this repository. MCP is not a tool bus here. The three graph tools are defined inline on the Responses request. A later cut can move tools onto MCP without turning this shell into a hosted runtime.
