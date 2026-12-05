import type { ToolCall } from "./types";

const LINE_CAP = 6000;

/**
 * One JSON line written to an attached process after the human approves.
 * `type` is `tool_result`, so the stdout parser does not treat it as a new proposal.
 */
export function formatToolResultLine(
  call: ToolCall,
  execution: { ok: boolean; output: string }
): string {
  const output =
    execution.output.length > LINE_CAP
      ? `${execution.output.slice(0, LINE_CAP)}\n… truncated`
      : execution.output;
  return JSON.stringify({
    type: "tool_result",
    name: call.name,
    call_id: call.callId ?? "",
    ok: execution.ok,
    output,
  });
}
