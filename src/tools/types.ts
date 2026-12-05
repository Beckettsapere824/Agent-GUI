/** Shared tool-call shape for the inspector, stdio, and the model loop. */

export interface ToolCall {
  name: string;
  arguments: Record<string, unknown>;
  /** Responses API call_id when the call came from a model. */
  callId?: string;
}

export type ExecutableTool = "read_file" | "write_file" | "bash";

export interface ToolIo {
  readTextFile(path: string): Promise<string>;
  writeTextFile(path: string, content: string): Promise<void>;
  runCommand(
    cmd: string,
    cwd?: string
  ): Promise<{ code: number; stdout: string; stderr: string; durationMs: number }>;
}

export interface ToolEffect {
  nodeId: string;
  effect: string;
}

export interface ToolExecution {
  ok: boolean;
  /** True when the tool refused before doing the thing (unknown tool, unbound path, allowlist). */
  refused: boolean;
  tool: string;
  label: string;
  message: string;
  /** Full result returned to a model loop. Capped. */
  output: string;
  activityKind: "read" | "write" | "tool" | "error";
  nodeIds: string[];
  edgeIds: string[];
  effects: ToolEffect[];
}
