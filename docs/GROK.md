# Grok in Agent OS

Grok is one agent runtime on the graph. It is not a chat product, not a hosted bot, and not an official xAI integration.

The app launches and CI passes with no API key. A loop calls the network only after you run it with a key and a model id.

## Why this shape

Agent OS treats a session as a stream of events that light graph nodes. The transports are `demo`, `file-tail`, `stdio`, `scripted`, and `grok` (`src/agent/runtime.ts`).

Grok stays **one node among several**:

- The Grok profile (`src/domain/grokProfile.ts`) places a Grok agent next to a Local Agent. The local agent is still observed with demo, file-tail, or stdio.
- Runtime shows the target before you run: the selected agent, else the node marked `runtime: "grok"`, else the first agent.
- Events carry that node id, so the activity highlighter lights it.
- A missing key or a missing model id emits an error and does not `fetch`.

When a key and a model id are set, the session is a short multi-turn loop (at most 6 rounds). The model may call `read_file`, `write_file`, and `bash`. Each call opens the same approval dialog as the scripted loop, a handoff, and a stdio `tool_call` line. Reject stops the loop and does not run the tool. Approve uses the same executor as a selected tool node, then sends the result back as `function_call_output` on that call's `call_id`.

A handoff between two graph agents is a local action. It does not call xAI.

Bash still has to pass the existing shell allowlist. A `reads` or `writes` edge limits the path to the bound file.

This is not a production agent. The round cap is a guard, not a measured product limit.

## Request

Base URL: `https://api.x.ai/v1`  
Auth: `Authorization: Bearer $XAI_API_KEY`  
Method: `POST /v1/responses` with `store: false`, `parallel_tool_calls: false`, and the three tools above.

`store: false` asks the API not to retain the response. xAI's default is to store responses for 30 days. If the call fails, Agent OS does not retry with storage turned on.

The model id is whatever you paste from the Grok console. This repo does not pin one.

During `npm run dev`, the browser tries `/__agent-os/xai` first (the Vite server forwards to `api.x.ai` and does not log the bearer token). If that route is absent, it calls `api.x.ai` directly. A failure is an error event, not a successful turn.

The key can come from `VITE_XAI_API_KEY`, a key you paste for the run, or a key you explicitly ask the bar to remember on this machine (`localStorage`). It is not written into the git tree or a project snapshot.

## Code map

| Path | Role |
| --- | --- |
| `src/agent/grok/config.ts` | Key and model resolution. Never throws on a missing key. |
| `src/agent/grok/session.ts` | `AgentSessionHandle` for transport `grok`. Guards, then the loop. |
| `src/agent/grokLoop.ts` | Multi-turn tool loop and approval. |
| `src/agent/grok/target.ts` | Which graph node the loop lights, and the system text. |
| `src/agent/grok/protocol.ts` | SSE parse used by `npm run check:grok`. The live loop uses the JSON response body. |
| `src/agent/grok/client.ts` | Streaming `fetch` helper. The live loop does not use it. |
| `src/tools/` | `read_file`, `write_file`, `bash`, and the approval gate. |
| `src/domain/grokProfile.ts` | Graph + harness with Grok beside a local agent. |
| `src/runtime/GrokAttach.tsx` | The Runtime bar. |

## Failure behavior

| Situation | What you see |
| --- | --- |
| No key | Amber note on the bar. Run emits an error event. No `fetch`. |
| No model id | Error event. No `fetch`. |
| Bad key or unknown model | Error event with status text. Secret stripped if it echoed. |
| Tool call | Approval dialog. Reject stops the loop. |
| Network down | Error event. Shell stays open. |
| Stop | The request is aborted. No extra error row for the abort. |

Official references, which win if they disagree with this page:

- [API overview](https://docs.x.ai/developers/rest-api-reference/inference)
- [Responses API](https://docs.x.ai/developers/rest-api-reference/inference/responses)
- [Function calling](https://docs.x.ai/developers/tools/function-calling)
- [Why Responses instead of Chat Completions](https://docs.x.ai/developers/model-capabilities/text/comparison)

There is no Grok Bot webhook and no Grok Build cloud hook in this repository.
