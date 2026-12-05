import { describe, expect, it } from "vitest";
import { lookupGrokModel } from "../src/agent/grok/models";
import { readDevOrEmptyKey } from "../src/agent/grok/config";
import {
  grokResponsesBody,
  parseGrokResponse,
  parseResponsesStream,
  parseXaiPayload,
} from "../src/agent/grokProtocol";
import {
  formatXaiHttpError,
  selectXaiTransport,
  xaiWebUrl,
} from "../src/agent/xaiTransport";
import { checkCommand } from "../src/platform/allowlist";
import { STDIO_TOOL_WAIT_COMMAND } from "../src/platform/stdioWait";
import { classifyNativeWatchKind, nativeWatchEventKind } from "../src/platform/watchMode";

describe("packaged xAI transport", () => {
  it("never points a desktop window at the Vite proxy", () => {
    expect(selectXaiTransport({ dev: false, tauri: true })).toBe("tauri");
    expect(selectXaiTransport({ dev: true, tauri: true })).toBe("tauri");
    expect(selectXaiTransport({ dev: true, tauri: false })).toBe("vite-proxy");
    expect(selectXaiTransport({ dev: false, tauri: false })).toBe("direct");
    expect(xaiWebUrl("tauri", "/responses", "https://api.x.ai/v1")).toBeNull();
    expect(xaiWebUrl("vite-proxy", "/responses", "https://api.x.ai/v1")).toBe("/__agent-os/xai/responses");
    expect(xaiWebUrl("direct", "/models", "https://api.x.ai/v1/")).toBe("https://api.x.ai/v1/models");
  });

  it("does not treat a production bundle as a place to read VITE_XAI_API_KEY", () => {
    expect(readDevOrEmptyKey(false, "sk-should-not-ship")).toBeUndefined();
    expect(readDevOrEmptyKey(true, "  sk-dev  ")).toBe("sk-dev");
    expect(readDevOrEmptyKey(true, "   ")).toBeUndefined();
  });

  it("does not fetch a model list when no key is available", async () => {
    const calls: string[] = [];
    const orig = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      calls.push(String(input));
      return new Response("no", { status: 500 });
    }) as typeof fetch;
    try {
      const found = await lookupGrokModel({ apiKey: "  " });
      expect(found.fetched).toBe(false);
      expect(found.error).toMatch(/does not call api\.x\.ai/);
      expect(calls).toEqual([]);
    } finally {
      globalThis.fetch = orig;
    }
  });
});

describe("xAI response errors and streaming", () => {
  it("formats status codes and strips the key", () => {
    const message = formatXaiHttpError(
      429,
      JSON.stringify({ error: { message: "slow down sk-live", type: "rate_limit", code: "rate" } }),
      "sk-live",
      "2"
    );
    expect(message).toMatch(/429/);
    expect(message).toMatch(/Retry-After: 2/);
    expect(message).toMatch(/does not retry/);
    expect(message).not.toMatch(/sk-live/);
    expect(formatXaiHttpError(401, "{\"error\":{\"message\":\"bad sk-live\"}}", "sk-live")).toMatch(/401/);
    expect(formatXaiHttpError(404, "", "sk-live")).toMatch(/model/);
  });

  it("builds a stateless streaming body", () => {
    const body = grokResponsesBody("grok-from-the-console", [{ role: "user", content: "hi" }]);
    expect(body.store).toBe(false);
    expect(body.stream).toBe(true);
    expect(body.parallel_tool_calls).toBe(false);
    expect(body).not.toHaveProperty("previous_response_id");
    expect(body.model).toBe("grok-from-the-console");
  });

  it("uses the completed response and does not run a partial tool call", () => {
    const streamed = [
      "event: response.reasoning_summary_text.delta",
      'data: {"type":"response.reasoning_summary_text.delta","delta":"Look at the file"}',
      "",
      "event: response.output_text.delta",
      'data: {"type":"response.output_text.delta","delta":"Reading"}',
      "",
      "event: response.output_item.done",
      'data: {"type":"response.output_item.done","item":{"type":"function_call","name":"read_file","call_id":"call-1","arguments":"{\\"path\\":\\"Cargo.toml\\"}"}}',
      "",
      "event: response.completed",
      'data: {"type":"response.completed","response":{"id":"resp_1","status":"completed","output":[{"type":"function_call","name":"read_file","call_id":"call-1","arguments":"{\\"path\\":\\"Cargo.toml\\"}"}]}}',
      "",
      "",
    ].join("\n");
    const parsed = parseResponsesStream(streamed);
    expect(parsed.ok).toBe(true);
    expect(parsed.calls).toEqual([
      { callId: "call-1", name: "read_file", arguments: { path: "Cargo.toml" } },
    ]);

    const incomplete = parseResponsesStream(
      [
        "event: response.output_item.done",
        'data: {"type":"response.output_item.done","item":{"type":"function_call","name":"bash","call_id":"c1","arguments":"{\\"command\\":\\"pwd\\"}"}}',
        "",
        "event: response.incomplete",
        'data: {"type":"response.incomplete","response":{"status":"incomplete","incomplete_details":{"reason":"max_output_tokens"},"output":[{"type":"function_call","name":"bash","call_id":"c1","arguments":"{\\"command\\":\\"pwd\\"}"}]}}',
        "",
        "",
      ].join("\n")
    );
    expect(incomplete.ok).toBe(false);
    expect(incomplete.calls).toEqual([]);
    expect(incomplete.error).toMatch(/incomplete/);
    expect(incomplete.error).toMatch(/max_output_tokens/);

    const jsonFail = parseGrokResponse(
      JSON.stringify({
        status: "failed",
        error: { message: "model exploded" },
        output: [{ type: "function_call", name: "bash", call_id: "c9", arguments: "{\"command\":\"pwd\"}" }],
      })
    );
    expect(jsonFail.ok).toBe(false);
    expect(jsonFail.calls).toEqual([]);

    const asSse = parseXaiPayload(streamed, "text/event-stream");
    expect(asSse.calls[0]?.name).toBe("read_file");
    const asJson = parseXaiPayload(
      JSON.stringify({ output_text: "Hi", output: [] }),
      "application/json"
    );
    expect(asJson.ok).toBe(true);
    expect(asJson.outputText).toBe("Hi");
  });

  it("keeps a function call when completed omits output", () => {
    const parsed = parseResponsesStream(
      [
        "event: response.output_text.delta",
        'data: {"type":"response.output_text.delta","delta":"Neural"}',
        "",
        "event: response.output_item.done",
        'data: {"type":"response.output_item.done","output_index":1,"item":{"type":"function_call","name":"read_file","call_id":"call-9","arguments":"{\\"path\\":\\"README.md\\"}"}}',
        "",
        "event: response.completed",
        'data: {"type":"response.completed","response":{"id":"resp_2","status":"completed","usage":{"total_tokens":3}}}',
        "",
        "",
      ].join("\n")
    );
    expect(parsed.ok).toBe(true);
    expect(parsed.outputText).toBe("Neural");
    expect(parsed.calls[0]).toMatchObject({ callId: "call-9", name: "read_file" });
  });
});

describe("desktop allowlist and native watch", () => {
  it("allows the stdio preset and rejects shell chaining", () => {
    expect(checkCommand(STDIO_TOOL_WAIT_COMMAND).ok).toBe(true);
    expect(checkCommand("git diff --stat HEAD").ok).toBe(true);
    expect(checkCommand("git log -n 12 --oneline").ok).toBe(true);
    expect(checkCommand("cargo check").ok).toBe(true);
    expect(checkCommand("echo hi && cat /etc/passwd").ok).toBe(false);
    expect(checkCommand("echo $(id)").ok).toBe(false);
    expect(checkCommand("git status; id").ok).toBe(false);
    expect(checkCommand("rm -rf /tmp/x").ok).toBe(false);
    if (!checkCommand("echo hi && cat /etc/passwd").ok) {
      expect(checkCommand("echo hi && cat /etc/passwd")).toMatchObject({
        ok: false,
        reason: expect.stringMatching(/metacharacters|blocked/),
      });
    }
  });

  it("treats a native watch error as a poll fallback", () => {
    expect(classifyNativeWatchKind("error:notify failed")).toBe("fallback");
    expect(classifyNativeWatchKind("modify")).toBe("event");
    expect(nativeWatchEventKind("modify")).toBe("modify");
    expect(nativeWatchEventKind("error:gone")).toBeNull();
    expect(classifyNativeWatchKind("access")).toBe("ignore");
  });
});
