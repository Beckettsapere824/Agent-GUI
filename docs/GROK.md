# Grok in Agent OS

Grok is one agent runtime on the graph. It is not a chat product, not a hosted bot, and not an official xAI integration.

The app launches and CI passes with no API key. A turn calls the network only after you run it with a key and a model id.

## Why this shape

Agent OS already treats a session as a stream of events that light graph nodes. The transports are `demo`, `file-tail`, and `stdio` (`src/agent/runtime.ts`). Grok is a fourth transport, `grok`, on the same `AgentRuntime` and the same session chips.

That keeps Grok as **one node among several**:

- The Grok profile (`src/domain/grokProfile.ts`) places a Grok agent next to a Local Agent. The local agent is still observed with demo, file-tail, or stdio.
- Runtime shows the target before you run: the selected agent, else the node marked `runtime: "grok"`, else the first agent.
- Events carry that node id, so the existing activity highlighter lights it.
- The turn does **not** execute graph tools, edit files, or run shell. If the model emits a tool call, the event list says so and stops there.

A bolted-on chat panel would ignore the graph. A full tool loop would pretend this shell is an agent harness it is not. stdio and file-tail stay the way to watch some other process, including anything you run yourself. They are not a Grok client.

## What is not wired

| Idea | In this repo |
| --- | --- |
| xAI Responses API, one turn, optional key | Yes. `src/agent/grok/` |
| Chat Completions (`/v1/chat/completions`) | No. Legacy endpoint. Docs say new integrations should use Responses. |
| Grok Bot, webhooks, Slack/Teams | No. `.grok/` is the operating-harness notes, not a bot manifest. |
| Grok Build / a cloud build workspace | No hook, no token, no remote session. |
| Multi-provider SDK | No. |
| Tool execution from the graph | No. |

## Try it

```bash
npm install
npm run dev
```

1. Press `3` (Runtime). Read the Grok bar.
2. Click **Run turn** with an empty key. You should get an error event and no network call. The rest of the shell still works (demo, graph edits, other windows).
3. To send a real turn, create a key in the [Grok console](https://console.x.ai/) and either:
   - copy `.env.example` to `.env.local` and set `VITE_XAI_API_KEY`, then restart `npm run dev` (Vite inlines `VITE_*` at startup), or
   - paste the key into the bar. "Remember on this machine" stores it in `localStorage` under `agent-os.grok.v1` only.
4. Copy a current **model id** from the console into the model field. Examples in the xAI docs (such as `grok-4.7` in the streaming guide) go stale. This UI starts empty so it does not keep calling a retired id.
5. On the graph, choose the **Grok** profile, or select an agent node and set Runtime to `grok` in the inspector. Confirm the target line, type a prompt, **Run turn**.

Stop cancels the in-flight fetch. The key is not printed in the event list. A `401` or an unknown model is shown as an error event with the secret redacted.

`npm run tauri:dev` uses the same renderer, so the same bar works in the desktop shell. Packaged-app hardening is still CP23 and is out of scope for this adapter.

## Request

Base URL: `https://api.x.ai/v1`  
Auth: `Authorization: Bearer $XAI_API_KEY`  
Method: `POST /v1/responses` with `stream: true` and `store: false`.

`store: false` asks the API not to retain the response. xAI's default is to store responses for 30 days. If the call fails, Agent OS does not retry with storage turned on.

The system text names this node and any sibling agents, and tells the model it has no tools. The user text is the prompt from the bar.

Streaming events we surface:

| SSE `type` | Runtime event |
| --- | --- |
| `response.reasoning_summary_text.delta` | `think` / reasoning, on the target node |
| `response.output_text.delta` | `think` / Grok |
| tool or function-call item | `tool`, not executed |
| `response.failed` or a non-2xx body | `error` |
| `response.completed` | `think` / Done |

Deltas are coalesced so the event list is not one row per token.

Official references:

- [API overview — base URL and bearer auth](https://docs.x.ai/developers/rest-api-reference/inference)
- [Responses API](https://docs.x.ai/developers/rest-api-reference/inference/responses)
- [Streaming](https://docs.x.ai/developers/model-capabilities/text/streaming)
- [Why Responses instead of Chat Completions](https://docs.x.ai/developers/model-capabilities/text/comparison)

The browser is allowed to call `api.x.ai` directly (`Access-Control-Allow-Origin: *` as of December 2026). No dev-server proxy is required.

## Code map

| Path | Role |
| --- | --- |
| `src/agent/grok/config.ts` | Key and model resolution. Never throws on a missing key. |
| `src/agent/grok/client.ts` | `fetch` to `/responses`. |
| `src/agent/grok/protocol.ts` | SSE parse and event mapping. `npm run check:grok` locks the sample. |
| `src/agent/grok/session.ts` | `AgentSessionHandle` for transport `grok`. |
| `src/agent/grok/target.ts` | Which graph node the turn lights, and the system text. |
| `src/domain/grokProfile.ts` | Graph + harness with Grok beside a local agent. |
| `src/runtime/GrokAttach.tsx` | The Runtime bar. |

## Failure behavior

| Situation | What you see |
| --- | --- |
| No key | Amber note on the bar. Run emits an error event. No `fetch`. |
| No model id | Error event. No `fetch`. |
| Bad key or unknown model | Error event with status text. Secret stripped if it echoed. |
| Network down | Error event. Shell stays open. |
| Stop | Fetch aborted. No error row for the abort. |
