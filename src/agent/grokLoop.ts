import type { NormalizedEvent } from "../runtime/transcript";
import { approveAndRun } from "../tools/gate";
import { grokTurnInput } from "./grok/target";
import { appendToolResults, grokResponsesBody, parseXaiPayload, toolCallFromGrok } from "./grokProtocol";
import { explainXaiResult, xaiRequest } from "./xaiClient";

const MAX_ROUNDS = 6;

/**
 * Multi-turn tool loop against POST /v1/responses.
 * The caller has already checked that a key and a model id are present.
 * Each function_call waits for approval. Reject stops without executing.
 * Tool results go back through the same executor as a selected tool node.
 */
export async function runGrokLoop(opts: {
  sessionId: string;
  prompt: string;
  signal: AbortSignal;
  apiKey: string;
  /** When true, the desktop host reads XAI_API_KEY or ~/.agent-os/xai_api_key. `apiKey` may be empty. */
  useHostKey?: boolean;
  model: string;
  baseUrl: string;
  nodeId?: string;
  onEvents: (events: NormalizedEvent[]) => void;
}): Promise<"done" | "rejected" | "cancelled" | "error"> {
  const nodeId = opts.nodeId;
  const key = opts.apiKey;
  const model = opts.model;

  let input: unknown[] = grokTurnInput(opts.prompt.trim(), nodeId);

  for (let round = 0; round < MAX_ROUNDS; round++) {
    if (opts.signal.aborted) return "cancelled";
    let textBuf = "";
    let reasonBuf = "";
    let streamedAll = "";
    let timer: ReturnType<typeof setTimeout> | null = null;
    const flush = () => {
      if (opts.signal.aborted) return;
      const batch: NormalizedEvent[] = [];
      if (reasonBuf) {
        batch.push({ kind: "think", label: "reasoning", detail: reasonBuf.slice(0, 400), nodeId });
        reasonBuf = "";
      }
      if (textBuf) {
        const piece = textBuf;
        textBuf = "";
        batch.push({ kind: "think", label: piece.slice(0, 160), detail: piece.slice(0, 400), nodeId });
      }
      if (batch.length) opts.onEvents(batch);
    };
    const schedule = () => {
      if (timer != null) return;
      timer = setTimeout(() => {
        timer = null;
        flush();
      }, 320);
    };
    let response;
    try {
      response = await xaiRequest(
        "/responses",
        key,
        grokResponsesBody(model, input),
        opts.signal,
        opts.baseUrl,
        {
          useHostKey: opts.useHostKey,
          onText: (chunk) => {
            textBuf += chunk;
            streamedAll += chunk;
            schedule();
          },
          onReasoning: (chunk) => {
            reasonBuf += chunk;
            schedule();
          },
        }
      );
    } catch (e) {
      if (timer != null) clearTimeout(timer);
      if (opts.signal.aborted || (e instanceof Error && e.name === "AbortError")) return "cancelled";
      opts.onEvents([
        {
          kind: "error",
          label: "grok",
          detail: e instanceof Error ? e.message : "The xAI call failed. The key was not logged.",
          nodeId,
        },
      ]);
      return "error";
    }
    if (timer != null) clearTimeout(timer);
    const streamed = streamedAll.trim();
    flush();
    if (opts.signal.aborted) return "cancelled";
    const httpError = explainXaiResult(response, key);
    const parsed = parseXaiPayload(response.text, response.contentType);
    if (httpError || !parsed.ok) {
      opts.onEvents([
        {
          kind: "error",
          label: "grok",
          detail: httpError ?? parsed.error ?? "POST /v1/responses failed.",
          nodeId,
        },
      ]);
      return "error";
    }

    const finalText = parsed.outputText.trim();
    if (finalText && (!streamed || !finalText.startsWith(streamed))) {
      opts.onEvents([
        {
          kind: "think",
          label: finalText.slice(0, 160),
          detail: finalText.slice(0, 400),
          nodeId,
        },
      ]);
    }

    if (parsed.calls.length === 0) return "done";

    const results: { callId: string; output: string }[] = [];
    for (const call of parsed.calls) {
      if (opts.signal.aborted) return "cancelled";
      if (!call.callId || call.callId.startsWith("missing-call-id")) {
        opts.onEvents([
          {
            kind: "error",
            label: "grok",
            detail: "Function call had no call_id. Stopped instead of sending an empty id back.",
            nodeId,
          },
        ]);
        return "error";
      }
      const gated = await approveAndRun(toolCallFromGrok(call), opts.sessionId, "grok", opts.signal);
      if (gated.decision === "cancel") return "cancelled";
      if (gated.decision === "reject") {
        opts.onEvents([
          {
            kind: "error",
            label: "rejected",
            detail: "Human rejected the tool call. Loop stopped. The tool did not run.",
            nodeId,
            step: {
              input: JSON.stringify({ name: call.name, arguments: call.arguments }, null, 2),
              output: "Human rejected the tool call. Loop stopped. The tool did not run.",
              targetNodeId: nodeId,
            },
          },
        ]);
        return "rejected";
      }
      results.push({
        callId: call.callId,
        output: gated.execution?.output ?? "(no output)",
      });
    }

    input = appendToolResults(input, parsed.outputItems, results);
  }

  opts.onEvents([
    {
      kind: "think",
      label: `Stopped after ${MAX_ROUNDS} rounds`,
      detail: "Round cap for this minimal loop. Not a production agent.",
      nodeId,
    },
  ]);
  return "done";
}
