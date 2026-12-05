import type { DomainGraph } from "../domain/types";
import { fileBindings, findToolNode } from "../tools/bindings";
import type { ToolCall } from "../tools/types";

/** Tools the model may call. Same three the graph executes. */
export const GROK_TOOL_DEFS = [
  {
    type: "function",
    name: "read_file",
    description:
      "Read a UTF-8 text file. If the read_file node has reads edges, path must be one of those files.",
    parameters: {
      type: "object",
      properties: { path: { type: "string", description: "Relative workspace path" } },
      required: ["path"],
      additionalProperties: false,
    },
  },
  {
    type: "function",
    name: "write_file",
    description:
      "Write a UTF-8 text file, then read it back. If the write_file node has writes edges, path must be one of those files.",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string" },
        content: { type: "string" },
      },
      required: ["path", "content"],
      additionalProperties: false,
    },
  },
  {
    type: "function",
    name: "bash",
    description:
      "Run one allowlisted shell command (pwd, ls, echo, git status/log/diff/branch, cargo check/test/build, version checks). Other commands are refused.",
    parameters: {
      type: "object",
      properties: { command: { type: "string" } },
      required: ["command"],
      additionalProperties: false,
    },
  },
] as const;

export function bindingSummary(graph: DomainGraph): string {
  const lines: string[] = [];
  for (const tool of ["read_file", "write_file", "bash"] as const) {
    const node = findToolNode(graph, tool);
    if (!node) {
      lines.push(`${tool}: no graph node`);
      continue;
    }
    if (tool === "bash") {
      lines.push(`bash node ${node.id}`);
      continue;
    }
    const kind = tool === "read_file" ? "reads" : "writes";
    const bound = fileBindings(graph, node.id, kind).map((b) => b.path);
    lines.push(`${tool} node ${node.id} ${kind}: ${bound.length ? bound.join(", ") : "(none — pass a relative path)"}`);
  }
  return lines.join("\n");
}

export function buildGrokInstructions(graph: DomainGraph): string {
  return [
    "You are a local tool loop inside Agent OS, a desktop shell on this machine.",
    "You are not an official xAI integration and you are not a hosted coding agent.",
    "Act only through read_file, write_file, and bash. Bash must match the allowlist or the app refuses it.",
    "When a tool result says refused, do not pretend it ran. Pick an allowed command or stop.",
    "When the task is finished, reply in a short sentence and do not call a tool.",
    "Bound tools right now:",
    bindingSummary(graph),
  ].join("\n");
}

export interface GrokFunctionCall {
  callId: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface ParsedGrokResponse {
  ok: boolean;
  error?: string;
  responseId?: string;
  outputText: string;
  calls: GrokFunctionCall[];
  /** Raw output items to replay on the next request. */
  outputItems: unknown[];
}

function asRecord(v: unknown): Record<string, unknown> | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  return v as Record<string, unknown>;
}

function textFromContent(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  const parts: string[] = [];
  for (const part of content) {
    if (typeof part === "string") parts.push(part);
    else if (part && typeof part === "object" && "text" in part && typeof (part as { text: unknown }).text === "string") {
      parts.push((part as { text: string }).text);
    }
  }
  return parts.join("\n");
}

function parseArgs(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === "object" && !Array.isArray(raw)) return raw as Record<string, unknown>;
  if (typeof raw === "string" && raw.trim()) {
    try {
      const v = JSON.parse(raw) as unknown;
      if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  return {};
}

/** Parse a Responses API body. Does not throw. */
export function parseGrokResponse(text: string): ParsedGrokResponse {
  const empty: ParsedGrokResponse = { ok: false, outputText: "", calls: [], outputItems: [] };
  let value: unknown;
  try {
    value = JSON.parse(text) as unknown;
  } catch {
    return { ...empty, error: "Response was not JSON" };
  }
  const body = asRecord(value);
  if (!body) return { ...empty, error: "Response JSON was not an object" };
  if (body.error != null) {
    const err = body.error;
    const message =
      typeof err === "string"
        ? err
        : (asRecord(err)?.message as string | undefined) || JSON.stringify(err);
    return { ...empty, error: message };
  }

  const outputItems = Array.isArray(body.output) ? body.output : [];
  const calls: GrokFunctionCall[] = [];
  const texts: string[] = [];
  if (typeof body.output_text === "string" && body.output_text.trim()) texts.push(body.output_text);

  outputItems.forEach((item, index) => {
    const rec = asRecord(item);
    if (!rec) return;
    if (rec.type === "function_call") {
      const callId = typeof rec.call_id === "string" ? rec.call_id : "";
      const name = typeof rec.name === "string" ? rec.name : "";
      if (!name) return;
      calls.push({
        callId: callId || `missing-call-id-${index}`,
        name,
        arguments: parseArgs(rec.arguments),
      });
      return;
    }
    if (rec.type === "message" || rec.type === "output_text") {
      const t = textFromContent(rec.content ?? rec.text);
      if (t.trim()) texts.push(t);
    }
  });

  return {
    ok: true,
    responseId: typeof body.id === "string" ? body.id : undefined,
    outputText: texts.join("\n").trim(),
    calls,
    outputItems,
  };
}

export function toolCallFromGrok(call: GrokFunctionCall): ToolCall {
  return { name: call.name, arguments: call.arguments, callId: call.callId };
}

export function appendToolResults(
  input: unknown[],
  outputItems: unknown[],
  results: { callId: string; output: string }[]
): unknown[] {
  return [
    ...input,
    ...outputItems,
    ...results.map((r) => ({
      type: "function_call_output",
      call_id: r.callId,
      output: r.output,
    })),
  ];
}

export interface ModelListChoice {
  model?: string;
  error?: string;
}

export function chooseTextGrokModel(payload: unknown): ModelListChoice {
  const body = asRecord(payload);
  const data = body ? body.data ?? body.models : payload;
  if (!Array.isArray(data)) return { error: "GET /v1/models did not return a list" };
  const ids: string[] = [];
  for (const item of data) {
    if (typeof item === "string" && item) ids.push(item);
    else if (asRecord(item)?.id && typeof asRecord(item)?.id === "string") ids.push(String(asRecord(item)?.id));
  }
  const text = ids.filter((id) => {
    const mid = id.toLowerCase();
    if (!mid.includes("grok")) return false;
    return !["imagine", "image", "video", "voice", "tts", "audio", "embed"].some((p) => mid.includes(p));
  });
  const latest = text.find((id) => id.toLowerCase().endsWith("-latest"));
  const model = latest ?? text[0];
  if (!model) {
    return { error: `No text Grok id in GET /v1/models (${ids.slice(0, 12).join(", ") || "empty"})` };
  }
  return { model };
}

export function redactSecret(text: string, secret: string): string {
  if (!secret) return text;
  return text.split(secret).join("[redacted]");
}
