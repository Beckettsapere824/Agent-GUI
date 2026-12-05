import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { decideApproval, requestApproval, resetApprovalQueueForTests } from "../src/agent/approval";
import { agentRuntime } from "../src/agent/runtime";
import { runHandoffLoop } from "../src/agent/handoffLoop";
import { applyHandoffToGraph, type HandoffCard } from "../src/agent/handoffModel";
import { sampleDomainGraph } from "../src/domain/sampleGraph";
import {
  escapeTraceField,
  mergeSteps,
  parseSessionHandoff,
  patchSessionHandoff,
  type AgentHandoffState,
  type TraceStep,
} from "../src/harness/sessionHandoffDoc";
import { prependRunEntry } from "../src/harness/runsDoc";
import { checkCommand } from "../src/platform/allowlist";
import { extractBlockingToolCall, STDIO_TOOL_WAIT_COMMAND } from "../src/platform/stdioWait";
import { webPlatform } from "../src/platform/web";
import { formatStepClipboard, resolveStep } from "../src/runtime/stepDetail";
import type { ActivityEvent } from "../src/store/activityStore";
import { formatToolResultLine } from "../src/tools/stdioResult";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const card: AgentHandoffState = {
  from: "agent-1",
  to: "agent-2",
  fromLabel: "Coding Agent",
  toLabel: "Reviewer",
  summary: "Review the Cargo.toml read and own the next step.",
  status: "accepted",
  session: "sess-handoff",
  owner: "agent-2",
};

const step: TraceStep = {
  ts: "2026-12-05T17:00:00Z",
  action: "tool",
  kind: "read",
  label: "read_file",
  input: '{\n  "path": "Cargo.toml"\n}',
  output: "reads e7 → Cargo.toml · 42 bytes\n[package]\nname = \"demo\"",
  target: "tool-1",
  session: "sess-1",
};

describe("session-handoff trace", () => {
  it("round-trips a handoff card and a multiline step without dropping the contract sections", () => {
    const raw = readFileSync(path.join(root, "session-handoff.md"), "utf8");
    expect(raw).toMatch(/Timing/);
    expect(raw).toMatch(/Resume checklist/);
    expect(raw).toMatch(/Known failure/);

    const patched = patchSessionHandoff(raw, card, [step]);
    expect(patched).toContain("## Timing");
    expect(patched).toContain("## Resume checklist");
    expect(patched).toContain("## Known failure modes");
    expect(patched).toContain("## What was done");

    const restored = parseSessionHandoff(patched);
    expect(restored.handoffPresent).toBe(true);
    expect(restored.handoff).toEqual(card);
    expect(restored.steps).toHaveLength(1);
    expect(restored.steps[0]).toEqual(step);
    expect(restored.steps[0].output).toContain("\n[package]");
    expect(restored.steps[0].input).toContain("\n");
  });

  it("restores inspectable fields from the file text alone", () => {
    const file = patchSessionHandoff("# session-handoff.md\n\n## Timing\n\nstays\n", card, [step]);
    const restored = parseSessionHandoff(file);
    const event: ActivityEvent = {
      id: "restored-0",
      ts: Date.parse(restored.steps[0].ts),
      kind: "read",
      label: restored.steps[0].label,
      nodeId: restored.steps[0].target,
      sessionId: restored.steps[0].session,
      step: {
        input: restored.steps[0].input,
        output: restored.steps[0].output,
        targetNodeId: restored.steps[0].target,
        sessionId: restored.steps[0].session,
      },
    };
    const view = resolveStep(event);
    expect(view.input).toContain("Cargo.toml");
    expect(view.output).toContain("42 bytes");
    expect(view.targetNodeId).toBe("tool-1");
    expect(view.sessionId).toBe("sess-1");
    expect(formatStepClipboard(event)).toContain("target node: tool-1");
    expect(formatStepClipboard(event)).toContain("session id: sess-1");
    expect(restored.handoff.owner).toBe("agent-2");
    expect(restored.handoff.status).toBe("accepted");
  });

  it("escapes backslashes and keeps newer steps first", () => {
    expect(escapeTraceField("a\\b\nc")).toBe("a\\\\b\\nc");
    const older: TraceStep = { ...step, ts: "2026-12-05T16:00:00Z", label: "older" };
    const newer: TraceStep = { ...step, ts: "2026-12-05T18:00:00Z", label: "newer" };
    const merged = mergeSteps([newer], [step, older]);
    expect(merged.map((s) => s.label)).toEqual(["newer", "read_file", "older"]);
  });
});

describe("agent handoff", () => {
  const accepted: HandoffCard = {
    fromNodeId: "agent-1",
    toNodeId: "agent-2",
    fromLabel: "Coding Agent",
    toLabel: "Reviewer",
    summary: "Own the next step.",
    status: "accepted",
    sessionId: "sess-h",
    ownerNodeId: "agent-2",
  };

  it("stamps ownership on accept and leaves the graph unchanged on reject", () => {
    const passed = applyHandoffToGraph(sampleDomainGraph, accepted);
    expect(passed.nodes.find((n) => n.id === "agent-2")?.data.attribution).toMatch(/owns · from Coding Agent/);
    expect(passed.nodes.find((n) => n.id === "agent-2")?.data.attribution).toContain("Own the next step.");
    expect(passed.nodes.find((n) => n.id === "agent-1")?.data.attribution).toBe("handed to Reviewer");
    expect(passed.edges.some((e) => e.source === "agent-1" && e.target === "agent-2")).toBe(true);

    const rejected = applyHandoffToGraph(passed, { ...accepted, status: "rejected", ownerNodeId: "" });
    expect(rejected.nodes.find((n) => n.id === "agent-2")?.data.attribution ?? "").toBe("");
    expect(rejected.nodes.find((n) => n.id === "agent-1")?.data.attribution ?? "").toBe("");

    const untouched = applyHandoffToGraph(sampleDomainGraph, {
      ...accepted,
      status: "cancelled",
      ownerNodeId: "",
    });
    expect(untouched).toBe(sampleDomainGraph);
  });

  it("reject and cancel do not move ownership", async () => {
    resetApprovalQueueForTests();
    const rejected = runHandoffLoop({
      sessionId: "sess-reject",
      signal: new AbortController().signal,
      onEvents: () => undefined,
      settle: (settled) => {
        expect(settled.status).toBe("rejected");
        expect(settled.ownerNodeId).toBe("");
        const next = applyHandoffToGraph(sampleDomainGraph, settled);
        expect(next).toBe(sampleDomainGraph);
      },
    });
    decideApproval("reject");
    await expect(rejected).resolves.toBe("rejected");

    const ac = new AbortController();
    const cancelled = runHandoffLoop({
      sessionId: "sess-cancel",
      signal: ac.signal,
      onEvents: () => undefined,
      settle: (settled) => {
        expect(settled.status).toBe("cancelled");
        expect(applyHandoffToGraph(sampleDomainGraph, settled)).toBe(sampleDomainGraph);
      },
    });
    ac.abort();
    await expect(cancelled).resolves.toBe("cancelled");
    resetApprovalQueueForTests();
  });

  it("approve records the receiver as owner", async () => {
    resetApprovalQueueForTests();
    let seen: HandoffCard | null = null;
    const pending = runHandoffLoop({
      sessionId: "sess-ok",
      signal: new AbortController().signal,
      summary: "Own the next step.",
      onEvents: () => undefined,
      settle: (settled) => {
        seen = settled;
      },
    });
    decideApproval("approve");
    await expect(pending).resolves.toBe("done");
    expect(seen?.status).toBe("accepted");
    expect(seen?.ownerNodeId).toBe("agent-2");
    expect(seen?.fromNodeId).toBe("agent-1");
    const graph = applyHandoffToGraph(sampleDomainGraph, seen!);
    expect(graph.nodes.find((n) => n.id === "agent-2")?.data.attribution).toMatch(/^owns/);
    resetApprovalQueueForTests();
  });
});

describe("stdio tool result", () => {
  it("formats one tool_result line and the wait command stays allowlisted", () => {
    const line = formatToolResultLine(
      { name: "read_file", arguments: { path: "Cargo.toml" }, callId: "c1" },
      { ok: true, output: "reads e7\n[package]" }
    );
    const parsed = JSON.parse(line) as { type: string; name: string; ok: boolean; output: string; call_id: string };
    expect(parsed.type).toBe("tool_result");
    expect(parsed.name).toBe("read_file");
    expect(parsed.ok).toBe(true);
    expect(parsed.call_id).toBe("c1");
    expect(parsed.output).toContain("[package]");
    expect(line.includes("\n")).toBe(false);

    expect(checkCommand(STDIO_TOOL_WAIT_COMMAND).ok).toBe(true);
    expect(extractBlockingToolCall(STDIO_TOOL_WAIT_COMMAND)).toContain("read_file");
    expect(extractBlockingToolCall("cargo check")).toBeNull();
  });

  it("web stdio holds after a tool_call and accepts one stdin line", async () => {
    const lines: string[] = [];
    let ended: number | null = null;
    const stop = await webPlatform.streamCommand(
      "s-web",
      STDIO_TOOL_WAIT_COMMAND,
      undefined,
      (ev) => lines.push(`${ev.stream}:${ev.line}`),
      (ev) => {
        ended = ev.code;
      }
    );
    expect(lines[0]).toContain("read_file");
    expect(ended).toBeNull();
    const wrote = await webPlatform.writeStreamStdin("s-web", '{"type":"tool_result","ok":true}');
    expect(wrote.written).toBe(true);
    expect(wrote.note).toMatch(/synthetic stdin/);
    expect(ended).toBe(0);
    stop();
    expect(ended).toBe(0);

    let cargo: number | null = null;
    const stopCargo = await webPlatform.streamCommand(
      "s-cargo",
      "cargo check",
      undefined,
      () => undefined,
      (ev) => {
        cargo = ev.code;
      }
    );
    await new Promise((r) => setTimeout(r, 80));
    expect(cargo).toBe(0);
    stopCargo();
  });
});

describe("runs.md handoff entry", () => {
  it("prepends an entry and keeps the older log", () => {
    const raw = readFileSync(path.join(root, "runs.md"), "utf8");
    const next = prependRunEntry(raw, {
      date: "2026-12-05",
      title: "agent handoff Coding Agent → Reviewer",
      feature: "handoff",
      outcome: "accepted",
      advanced: "Own the next step.",
      quality: "clean",
      notes: "session sess-h. owner agent-2.",
    });
    expect(next.indexOf("agent handoff Coding Agent")).toBeLessThan(next.indexOf("kernel slice"));
    expect(next).toContain("**Outcome:** accepted");
    expect(next).toContain("kernel slice");
  });
});

describe("session ids", () => {
  it("gives the scripted loop and the handoff different ids", () => {
    const first = agentRuntime.attachScriptedLoop("loop-a");
    const second = agentRuntime.attachHandoff({ label: "handoff-b", summary: "Own the next step." });
    expect(first.info().id).toMatch(/^sess-/);
    expect(second.info().id).toMatch(/^sess-/);
    expect(second.info().id).not.toBe(first.info().id);
    agentRuntime.detach(first.info().id);
    agentRuntime.detach(second.info().id);
  });
});
describe("approval request still accepts a tool call", () => {
  it("resolves approve for a tool-shaped request", async () => {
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
    resetApprovalQueueForTests();
  });
});
