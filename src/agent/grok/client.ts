/**
 * Older one-shot streaming helper. The live loop and the packaged app use
 * `src/agent/xaiClient.ts` (Rust command on the desktop, Vite proxy only in
 * `npm run dev`). This file still parses the documented SSE events.
 *
 *
 * POST {base}/responses
 * https://docs.x.ai/developers/rest-api-reference/inference/responses
 * https://docs.x.ai/developers/model-capabilities/text/streaming
 *
 * `store: false` asks xAI not to keep the response (the API default is true,
 * 30 days). We do not retry with storage enabled if the call fails.
 */

import {
  deltasFromResponseBody,
  drainSseFrames,
  interpretGrokPayload,
  redactSecrets,
  type GrokDelta,
} from "./protocol";

export interface GrokTurnInput {
  role: "system" | "user";
  content: string;
}

export async function requestGrokTurn(args: {
  apiKey: string;
  baseUrl: string;
  model: string;
  input: GrokTurnInput[];
  signal: AbortSignal;
  onDelta: (delta: GrokDelta) => void;
}): Promise<void> {
  let res: Response;
  try {
    res = await fetch(`${args.baseUrl}/responses`, {
      method: "POST",
      signal: args.signal,
      credentials: "omit",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${args.apiKey}`,
      },
      body: JSON.stringify({
        model: args.model,
        input: args.input,
        stream: true,
        store: false,
      }),
    });
  } catch (e) {
    if (isAbort(e)) throw e;
    throw new Error("Could not reach the xAI API. Check the network. The key was not logged.");
  }

  if (!res.ok) {
    throw new Error(await errorMessage(res, args.apiKey));
  }

  const ctype = res.headers.get("content-type") ?? "";
  if (ctype.includes("application/json")) {
    const body: unknown = await res.json();
    for (const delta of deltasFromResponseBody(body)) args.onDelta(delta);
    return;
  }

  await readSse(res, args.signal, (payload) => {
    const delta = interpretGrokPayload(payload);
    if (delta) args.onDelta(delta);
  });
}

async function readSse(
  res: Response,
  signal: AbortSignal,
  onPayload: (payload: unknown) => void
): Promise<void> {
  const body = res.body;
  if (!body) throw new Error("xAI returned an empty body.");
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (!signal.aborted) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const drained = drainSseFrames(buffer);
      buffer = drained.rest;
      for (const frame of drained.frames) emitData(frame.data, onPayload);
    }
  } finally {
    reader.releaseLock();
  }
  buffer += decoder.decode();
  if (buffer.trim()) {
    const drained = drainSseFrames(`${buffer}\n\n`);
    for (const frame of drained.frames) emitData(frame.data, onPayload);
  }
}

function emitData(data: string, onPayload: (payload: unknown) => void): void {
  try {
    onPayload(JSON.parse(data) as unknown);
  } catch {
    /* ignore a non-JSON keepalive */
  }
}

async function errorMessage(res: Response, secret: string): Promise<string> {
  let detail = "";
  try {
    detail = await res.text();
  } catch {
    detail = "";
  }
  let message = detail.slice(0, 300);
  try {
    const parsed = JSON.parse(detail) as unknown;
    if (parsed && typeof parsed === "object") {
      const o = parsed as Record<string, unknown>;
      const err = o.error;
      if (typeof err === "string") message = err;
      else if (err && typeof err === "object" && typeof (err as { message?: unknown }).message === "string") {
        message = (err as { message: string }).message;
      } else if (typeof o.message === "string") message = o.message;
    }
  } catch {
    /* body was not JSON */
  }
  const prefix =
    res.status === 401
      ? "xAI rejected the key (401)."
      : res.status === 404
        ? "xAI did not recognize that model or path (404). Check the id in the Grok console."
        : `xAI returned ${res.status}.`;
  return redactSecrets(`${prefix} ${message}`.trim(), secret);
}

function isAbort(e: unknown): boolean {
  return e instanceof Error && e.name === "AbortError";
}
