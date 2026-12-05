import { interpretGrokPayload, drainSseFrames } from "./grok/protocol";
import { getPlatform, isTauriRuntime } from "../platform";
import {
  XAI_ROUND_TIMEOUT_MS,
  XAI_TIMEOUT_MESSAGE,
  formatXaiHttpError,
  selectXaiTransport,
  xaiWebUrl,
} from "./xaiTransport";

export interface XaiResult {
  status: number;
  text: string;
  contentType: string;
  retryAfter?: string;
  /** Set when the round timer fired. The shell should show XAI_TIMEOUT_MESSAGE. */
  timedOut?: boolean;
}

export interface XaiRequestOptions {
  /** Desktop process supplies XAI_API_KEY or ~/.agent-os/xai_api_key. The key is not copied into JS. */
  useHostKey?: boolean;
  onText?: (chunk: string) => void;
  onReasoning?: (chunk: string) => void;
}

const MAX_BODY = 2_000_000;

function looksLikeHtml(text: string): boolean {
  const head = text.trimStart().slice(0, 24).toLowerCase();
  return head.startsWith("<!doctype") || head.startsWith("<html");
}

function isAbort(e: unknown): boolean {
  return e instanceof Error && e.name === "AbortError";
}

function emitFrames(
  frames: { data: string }[],
  opts: XaiRequestOptions | undefined
): void {
  if (!opts?.onText && !opts?.onReasoning) return;
  for (const frame of frames) {
    let payload: unknown;
    try {
      payload = JSON.parse(frame.data) as unknown;
    } catch {
      continue;
    }
    const delta = interpretGrokPayload(payload);
    if (!delta) continue;
    if (delta.kind === "text") opts.onText?.(delta.text);
    else if (delta.kind === "reasoning") opts.onReasoning?.(delta.text);
  }
}

function consumeSse(buffer: string, opts: XaiRequestOptions | undefined): string {
  const drained = drainSseFrames(buffer);
  emitFrames(drained.frames, opts);
  return drained.rest;
}

/**
 * One GET /v1/models or POST /v1/responses.
 * Packaged and `tauri dev` windows use the Rust command (no Vite proxy, no webview CORS).
 * `npm run dev` tries `/__agent-os/xai` and falls back to api.x.ai.
 * A static preview calls api.x.ai directly.
 */
export async function xaiRequest(
  path: "/models" | "/responses",
  key: string,
  body?: unknown,
  signal?: AbortSignal,
  baseUrl = "https://api.x.ai/v1",
  opts?: XaiRequestOptions
): Promise<XaiResult> {
  const transport = selectXaiTransport({ dev: import.meta.env.DEV, tauri: isTauriRuntime() });
  if (transport === "tauri") return tauriRequest(path, key, body, signal, opts);
  if (!key.trim()) {
    return {
      status: 0,
      text: "",
      contentType: "",
      timedOut: false,
    };
  }
  if (transport === "vite-proxy") {
    const proxyUrl = xaiWebUrl("vite-proxy", path, baseUrl);
    if (proxyUrl) {
      try {
        const viaProxy = await browserSend(proxyUrl, key, body, signal, opts);
        if (viaProxy.status !== 404 && !looksLikeHtml(viaProxy.text)) return viaProxy;
      } catch (e) {
        if (isAbort(e) || signal?.aborted) throw e;
      }
    }
  }
  const direct = xaiWebUrl("direct", path, baseUrl);
  if (!direct) {
    return { status: 0, text: "", contentType: "" };
  }
  return browserSend(direct, key, body, signal, opts);
}

export function explainXaiResult(result: XaiResult, secret: string): string | null {
  if (result.timedOut) return XAI_TIMEOUT_MESSAGE;
  if (result.status === 200) return null;
  if (result.status === 0 && !result.text) {
    return "Could not reach the xAI API. The key was not logged.";
  }
  return formatXaiHttpError(result.status, result.text, secret, result.retryAfter);
}

async function tauriRequest(
  path: "/models" | "/responses",
  key: string,
  body: unknown,
  signal: AbortSignal | undefined,
  opts: XaiRequestOptions | undefined
): Promise<XaiResult> {
  const platform = await getPlatform();
  if (!platform.xaiFetch) {
    return {
      status: 0,
      text: "Desktop xAI command is unavailable.",
      contentType: "text/plain",
    };
  }
  const requestId = `xai-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  let pending = "";
  const result = await platform.xaiFetch({
    requestId,
    path: path === "/models" ? "models" : "responses",
    key,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
    onChunk: (chunk) => {
      pending = consumeSse(pending + chunk, opts);
    },
  });
  if (pending.trim()) consumeSse(`${pending}\n\n`, opts);
  return {
    status: result.status,
    text: result.text,
    contentType: result.contentType,
    retryAfter: result.retryAfter,
    timedOut: result.timedOut,
  };
}

async function browserSend(
  url: string,
  key: string,
  body: unknown,
  signal: AbortSignal | undefined,
  opts: XaiRequestOptions | undefined
): Promise<XaiResult> {
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), XAI_ROUND_TIMEOUT_MS);
  const onParentAbort = () => timeout.abort();
  signal?.addEventListener("abort", onParentAbort);
  let timedOut = false;
  const timeoutMarker = () => {
    if (!signal?.aborted) timedOut = true;
  };
  timeout.signal.addEventListener("abort", timeoutMarker);
  try {
    const res = await fetch(url, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        Accept: "text/event-stream, application/json",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: timeout.signal,
    });
    const contentType = res.headers.get("content-type") ?? "";
    const retryAfter = res.headers.get("retry-after") ?? undefined;
    const text = await readBody(res, opts);
    return { status: res.status, text, contentType, retryAfter };
  } catch (e) {
    if (signal?.aborted || (isAbort(e) && !timedOut)) {
      const abort = new Error("aborted");
      abort.name = "AbortError";
      throw abort;
    }
    if (timedOut || isAbort(e)) {
      return { status: 0, text: "", contentType: "", timedOut: true };
    }
    return {
      status: 0,
      text: "Could not reach the xAI API. The key was not logged.",
      contentType: "text/plain",
    };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onParentAbort);
  }
}

async function readBody(res: Response, opts: XaiRequestOptions | undefined): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let full = "";
  let pending = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      const chunk = decoder.decode(value, { stream: true });
      if (full.length + chunk.length > MAX_BODY) {
        throw new Error("xAI response exceeded 2 MB. The shell stayed open.");
      }
      full += chunk;
      pending = consumeSse(pending + chunk, opts);
    }
  } finally {
    reader.releaseLock();
  }
  full += decoder.decode();
  if (pending.trim()) consumeSse(`${pending}\n\n`, opts);
  return full;
}
