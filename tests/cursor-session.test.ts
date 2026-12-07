import { beforeEach, describe, expect, it, vi } from "vitest";
import { CursorSession } from "../src/agent/CursorSession";
import { decideApproval, resetApprovalQueueForTests, useApprovalStore } from "../src/agent/approval";
import type { NormalizedEvent } from "../src/runtime/transcript";

const state = vi.hoisted(() => ({
  writes: [] as string[],
  pending: [] as Array<{ stream: string; line: string }>,
  stop: vi.fn(async () => undefined),
  start: vi.fn(),
  emit: null as null | ((event: { stream: string; line: string }) => void),
  permissionId: 0,
  promptId: 0,
}));

vi.mock("../src/platform", () => ({
  getPlatform: async () => ({
    kind: "tauri",
    hostInfo: async () => ({ kind: "tauri", cwd: "/workspace" }),
    probeExecutable: async () => ({ found: true, path: "/bin/cursor-agent" }),
    startProcess: state.start,
    stopProcess: state.stop,
    writeProcessStdin: async (_id: string, line: string) => {
      state.writes.push(line);
      const request = JSON.parse(line) as { id?: number; method?: string; result?: { outcome?: { outcome?: string } } };
      const reply = (id: number, result: unknown) => state.pending.push({ stream: "stdout", line: JSON.stringify({ jsonrpc: "2.0", id, result }) });
      if (request.result?.outcome) {
        reply(state.permissionId, {});
        reply(state.promptId, { stopReason: "end_turn" });
      } else if (request.method === "initialize") {
        reply(request.id!, { protocolVersion: 1, agentInfo: { name: "cursor", version: "test" }, authMethods: [{ id: "cursor_login", name: "Cursor Login" }], agentCapabilities: { loadSession: true } });
      } else if (request.method === "authenticate") {
        reply(request.id!, {});
      } else if (request.method === "session/new") {
        reply(request.id!, { sessionId: "cursor-session-1" });
      } else if (request.method === "session/load") {
        reply(request.id!, {});
      } else if (request.method === "session/prompt") {
        state.promptId = request.id!;
        state.pending.push({ stream: "stdout", line: JSON.stringify({ jsonrpc: "2.0", method: "session/update", params: { sessionId: "cursor-session-1", update: { sessionUpdate: "tool_call", toolCallId: "tool-1", title: "Read package", kind: "read", status: "pending", rawInput: { path: "package.json" } } } }) });
        state.permissionId = request.id! + 1000;
        state.pending.push({ stream: "stdout", line: JSON.stringify({ jsonrpc: "2.0", id: state.permissionId, method: "session/request_permission", params: { sessionId: "cursor-session-1", toolCall: { toolCallId: "tool-1" }, options: [{ optionId: "allow", name: "Allow once", kind: "allow_once" }, { optionId: "reject", name: "Reject", kind: "reject_once" }] } }) });
      }
      const lines = state.pending.splice(0);
      queueMicrotask(() => {
        for (const event of lines) state.emit?.(event);
      });
    },
  }),
}));

beforeEach(() => {
  state.writes.length = 0;
  state.pending.length = 0;
  state.stop.mockClear();
  state.emit = null;
  resetApprovalQueueForTests();
  state.start.mockImplementation(async (args: { onLine: (event: { stream: string; line: string }) => void; onEnd: (event: { code: number; durationMs: number }) => void }) => {
    state.emit = args.onLine;
    return () => {
      state.emit = null;
      args.onEnd({ code: 0, durationMs: 1 });
    };
  });
});

async function until(predicate: () => boolean) {
  for (let attempt = 0; attempt < 500; attempt += 1) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 2));
  }
  throw new Error("condition timed out");
}

describe("Cursor ACP session", () => {
  it("initializes, prompts, returns approval, and records tool output", async () => {
    const events: NormalizedEvent[] = [];
    const session = new CursorSession({ prompt: "inspect", cwd: "/workspace" }, "cursor-test");
    const stop = session.start((batch) => events.push(...batch));
    await until(() => useApprovalStore.getState().pending?.source === "cursor-acp");
    decideApproval("approve");
    await until(() => session.info().status === "stopped");
    stop();
    const requests = state.writes.map((line) => JSON.parse(line));
    expect(requests.map((request) => request.method)).toEqual(expect.arrayContaining(["initialize", "authenticate", "session/new", "session/prompt"]));
    const permission = requests.find((request) => request.result?.outcome?.outcome === "selected");
    expect(permission.result.outcome.optionId).toBe("allow");
    expect(events.some((event) => event.label === "Read package")).toBe(true);
    expect(events.some((event) => event.label === "Cursor finished · end_turn")).toBe(true);
    expect(state.stop).toHaveBeenCalledWith("cursor-test");
  });

  it("returns the reject option and resumes an existing session", async () => {
    const session = new CursorSession({ prompt: "continue", cwd: "/workspace", resumeSessionId: "cursor-session-1" }, "cursor-resume");
    session.start(() => undefined);
    await until(() => useApprovalStore.getState().pending?.source === "cursor-acp");
    decideApproval("reject");
    await until(() => session.info().status === "stopped");
    const requests = state.writes.map((line) => JSON.parse(line));
    expect(requests.map((request) => request.method)).toContain("session/load");
    expect(requests.map((request) => request.method)).not.toContain("session/new");
    expect(requests.find((request) => request.result?.outcome?.outcome === "selected").result.outcome.optionId).toBe("reject");
  });

  it("cancels a pending permission when stopped", async () => {
    const session = new CursorSession({ prompt: "stop", cwd: "/workspace" }, "cursor-cancel");
    session.start(() => undefined);
    await until(() => useApprovalStore.getState().pending?.source === "cursor-acp");
    session.stop();
    await until(() => state.writes.some((line) => JSON.parse(line).result?.outcome?.outcome === "cancelled"));
    expect(session.info().status).toBe("stopped");
  });
});
