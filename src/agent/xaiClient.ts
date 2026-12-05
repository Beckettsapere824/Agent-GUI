import { redactSecret } from "./grokProtocol";

export interface XaiResult {
  status: number;
  text: string;
}

function looksLikeHtml(text: string): boolean {
  const head = text.trimStart().slice(0, 24).toLowerCase();
  return head.startsWith("<!doctype") || head.startsWith("<html");
}

async function send(
  url: string,
  key: string,
  body: unknown | undefined,
  signal: AbortSignal | undefined
): Promise<XaiResult> {
  const res = await fetch(url, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      Accept: "application/json",
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  });
  const text = redactSecret(await res.text(), key);
  return { status: res.status, text };
}

/**
 * Prefer the Vite proxy (`/__agent-os/xai`) so the browser is not blocked by CORS.
 * Fall back to https://api.x.ai/v1 only when that proxy is absent.
 * The key is sent as a header and stripped from response text.
 */
export async function xaiRequest(
  path: "/models" | "/responses",
  key: string,
  body?: unknown,
  signal?: AbortSignal,
  baseUrl = "https://api.x.ai/v1"
): Promise<XaiResult> {
  const proxy = `/__agent-os/xai${path}`;
  try {
    const viaProxy = await send(proxy, key, body, signal);
    if (viaProxy.status !== 404 && !looksLikeHtml(viaProxy.text)) return viaProxy;
  } catch (e) {
    if (signal?.aborted) throw e;
  }
  const root = baseUrl.replace(/\/$/, "");
  return send(`${root}${path}`, key, body, signal);
}
