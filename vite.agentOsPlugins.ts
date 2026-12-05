import fs from "node:fs";
import path from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";
import { parseHarnessFileName, parseXaiProxyPath } from "./src/harness/repoFiles";

const MAX_BODY = 1_000_000;

function readBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new Error("body too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function send(res: ServerResponse, status: number, body: string, type = "text/plain; charset=utf-8") {
  res.statusCode = status;
  res.setHeader("Content-Type", type);
  res.end(body);
}

function harnessFile(root: string, name: string): string | null {
  const full = path.resolve(root, name);
  if (path.dirname(full) !== path.resolve(root)) return null;
  return full;
}

/** Dev-server read/write for the harness contract files the GUI round-trips. */
export function harnessFilesPlugin(): Plugin {
  return {
    name: "agent-os-harness-files",
    configureServer(server) {
      server.middlewares.use("/__agent-os/harness", (req, res) => {
        void handleHarness(server.config.root, req, res).catch((err: unknown) => {
          if (!res.headersSent) {
            const message = err instanceof Error ? err.message : "harness file error";
            send(res, 400, message);
          }
        });
      });
    },
  };
}

async function handleHarness(root: string, req: IncomingMessage, res: ServerResponse) {
  const name = parseHarnessFileName(req.url ?? "");
  if (!name) {
    send(res, 404, "not a harness file");
    return;
  }
  const file = harnessFile(root, name);
  if (!file) {
    send(res, 400, "bad path");
    return;
  }
  if (req.method === "GET") {
    if (!fs.existsSync(file)) {
      send(res, 404, "missing");
      return;
    }
    send(res, 200, fs.readFileSync(file, "utf8"));
    return;
  }
  if (req.method === "PUT") {
    const body = (await readBody(req)).toString("utf8");
    fs.writeFileSync(file, body);
    send(res, 200, "ok");
    return;
  }
  send(res, 405, "method");
}

/**
 * Forward /__agent-os/xai/{models|responses} to https://api.x.ai/v1.
 * The bearer token is not logged. It is stripped from the upstream body if echoed.
 */
export function xaiProxyPlugin(): Plugin {
  return {
    name: "agent-os-xai-proxy",
    configureServer(server) {
      server.middlewares.use("/__agent-os/xai", (req, res) => {
        void handleXai(req, res).catch(() => {
          if (!res.headersSent) send(res, 502, JSON.stringify({ error: { message: "xAI proxy failed" } }), "application/json");
        });
      });
    },
  };
}

async function handleXai(req: IncomingMessage, res: ServerResponse) {
  const upstreamPath = parseXaiProxyPath(req.url ?? "");
  if (!upstreamPath || (req.method !== "GET" && req.method !== "POST")) {
    send(res, 404, "not found");
    return;
  }
  const auth = typeof req.headers.authorization === "string" ? req.headers.authorization : "";
  const secret = auth.replace(/^Bearer\s+/i, "");
  const headers: Record<string, string> = { Accept: "text/event-stream, application/json" };
  if (auth) headers.Authorization = auth;
  let body: Buffer | undefined;
  if (req.method === "POST") {
    body = await readBody(req);
    headers["Content-Type"] = "application/json";
  }
  let upstream: Response;
  try {
    upstream = await fetch(`https://api.x.ai${upstreamPath}`, {
      method: req.method,
      headers,
      body: body ? new Uint8Array(body) : undefined,
      signal: AbortSignal.timeout(600_000),
    });
  } catch {
    send(res, 502, JSON.stringify({ error: { message: "xAI proxy failed" } }), "application/json");
    return;
  }
  const retryAfter = upstream.headers.get("retry-after");
  const contentType = upstream.headers.get("content-type") || "application/json";
  res.statusCode = upstream.status;
  res.setHeader("Content-Type", contentType);
  res.setHeader("Cache-Control", "no-store");
  if (retryAfter) res.setHeader("Retry-After", retryAfter);
  if (!upstream.body) {
    res.end();
    return;
  }
  const reader = upstream.body.getReader();
  const decoder = new TextDecoder();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      let chunk = decoder.decode(value, { stream: true });
      if (secret) chunk = chunk.split(secret).join("[redacted]");
      res.write(chunk);
    }
    let tail = decoder.decode();
    if (secret) tail = tail.split(secret).join("[redacted]");
    if (tail) res.write(tail);
  } finally {
    res.end();
  }
}
