import type { NormalizedEvent } from "../runtime/transcript";
import { approveAndRun } from "../tools/gate";
import { grokTurnInput } from "./grok/target";
import { GROK_TOOL_DEFS, appendToolResults, parseGrokResponse, toolCallFromGrok } from "./grokProtocol";
import { xaiRequest } from "./xaiClient";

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
    const response = await xaiRequest(
      "/responses",
      key,
      {
        model,
        input,
        tools: GROK_TOOL_DEFS,
        tool_choice: "auto",
        parallel_tool_calls: false,
        max_output_tokens: 1024,
        store: false,
      },
      opts.signal,
      opts.baseUrl
    );
    if (opts.signal.aborted) return "cancelled";
    const parsed = parseGrokResponse(response.text);
    if (response.status !== 200 || !parsed.ok) {
      opts.onEvents([
        {
          kind: "error",
          label: "grok",
          detail: `POST /v1/responses HTTP ${response.status}. ${parsed.error ?? response.text.slice(0, 280)}`,
          nodeId,
        },
      ]);
      return "error";
    }

    if (parsed.outputText) {
      opts.onEvents([
        {
          kind: "think",
          label: parsed.outputText.slice(0, 160),
          detail: parsed.outputText.slice(0, 400),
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
