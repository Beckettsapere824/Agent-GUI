/**
 * How a Grok call leaves the machine.
 *
 * `npm run dev` may use the Vite route `/__agent-os/xai`, which only exists
 * while that dev server is running. A packaged Tauri window loads static
 * files and has no Vite server. Calling the proxy from there hits the asset
 * host (often index.html) or fails CORS on a direct browser call.
 * The desktop shell uses a Rust command instead, including `tauri dev`,
 * so the packaged path is the one the desktop shell actually runs.
 */

export type XaiTransport = "vite-proxy" | "tauri" | "direct";

/** Ten minutes per round. xAI's samples use a longer timeout for reasoning models; Stop cancels sooner. */
export const XAI_ROUND_TIMEOUT_MS = 10 * 60 * 1000;

export function selectXaiTransport(opts: { dev: boolean; tauri: boolean }): XaiTransport {
  if (opts.tauri) return "tauri";
  if (opts.dev) return "vite-proxy";
  return "direct";
}

/** Web URL for this transport. `null` means the webview must not call it. */
export function xaiWebUrl(
  transport: XaiTransport,
  path: "/models" | "/responses",
  baseUrl: string
): string | null {
  if (transport === "tauri") return null;
  if (transport === "vite-proxy") return `/__agent-os/xai${path}`;
  const root = baseUrl.replace(/\/$/, "");
  return `${root}${path}`;
}

export function isEventStreamBody(contentType: string, body: string): boolean {
  if (contentType.toLowerCase().includes("text/event-stream")) return true;
  const t = body.trimStart();
  if (!t || t.startsWith("{") || t.startsWith("[")) return false;
  return t.startsWith("event:") || t.startsWith("data:");
}

function errorMessageFromBody(body: string): string {
  const trimmed = body.trim();
  if (!trimmed) return "";
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (!parsed || typeof parsed !== "object") return trimmed.slice(0, 300);
    const o = parsed as Record<string, unknown>;
    const err = o.error;
    const bits: string[] = [];
    if (typeof err === "string" && err.trim()) bits.push(err.trim());
    else if (err && typeof err === "object") {
      const e = err as Record<string, unknown>;
      if (typeof e.message === "string" && e.message.trim()) bits.push(e.message.trim());
      if (typeof e.type === "string" && e.type.trim()) bits.push(e.type.trim());
      if (typeof e.code === "string" && e.code.trim()) bits.push(e.code.trim());
    }
    if (typeof o.message === "string" && o.message.trim()) bits.push(o.message.trim());
    if (typeof o.code === "string" && o.code.trim() && !bits.includes(o.code.trim())) bits.push(o.code.trim());
    const joined = bits.join(" — ");
    return (joined || trimmed).slice(0, 300);
  } catch {
    return trimmed.slice(0, 300);
  }
}

/**
 * Human-readable HTTP failure. Does not retry.
 * 429 includes Retry-After when the server sent it.
 */
export function formatXaiHttpError(
  status: number,
  body: string,
  secret?: string,
  retryAfter?: string | null
): string {
  const message = errorMessageFromBody(redactPlain(body, secret));
  if (status === 401) return joinStatus("xAI rejected the key (401).", message);
  if (status === 403) return joinStatus("xAI refused this key or model (403).", message);
  if (status === 404) {
    return joinStatus("xAI did not recognize that model or path (404). Check the id in the Grok console.", message);
  }
  if (status === 429) {
    const wait = retryAfter?.trim() ? ` Retry-After: ${retryAfter.trim()}.` : "";
    return joinStatus(`xAI rate limited this call (429).${wait} AgentPanel does not retry it.`, message);
  }
  if (status === 400 || status === 422) return joinStatus(`xAI rejected the request (${status}).`, message);
  if (status >= 500) return joinStatus(`xAI returned ${status}.`, message);
  if (status === 0) return message || "Could not reach the xAI API. The key was not logged.";
  return joinStatus(`xAI returned ${status}.`, message);
}

function redactPlain(text: string, secret?: string): string {
  if (!secret) return text;
  return text.split(secret).join("[redacted]");
}

function joinStatus(prefix: string, message: string): string {
  if (!message) return prefix;
  if (prefix.includes(message)) return prefix;
  return `${prefix} ${message}`.trim();
}

export const XAI_TIMEOUT_MESSAGE =
  "The xAI call exceeded 10 minutes and was stopped. Reasoning models can run longer than a normal request; press Stop to cancel sooner. The shell stays open.";
