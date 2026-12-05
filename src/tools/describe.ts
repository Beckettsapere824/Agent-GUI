import { checkCommand } from "../platform/allowlist";
import type { DomainGraph } from "../domain/types";
import { planToolCall } from "./plan";
import type { ToolCall } from "./types";

export interface CallPreview {
  summary: string;
  allowNote: string;
}

/** Human-readable preview for the approval dialog. Does not run the tool. */
export function describeCall(call: ToolCall, graph: DomainGraph): CallPreview {
  const plan = planToolCall(call, graph);
  if (!plan.ok) {
    return { summary: plan.reason, allowNote: "This call would be refused. Nothing would be read or written." };
  }
  if (plan.tool === "bash") {
    const gate = checkCommand(plan.command);
    return {
      summary: `bash: ${plan.command}`,
      allowNote: gate.ok
        ? "Allowlist accepts this command. The platform still checks it again at execution."
        : `Allowlist will refuse this command (${gate.reason}). Approving still will not run it.`,
    };
  }
  if (plan.tool === "read_file") {
    return {
      summary: `read_file ${plan.path} (${plan.note})`,
      allowNote: "Reads through the workspace filesystem port. No shell.",
    };
  }
  return {
    summary: `write_file ${plan.path} · ${plan.content.length} chars (${plan.note})`,
    allowNote: "Writes, then reads the file back and checks the bytes match.",
  };
}
