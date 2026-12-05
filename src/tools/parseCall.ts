import { coerceArgs } from "./names";
import type { ToolCall } from "./types";

function tryJson(s: string): unknown {
  try {
    return JSON.parse(s) as unknown;
  } catch {
    return null;
  }
}

/**
 * A single stdout line that proposes a tool call.
 * Transcript rows (`kind` + `label`) are not proposals — demo replay must stay inert.
 */
export function parseToolCallLine(line: string): ToolCall | null {
  const trimmed = line.trim();
  if (!trimmed) return null;
  let value = tryJson(trimmed);
  if (value == null && trimmed.length >= 2 && trimmed.startsWith("'") && trimmed.endsWith("'")) {
    value = tryJson(trimmed.slice(1, -1));
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const o = value as Record<string, unknown>;
  const type = typeof o.type === "string" ? o.type : "";
  const typed = type === "tool_call" || type === "tool_use" || type === "function_call";
  const nameRaw = o.name ?? o.tool_name ?? o.tool;
  if (typeof nameRaw !== "string" || !nameRaw.trim()) return null;
  const hasArgs = "arguments" in o || "input" in o || "args" in o;
  if (!typed && !hasArgs) return null;
  if (
    !typed &&
    (typeof o.kind === "string" || typeof o.label === "string") &&
    !hasArgs
  ) {
    return null;
  }
  const args = coerceArgs(o.arguments ?? o.input ?? o.args ?? {});
  let callId: string | undefined;
  if (typeof o.call_id === "string" && o.call_id) callId = o.call_id;
  else if (typeof o.id === "string" && o.id && !o.id.startsWith("fc_")) callId = o.id;
  return { name: nameRaw.trim(), arguments: args, callId };
}
