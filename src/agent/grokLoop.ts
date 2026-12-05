import { useGraphStore } from "../store/graphStore";
import type { NormalizedEvent } from "../runtime/transcript";
import { approveAndRun } from "../tools/gate";
import { useGrokConfig } from "./credentials";
import {
  GROK_TOOL_DEFS,
  appendToolResults,
  buildGrokInstructions,
  chooseTextGrokModel,
  parseGrokResponse,
  toolCallFromGrok,
} from "./grokProtocol";
import { xaiRequest } from "./xaiClient";

const MAX_ROUNDS = 6;

function agentNodeId(): string | undefined {
  return useGraphStore.getState().graph.nodes.find((n) => n.kind === "agent")?.id;
}

const MISSING_KEY = [
  "XAI_API_KEY is empty, so this loop did not call api.x.ai.",
  "Demo and the scripted loop still run without a key.",
  "Type a key into the Runtime panel to opt in. It stays in memory for this tab and is not written to the repo.",
  "This is a minimal Responses API client, not an official xAI integration.",
].join(" ");

/**
 * Multi-turn tool loop against POST /v1/responses.
 * Each function_call waits for approval. Reject stops without executing.
 * Tool results go back through the same executor as a selected tool node.
 */
export async function runGrokLoop(opts: {
  sessionId: string;
  prompt: string;
  signal: AbortSignal;
  onEvents: (events: NormalizedEvent[]) => void;
}): Promise<"done" | "rejected" | "cancelled" | "error"> {
  const key = useGrokConfig.getState().apiKey.trim();
  if (!key) {
    opts.onEvents([{ kind: "error", label: "no API key", detail: MISSING_KEY, nodeId: agentNodeId() }]);
    return "error";
  }

  let model = useGrokConfig.getState().model.trim();
  if (!model) {
    const listed = await xaiRequest("/models", key, undefined, opts.signal);
    if (opts.signal.aborted) return "cancelled";
    if (listed.status !== 200) {
      opts.onEvents([
        {
          kind: "error",
          label: "models",
          detail: `GET /v1/models returned HTTP ${listed.status}. Set a model id or check the key. ${listed.text.slice(0, 240)}`,
          nodeId: agentNodeId(),
        },
      ]);
      return "error";
    }
    let payload: unknown = null;
    try {
      payload = JSON.parse(listed.text) as unknown;
    } catch {
      payload = null;
    }
    const choice = chooseTextGrokModel(payload);
    if (!choice.model) {
      opts.onEvents([
        {
          kind: "error",
          label: "models",
          detail: choice.error ?? "Could not choose a model",
          nodeId: agentNodeId(),
        },
      ]);
      return "error";
    }
    model = choice.model;
    opts.onEvents([
      {
        kind: "think",
        label: `model ${model}`,
        detail: "Chosen from GET /v1/models because the model field was empty",
        nodeId: agentNodeId(),
      },
    ]);
  }

  let input: unknown[] = [
    { role: "system", content: buildGrokInstructions(useGraphStore.getState().graph) },
    { role: "user", content: opts.prompt.trim() || "Read the bound files and summarize them." },
  ];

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
      opts.signal
    );
    if (opts.signal.aborted) return "cancelled";
    const parsed = parseGrokResponse(response.text);
    if (response.status !== 200 || !parsed.ok) {
      opts.onEvents([
        {
          kind: "error",
          label: "grok",
          detail: `POST /v1/responses HTTP ${response.status}. ${parsed.error ?? response.text.slice(0, 280)}`,
          nodeId: agentNodeId(),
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
          nodeId: agentNodeId(),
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
            nodeId: agentNodeId(),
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
            nodeId: agentNodeId(),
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
      nodeId: agentNodeId(),
    },
  ]);
  return "done";
}
