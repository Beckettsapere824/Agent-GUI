/**
 * Pure helpers for the xAI Responses API stream.
 *
 * Shape documented at:
 * https://docs.x.ai/developers/model-capabilities/text/streaming
 * https://docs.x.ai/developers/rest-api-reference/inference/responses
 *
 * Frames are SSE (`event:` + `data:`). `response.completed` ends the stream.
 * There is no `[DONE]` sentinel on this endpoint; `[DONE]` is ignored so a
 * legacy chat-completions body cannot crash the parser.
 */

export interface SseFrame {
  event?: string;
  data: string;
}

export type GrokDelta =
  | { kind: "text"; text: string }
  | { kind: "reasoning"; text: string }
  | { kind: "tool"; name: string }
  | { kind: "done" }
  | { kind: "error"; message: string };

export function redactSecrets(text: string, secret?: string | null): string {
  let out = text;
  if (secret && secret.length >= 4) {
    out = out.split(secret).join("[redacted]");
  }
  return out.slice(0, 400);
}

/** Split a buffer into complete SSE frames. `rest` is an incomplete trailing frame. */
export function drainSseFrames(buffer: string): { frames: SseFrame[]; rest: string } {
  const normalized = buffer.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const parts = normalized.split("\n\n");
  const rest = parts.pop() ?? "";
  const frames: SseFrame[] = [];
  for (const part of parts) {
    const frame = parseSseFrame(part);
    if (frame) frames.push(frame);
  }
  return { frames, rest };
}

function parseSseFrame(block: string): SseFrame | null {
  let event: string | undefined;
  const dataLines: string[] = [];
  for (const line of block.split("\n")) {
    if (!line || line.startsWith(":")) continue;
    if (line.startsWith("event:")) event = line.slice(6).trim();
    else if (line.startsWith("data:")) dataLines.push(line.slice(5).replace(/^ /, ""));
  }
  if (!dataLines.length) return null;
  const data = dataLines.join("\n").trim();
  if (!data || data === "[DONE]") return null;
  return { event, data };
}

export function interpretGrokPayload(payload: unknown): GrokDelta | null {
  if (!payload || typeof payload !== "object") return null;
  const o = payload as Record<string, unknown>;
  const type = typeof o.type === "string" ? o.type : "";

  if (type === "response.output_text.delta" && typeof o.delta === "string" && o.delta) {
    return { kind: "text", text: o.delta };
  }
  if (
    type === "response.reasoning_summary_text.delta" &&
    typeof o.delta === "string" &&
    o.delta
  ) {
    return { kind: "reasoning", text: o.delta };
  }
  if (type === "response.output_item.added") {
    const item = o.item;
    if (!item || typeof item !== "object") return null;
    const it = item as Record<string, unknown>;
    const itemType = typeof it.type === "string" ? it.type : "";
    const name = typeof it.name === "string" ? it.name : "";
    if (name && (itemType === "function_call" || itemType === "tool_call" || itemType.includes("tool"))) {
      return { kind: "tool", name };
    }
    return null;
  }
  if (type === "response.completed" || type === "response.incomplete") return { kind: "done" };
  if (type === "response.failed") {
    return { kind: "error", message: messageFromUnknown(o.error) ?? messageFromUnknown(o.response) ?? "Grok response failed" };
  }
  return null;
}

function messageFromUnknown(value: unknown): string | null {
  if (!value) return null;
  if (typeof value === "string" && value.trim()) return value.trim();
  if (typeof value !== "object") return null;
  const o = value as Record<string, unknown>;
  if (typeof o.message === "string" && o.message.trim()) return o.message.trim();
  if (o.error) return messageFromUnknown(o.error);
  return null;
}

/** Non-streaming JSON body, or a final `response` object. */
export function deltasFromResponseBody(body: unknown): GrokDelta[] {
  if (!body || typeof body !== "object") return [];
  const o = body as Record<string, unknown>;
  const failed = messageFromUnknown(o.error);
  if (failed && !Array.isArray(o.output)) {
    return [{ kind: "error", message: failed }];
  }

  const deltas: GrokDelta[] = [];
  const output = Array.isArray(o.output) ? o.output : [];
  for (const item of output) {
    if (!item || typeof item !== "object") continue;
    const it = item as Record<string, unknown>;
    if (it.type === "message" && Array.isArray(it.content)) {
      for (const part of it.content) {
        if (!part || typeof part !== "object") continue;
        const p = part as Record<string, unknown>;
        if (p.type === "output_text" && typeof p.text === "string" && p.text) {
          deltas.push({ kind: "text", text: p.text });
        }
      }
    }
    if (typeof it.name === "string" && (it.type === "function_call" || it.type === "tool_call")) {
      deltas.push({ kind: "tool", name: it.name });
    }
  }

  const choices = Array.isArray(o.choices) ? o.choices : [];
  const first = choices[0];
  if (first && typeof first === "object") {
    const msg = (first as Record<string, unknown>).message;
    if (msg && typeof msg === "object") {
      const content = (msg as Record<string, unknown>).content;
      if (typeof content === "string" && content) deltas.push({ kind: "text", text: content });
    }
  }

  if (!deltas.some((d) => d.kind === "error")) deltas.push({ kind: "done" });
  return deltas;
}

/** Throws if the documented SSE sample no longer parses. Used by `npm run check:grok`. */
export function assertGrokStreamParser(): void {
  const sample = `event: response.reasoning_summary_text.delta
data: {"type":"response.reasoning_summary_text.delta","delta":"The user asked"}

event: response.output_text.delta
data: {"type":"response.output_text.delta","delta":"Neural"}

event: response.completed
data: {"type":"response.completed","response":{"status":"completed"}}

`;

  const { frames, rest } = drainSseFrames(sample);
  if (rest !== "") throw new Error(`expected no remainder, got ${JSON.stringify(rest)}`);
  if (frames.length !== 3) throw new Error(`expected 3 frames, got ${frames.length}`);

  const reasoning = interpretGrokPayload(JSON.parse(frames[0].data));
  if (!reasoning || reasoning.kind !== "reasoning" || reasoning.text !== "The user asked") {
    throw new Error("reasoning delta mismatch");
  }
  const text = interpretGrokPayload(JSON.parse(frames[1].data));
  if (!text || text.kind !== "text" || text.text !== "Neural") throw new Error("text delta mismatch");
  const done = interpretGrokPayload(JSON.parse(frames[2].data));
  if (!done || done.kind !== "done") throw new Error("completed mismatch");

  const split = drainSseFrames('data: {"type":"response.output_text.delta","delta":"Hi"}');
  if (split.frames.length !== 0 || !split.rest.includes("Hi")) {
    throw new Error("incomplete frame should stay in rest");
  }

  const ignored = drainSseFrames("data: [DONE]\n\n");
  if (ignored.frames.length !== 0) throw new Error("[DONE] should be ignored");

  const body = deltasFromResponseBody({
    output: [
      { type: "message", role: "assistant", content: [{ type: "output_text", text: "Hi" }] },
      { type: "function_call", name: "read_file" },
    ],
  });
  if (body[0]?.kind !== "text" || body[0].text !== "Hi") throw new Error("json text mismatch");
  if (body[1]?.kind !== "tool" || body[1].name !== "read_file") throw new Error("json tool mismatch");
  if (body[2]?.kind !== "done") throw new Error("json done mismatch");

  const redacted = redactSecrets("rejected token sk-live-secret-value", "sk-live-secret-value");
  if (redacted.includes("sk-live-secret-value")) throw new Error("secret leaked");
}
