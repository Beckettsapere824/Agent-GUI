import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { runScriptedLoop, SCRIPTED_KERNEL_STEPS } from "../src/agent/scriptedLoop";
import {
  appendToolResults,
  chooseTextGrokModel,
  parseGrokResponse,
  redactSecret,
} from "../src/agent/grokProtocol";
import { decideApproval, requestApproval, resetApprovalQueueForTests } from "../src/agent/approval";
import { sampleDomainGraph } from "../src/domain/sampleGraph";
import { applyFeatureStatus, parseFeatureList, serializeFeatureList } from "../src/harness/featureList";
import { parseProgress, patchProgress } from "../src/harness/progressDoc";
import { parseHarnessFileName, parseXaiProxyPath } from "../src/harness/repoFiles";
import { checkCommand } from "../src/platform/allowlist";
import { executeToolCall } from "../src/tools/execute";
import { planToolCall } from "../src/tools/plan";
import { parseToolCallLine } from "../src/tools/parseCall";
import type { ToolIo } from "../src/tools/types";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function memoryIo(files: Record<string, string>): ToolIo & { writes: string[]; commands: string[] } {
  const writes: string[] = [];
  const commands: string[] = [];
  return {
    writes,
    commands,
    async readTextFile(p) {
      if (!(p in files)) throw new Error(`missing ${p}`);
      return files[p];
    },
    async writeTextFile(p, content) {
      writes.push(p);
      files[p] = content;
    },
    async runCommand(cmd) {
      commands.push(cmd);
      const gate = checkCommand(cmd);
      if (!gate.ok) {
        return { code: 126, stdout: "", stderr: `allowlist: ${gate.reason}\n`, durationMs: 1 };
      }
      return { code: 0, stdout: `ran ${cmd}\n`, stderr: "", durationMs: 1 };
    },
  };
}

describe("tool plans and execution", () => {
  it("reads the file on the reads edge and names that edge", async () => {
    const io = memoryIo({ "Cargo.toml": "[package]\nname=\"demo\"\n" });
    const exec = await executeToolCall(
      { name: "read_file", arguments: { path: "Cargo.toml" } },
      sampleDomainGraph,
      io
    );
    expect(exec.ok).toBe(true);
    expect(exec.refused).toBe(false);
    expect(exec.edgeIds).toContain("e7");
    expect(exec.edgeIds).toContain("e1");
    expect(exec.nodeIds).toEqual(expect.arrayContaining(["tool-1", "file-2"]));
    expect(exec.message).toMatch(/bytes/);
    expect(exec.output).toContain("demo");
  });

  it("refuses a read that is not on a reads edge", async () => {
    const io = memoryIo({ "Cargo.toml": "x", "secret.txt": "nope" });
    const exec = await executeToolCall(
      { name: "read_file", arguments: { path: "secret.txt" } },
      sampleDomainGraph,
      io
    );
    expect(exec.refused).toBe(true);
    expect(exec.ok).toBe(false);
    expect(io.writes).toEqual([]);
    expect(exec.message).toMatch(/Refusing unbound path/);
  });

  it("writes the bound file and checks the readback", async () => {
    const io = memoryIo({ "src/main.rs": "old\n" });
    const content = "fn main() {}\n";
    const exec = await executeToolCall(
      { name: "write_file", arguments: { path: "src/main.rs", content } },
      sampleDomainGraph,
      io
    );
    expect(exec.ok).toBe(true);
    expect(exec.edgeIds).toContain("e6");
    expect(exec.edgeIds).toContain("e2");
    expect(io.writes).toEqual(["src/main.rs"]);
    expect(await io.readTextFile("src/main.rs")).toBe(content);
    expect(exec.message).toMatch(/readback matches/);
  });

  it("refuses bash outside the existing allowlist and still reports the platform result", async () => {
    const io = memoryIo({});
    const exec = await executeToolCall(
      { name: "bash", arguments: { command: "rm -rf /" } },
      sampleDomainGraph,
      io
    );
    expect(exec.refused).toBe(true);
    expect(exec.ok).toBe(false);
    expect(io.commands).toEqual(["rm -rf /"]);
    expect(exec.edgeIds).toContain("e3");
    expect(exec.message).toMatch(/allowlist/i);
  });

  it("runs an allowlisted bash command", async () => {
    const io = memoryIo({});
    const exec = await executeToolCall(
      { name: "bash", arguments: { command: "cargo check" } },
      sampleDomainGraph,
      io
    );
    expect(exec.ok).toBe(true);
    expect(exec.output).toContain("cargo check");
  });

  it("refuses an unknown tool with an explanation and no I/O", async () => {
    const io = memoryIo({ "Cargo.toml": "x" });
    const plan = planToolCall({ name: "web_search", arguments: { q: "x" } }, sampleDomainGraph);
    expect(plan.ok).toBe(false);
    const exec = await executeToolCall({ name: "web_search", arguments: { q: "x" } }, sampleDomainGraph, io);
    expect(exec.refused).toBe(true);
    expect(exec.message).toMatch(/read_file, write_file, and bash/);
    expect(io.commands).toEqual([]);
    expect(io.writes).toEqual([]);
  });

  it("refuses absolute paths and parent segments", () => {
    const abs = planToolCall({ name: "read_file", arguments: { path: "/etc/passwd" } }, sampleDomainGraph);
    const parent = planToolCall(
      { name: "write_file", arguments: { path: "src/../Cargo.toml", content: "x" } },
      sampleDomainGraph
    );
    expect(abs.ok).toBe(false);
    expect(parent.ok).toBe(false);
  });
});

describe("tool call lines", () => {
  it("parses a stdio tool_call, including a quoted echo line", () => {
    const line = `'{"type":"tool_call","name":"read_file","arguments":{"path":"Cargo.toml"}}'`;
    const call = parseToolCallLine(line);
    expect(call?.name).toBe("read_file");
    expect(call?.arguments.path).toBe("Cargo.toml");
  });

  it("does not treat the demo transcript as a proposal", () => {
    const line = '{"kind":"tool","label":"read_file","detail":"src/main.rs","nodeId":"tool-1"}';
    expect(parseToolCallLine(line)).toBeNull();
  });
});

describe("scripted loop", () => {
  it("stops on reject and does not run later steps", async () => {
    const seen: string[] = [];
    const result = await runScriptedLoop({
      sessionId: "s",
      signal: new AbortController().signal,
      onEvents: () => undefined,
      runCall: async (call) => {
        seen.push(call.name);
        return call.name === "bash" ? "rejected" : "ran";
      },
    });
    expect(result).toBe("rejected");
    expect(seen).toEqual(["read_file", "bash"]);
    expect(SCRIPTED_KERNEL_STEPS.some((s) => s.call?.name === "write_file")).toBe(true);
  });
});

describe("grok response protocol", () => {
  it("reads call_id rather than the fc_ item id", () => {
    const parsed = parseGrokResponse(
      JSON.stringify({
        id: "resp_1",
        output: [
          {
            type: "function_call",
            id: "fc_9a1e6c0e_0",
            call_id: "call-5faadddf-0",
            name: "read_file",
            arguments: "{\"path\":\"Cargo.toml\"}",
          },
        ],
      })
    );
    expect(parsed.ok).toBe(true);
    expect(parsed.calls).toEqual([
      { callId: "call-5faadddf-0", name: "read_file", arguments: { path: "Cargo.toml" } },
    ]);
    const next = appendToolResults(parsed.outputItems.length ? [{ role: "user", content: "hi" }] : [], parsed.outputItems, [
      { callId: parsed.calls[0].callId, output: "ok" },
    ]);
    const last = next[next.length - 1] as { call_id: string; type: string };
    expect(last.type).toBe("function_call_output");
    expect(last.call_id).toBe("call-5faadddf-0");
    expect(last.call_id.startsWith("fc_")).toBe(false);
  });

  it("picks a text grok id and redacts a key", () => {
    const choice = chooseTextGrokModel({
      data: [{ id: "grok-imagine" }, { id: "grok-2-latest" }, { id: "other" }],
    });
    expect(choice.model).toBe("grok-2-latest");
    expect(redactSecret("bad key sk-test in body", "sk-test")).toBe("bad key [redacted] in body");
  });
});

describe("harness files", () => {
  it("round-trips a done mark through feature_list.json", () => {
    const raw = readFileSync(path.join(root, "feature_list.json"), "utf8");
    const parsed = parseFeatureList(raw);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const doc = JSON.parse(JSON.stringify(parsed.doc)) as typeof parsed.doc;
    const blocked = applyFeatureStatus(doc, "CP23", "done", "   ");
    expect(blocked.ok).toBe(false);
    const applied = applyFeatureStatus(doc, "CP23", "done", "browser reload showed CP23 done");
    expect(applied.ok).toBe(true);
    const again = parseFeatureList(serializeFeatureList(doc));
    expect(again.ok).toBe(true);
    if (!again.ok) return;
    expect(again.doc.features.find((f) => f.id === "CP23")?.status).toBe("done");
    expect(again.doc.features.find((f) => f.id === "CP23")?.evidence).toMatch(/browser reload/);
    expect(again.doc.features.find((f) => f.id === "H001")?.status).toBe("done");
  });

  it("keeps one in_progress feature", () => {
    const raw = readFileSync(path.join(root, "feature_list.json"), "utf8");
    const parsed = parseFeatureList(raw);
    if (!parsed.ok) throw new Error(parsed.reason);
    const doc = JSON.parse(JSON.stringify(parsed.doc)) as typeof parsed.doc;
    applyFeatureStatus(doc, "CP23", "in_progress");
    applyFeatureStatus(doc, "H002", "in_progress");
    const active = doc.features.filter((f) => f.status === "in_progress").map((f) => f.id);
    expect(active).toEqual(["H002"]);
    expect(doc.features.find((f) => f.id === "CP23")?.status).toBe("todo");
  });

  it("patches progress.md and a cold read restores the next step", () => {
    const raw = readFileSync(path.join(root, "progress.md"), "utf8");
    const before = parseProgress(raw);
    expect(before.nextExact.length).toBeGreaterThan(0);
    const patched = patchProgress(
      raw,
      { ...before, nextExact: "Reload the Tasks view and confirm this sentence.", activeFeature: "CP23 title" },
      "GUI saved next exact."
    );
    const restored = parseProgress(patched);
    expect(restored.nextExact).toBe("Reload the Tasks view and confirm this sentence.");
    expect(restored.activeFeature).toBe("CP23 title");
    expect(patched).toContain("## Recent");
    expect(patched).toContain("GUI saved next exact.");
    expect(patched).toContain("2026-11-21");
  });

  it("accepts the harness contract filenames and rejects traversal", () => {
    expect(parseHarnessFileName("/feature_list.json")).toBe("feature_list.json");
    expect(parseHarnessFileName("progress.md")).toBe("progress.md");
    expect(parseHarnessFileName("session-handoff.md")).toBe("session-handoff.md");
    expect(parseHarnessFileName("runs.md")).toBe("runs.md");
    expect(parseHarnessFileName("../feature_list.json")).toBeNull();
    expect(parseHarnessFileName("feature_list.json/../../etc/passwd")).toBeNull();
    expect(parseHarnessFileName("src/main.rs")).toBeNull();
    expect(parseXaiProxyPath("/responses")).toBe("/v1/responses");
    expect(parseXaiProxyPath("/models")).toBe("/v1/models");
    expect(parseXaiProxyPath("/chat/completions")).toBeNull();
  });
});

describe("approval queue", () => {
  it("resolves approve and reject without executing anything itself", async () => {
    resetApprovalQueueForTests();
    const pending = requestApproval({
      sessionId: "s1",
      source: "test",
      call: { name: "read_file", arguments: { path: "Cargo.toml" } },
      summary: "read",
      allowNote: "note",
    });
    decideApproval("approve");
    await expect(pending).resolves.toBe("approve");

    const rejected = requestApproval({
      sessionId: "s1",
      source: "test",
      call: { name: "bash", arguments: { command: "pwd" } },
      summary: "bash",
      allowNote: "note",
    });
    decideApproval("reject");
    await expect(rejected).resolves.toBe("reject");
    resetApprovalQueueForTests();
  });
});
