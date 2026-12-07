import { create } from "zustand";
import { cancelSessionApprovals } from "../agent/approval";
import { agentRuntime } from "../agent/runtime";
import type { AgentSessionInfo, CursorAttachOptions, GrokAttachOptions } from "../agent/types";
import { autoMapEvent } from "../graph/autoMap";
import { getPlatform } from "../platform";
import type { NormalizedEvent } from "../runtime/transcript";
import { approveAndRun } from "../tools/gate";
import { scheduleTracePersist } from "../harness/tracePersist";
import { formatToolResultLine } from "../tools/stdioResult";
import type { ToolCall } from "../tools/types";
import { useActivityStore } from "./activityStore";

interface SessionState {
  sessions: AgentSessionInfo[];
  activeId: string | null;
  autoMap: boolean;
  /** When true, starting a session detaches the previous one. */
  exclusive: boolean;
  setAutoMap: (v: boolean) => void;
  setExclusive: (v: boolean) => void;
  setActive: (id: string | null) => void;
  refresh: () => void;
  startDemo: () => void;
  startScriptedLoop: () => void;
  startHandoff: (opts?: { summary?: string; fromNodeId?: string; toNodeId?: string }) => void;
  attachTail: (path: string) => Promise<void>;
  attachStdio: (command: string, cwd?: string) => Promise<void>;
  attachGrok: (opts: GrokAttachOptions) => Promise<void>;
  attachCursor: (opts: CursorAttachOptions) => Promise<void>;
  stopSession: (id: string) => void;
  stopActive: () => void;
  detachAll: () => void;
}

/** Per-session unsubscribe for event pumps. */
const unsubs = new Map<string, () => void>();

function ingest(batch: NormalizedEvent[], autoMap: boolean, sessionId: string) {
  for (const e of batch) {
    if (e.proposal) {
      void handleProposal(e.proposal, sessionId);
      continue;
    }
    let nodeId = e.nodeId;
    if (autoMap) nodeId = autoMapEvent(e) ?? nodeId;
    useActivityStore.getState().push({
      kind: e.kind,
      label: e.label,
      detail: e.detail,
      nodeId,
      nodeIds: e.nodeIds,
      sessionId,
      ts: e.ts,
      step: e.step
        ? {
            input: e.step.input,
            output: e.step.output,
            targetNodeId: e.step.targetNodeId ?? nodeId,
            sessionId,
          }
        : undefined,
    });
    if (e.step?.output) scheduleTracePersist();
  }
}

/** Stdio tool_call lines use the same approval gate and executor as the model loop. */
async function handleProposal(call: ToolCall, sessionId: string) {
  const callInput = JSON.stringify({ name: call.name, arguments: call.arguments, callId: call.callId ?? "" }, null, 2);
  useActivityStore.getState().push({
    kind: "tool",
    label: call.name,
    detail: "awaiting approval",
    sessionId,
    step: {
      input: callInput,
      output: "",
      sessionId,
    },
  });
  const result = await approveAndRun(call, sessionId, "stdio");
  if (result.decision === "approve" && result.execution) {
    const line = formatToolResultLine(call, result.execution);
    const platform = await getPlatform();
    const wrote = await platform.writeStreamStdin(sessionId, line);
    useActivityStore.getState().push({
      kind: wrote.written ? "tool" : "error",
      label: "stdin",
      detail: wrote.note,
      sessionId,
      nodeId: result.execution.nodeIds[0],
      step: {
        input: line,
        output: wrote.written ? `${wrote.note}\n${line}` : wrote.note,
        targetNodeId: result.execution.nodeIds[0],
        sessionId,
      },
    });
    scheduleTracePersist();
  }
  if (result.decision === "reject") {
    useActivityStore.getState().push({
      kind: "error",
      label: "rejected",
      detail: "Human rejected the tool call. Session stopped. The tool did not run. Stdin was not written.",
      sessionId,
      step: {
        input: callInput,
        output: "Human rejected the tool call. Session stopped. The tool did not run. Stdin was not written.",
        sessionId,
      },
    });
    scheduleTracePersist();
    useSessionStore.getState().stopSession(sessionId);
  }
  useSessionStore.getState().refresh();
}

function anyRunning(): boolean {
  return agentRuntime.listSessions().some(
    (s) => s.status === "running" || s.status === "starting"
  );
}

function bindHandle(h: {
  info: () => AgentSessionInfo;
  start: (cb: (b: NormalizedEvent[]) => void) => () => void;
  stop: () => void;
}) {
  const id = h.info().id;
  useActivityStore.setState({ running: true, mode: "live" });
  const stopPump = h.start((batch) => {
    ingest(batch, useSessionStore.getState().autoMap, id);
    const info = h.info();
    if (info.status === "stopped" || info.status === "error") {
      unsubs.delete(id);
      if (!anyRunning()) {
        useActivityStore.setState({ running: false, mode: "idle" });
      }
    }
    useSessionStore.getState().refresh();
  });
  unsubs.set(id, () => {
    stopPump();
    h.stop();
  });
  useSessionStore.setState({
    activeId: id,
    sessions: agentRuntime.listSessions(),
  });
  useActivityStore.getState().setFilterSessionId(id);
}

export const useSessionStore = create<SessionState>((set, get) => ({
  sessions: [],
  activeId: null,
  autoMap: true,
  exclusive: true,

  setAutoMap: (v) => set({ autoMap: v }),
  setExclusive: (v) => set({ exclusive: v }),
  setActive: (id) => {
    set({ activeId: id });
    if (id) useActivityStore.getState().setFilterSessionId(id);
  },

  refresh: () => set({ sessions: agentRuntime.listSessions() }),

  startDemo: () => {
    if (get().exclusive) get().stopActive();
    bindHandle(agentRuntime.attachDemo(`demo-${Date.now().toString(36).slice(-4)}`));
  },

  startScriptedLoop: () => {
    if (get().exclusive) get().stopActive();
    bindHandle(agentRuntime.attachScriptedLoop(`loop-${Date.now().toString(36).slice(-4)}`));
  },

  startHandoff: (opts) => {
    if (get().exclusive) get().stopActive();
    bindHandle(
      agentRuntime.attachHandoff({
        label: `handoff-${Date.now().toString(36).slice(-4)}`,
        summary: opts?.summary,
        fromNodeId: opts?.fromNodeId,
        toNodeId: opts?.toNodeId,
      })
    );
  },

  attachTail: async (path) => {
    if (get().exclusive) get().stopActive();
    const h = await agentRuntime.attachFileTail(path);
    bindHandle(h);
  },

  attachStdio: async (command, cwd) => {
    if (get().exclusive) get().stopActive();
    const h = await agentRuntime.attachStdio({
      command,
      cwd,
      label: command.slice(0, 32),
    });
    bindHandle(h);
  },

  attachGrok: async (opts) => {
    if (get().exclusive) get().stopActive();
    const h = await agentRuntime.attachGrok(opts);
    bindHandle(h);
  },

  attachCursor: async (opts) => {
    if (get().exclusive) get().stopActive();
    const h = await agentRuntime.attachCursor(opts);
    bindHandle(h);
  },

  stopSession: (id) => {
    cancelSessionApprovals(id);
    void import("../platform").then(async ({ getPlatform }) => {
      const platform = await getPlatform();
      await platform.stopProcess?.(id).catch(() => undefined);
    });
    const u = unsubs.get(id);
    u?.();
    unsubs.delete(id);
    agentRuntime.detach(id);
    void import("../platform").then(async ({ getPlatform }) => {
      const p = await getPlatform();
      if (p.killStream) await p.killStream(id).catch(() => undefined);
    });
    const next = agentRuntime.listSessions();
    const activeId = get().activeId === id ? next[0]?.id ?? null : get().activeId;
    if (!anyRunning()) {
      useActivityStore.setState({ running: false, mode: "idle" });
    }
    set({ sessions: next, activeId });
  },

  stopActive: () => {
    const id = get().activeId;
    if (id) {
      get().stopSession(id);
      return;
    }
    for (const s of agentRuntime.listSessions()) {
      if (s.status === "running" || s.status === "starting") {
        get().stopSession(s.id);
      }
    }
  },

  detachAll: () => {
    for (const id of [...unsubs.keys()]) {
      unsubs.get(id)?.();
      unsubs.delete(id);
    }
    for (const s of agentRuntime.listSessions()) {
      agentRuntime.detach(s.id);
      void import("../platform").then(async ({ getPlatform }) => {
        const platform = await getPlatform();
        await platform.stopProcess?.(s.id).catch(() => undefined);
        const p = await getPlatform();
        if (p.killStream) await p.killStream(s.id).catch(() => undefined);
      });
    }
    useActivityStore.setState({ running: false, mode: "idle", filterSessionId: null });
    set({ activeId: null, sessions: [] });
  },
}));
