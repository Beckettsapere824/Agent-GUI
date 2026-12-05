import type { NormalizedEvent } from "../runtime/transcript";
import { approveAndRun } from "../tools/gate";
import type { ToolCall } from "../tools/types";
import { useGraphStore } from "../store/graphStore";

export interface ScriptStep {
  think: string;
  call?: ToolCall;
}

/** Fixed multi-step loop used when there is no API key. It still executes real tools. */
export const SCRIPTED_KERNEL_STEPS: ScriptStep[] = [
  {
    think: "Read the file bound to read_file",
    call: { name: "read_file", arguments: { path: "Cargo.toml" } },
  },
  {
    think: "Run an allowlisted check",
    call: { name: "bash", arguments: { command: "cargo check" } },
  },
  {
    think: "Write the file bound to write_file",
    call: {
      name: "write_file",
      arguments: {
        path: "src/main.rs",
        content: 'fn main() {\n    println!("hello agent os");\n    // written by scripted loop\n}\n',
      },
    },
  },
  { think: "Scripted loop finished. No model was called." },
];

function agentNodeId(): string | undefined {
  return useGraphStore.getState().graph.nodes.find((n) => n.kind === "agent")?.id;
}

export async function runScriptedLoop(opts: {
  sessionId: string;
  signal: AbortSignal;
  steps?: ScriptStep[];
  onEvents: (events: NormalizedEvent[]) => void;
  /** Test double. Production uses the approval gate. */
  runCall?: (call: ToolCall) => Promise<"ran" | "rejected" | "cancelled">;
}): Promise<"done" | "rejected" | "cancelled"> {
  const steps = opts.steps ?? SCRIPTED_KERNEL_STEPS;
  for (const step of steps) {
    if (opts.signal.aborted) return "cancelled";
    opts.onEvents([
      {
        kind: "think",
        label: step.think,
        nodeId: agentNodeId(),
        step: { input: step.think, output: "", targetNodeId: agentNodeId() },
      },
    ]);
    if (!step.call) continue;
    let outcome: "ran" | "rejected" | "cancelled";
    if (opts.runCall) {
      outcome = await opts.runCall(step.call);
    } else {
      const gated = await approveAndRun(step.call, opts.sessionId, "scripted loop", opts.signal);
      outcome = gated.decision === "approve" ? "ran" : gated.decision === "reject" ? "rejected" : "cancelled";
    }
    if (outcome === "cancelled") return "cancelled";
    if (outcome === "rejected") {
      opts.onEvents([
        {
          kind: "error",
          label: "rejected",
          detail: "Human rejected the tool call. Loop stopped. The tool did not run.",
          nodeId: agentNodeId(),
          step: {
            input: JSON.stringify(step.call ?? {}, null, 2),
            output: "Human rejected the tool call. Loop stopped. The tool did not run.",
            targetNodeId: agentNodeId(),
          },
        },
      ]);
      return "rejected";
    }
  }
  return "done";
}
