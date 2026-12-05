import { getPlatform } from "../platform";
import { useGraphStore } from "../store/graphStore";
import { useWorkspaceStore } from "../store/workspaceStore";
import { requestApproval, type ApprovalDecision } from "../agent/approval";
import { describeCall } from "./describe";
import { executeToolCall } from "./execute";
import { publishExecution } from "./publish";
import type { ToolCall, ToolExecution, ToolIo } from "./types";

async function platformIo(): Promise<ToolIo> {
  const p = await getPlatform();
  return {
    readTextFile: (path) => p.readTextFile(path),
    writeTextFile: (path, content) => p.writeTextFile(path, content),
    runCommand: (cmd, cwd) => p.runCommand(cmd, cwd),
  };
}

export interface GateResult {
  decision: ApprovalDecision;
  execution?: ToolExecution;
}

/**
 * Model and stdio proposals share this gate with the inspector's executor.
 * Reject and cancel return before any I/O.
 */
export async function approveAndRun(
  call: ToolCall,
  sessionId: string,
  source: string,
  signal?: AbortSignal
): Promise<GateResult> {
  const preview = describeCall(call, useGraphStore.getState().graph);
  const decision = await requestApproval(
    { sessionId, source, call, summary: preview.summary, allowNote: preview.allowNote },
    signal
  );
  if (decision !== "approve") return { decision };
  const cwd = useWorkspaceStore.getState().root || undefined;
  const execution = await executeToolCall(call, useGraphStore.getState().graph, await platformIo(), cwd);
  publishExecution(execution, sessionId, call);
  return { decision: "approve", execution };
}
