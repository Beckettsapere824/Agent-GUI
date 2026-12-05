import { create } from "zustand";
import { immer } from "zustand/middleware/immer";
import type { StepDetail } from "../runtime/stepDetail";
import { DEMO_TRANSCRIPT, parseTranscript, type NormalizedEvent } from "../runtime/transcript";

export type ActivityKind = "read" | "write" | "tool" | "think" | "error";

export interface ActivityEvent {
  id: string;
  ts: number;
  kind: ActivityKind;
  nodeId?: string;
  label: string;
  detail?: string;
  /** Owning session when produced by AgentRuntime. */
  sessionId?: string;
  /** Semantic edges this event lit (uses / reads / writes). */
  edgeIds?: string[];
  /** Other nodes this step also touched (the sender of a handoff, a file). */
  relatedNodeIds?: string[];
  /** Present when the event recorded enough to debug a tool or handoff. */
  step?: StepDetail;
}

interface ActivityState {
  events: ActivityEvent[];
  activeNodeIds: Record<string, number>;
  activeEdgeIds: Record<string, number>;
  running: boolean;
  mode: "live" | "replay" | "idle";
  replayIndex: number;
  /** null = show all sessions */
  filterSessionId: string | null;
  /** Event open in the step inspector. */
  selectedEventId: string | null;
  setFilterSessionId: (id: string | null) => void;
  selectEvent: (id: string | null) => void;
  replaceTrace: (events: ActivityEvent[]) => void;
  push: (
    e: Omit<ActivityEvent, "id" | "ts"> & {
      ts?: number;
      /** Extra nodes to light besides nodeId. */
      nodeIds?: string[];
      holdMs?: number;
    }
  ) => void;
  tick: () => void;
  clear: () => void;
  setRunning: (v: boolean) => void;
  loadEvents: (items: NormalizedEvent[], sessionId?: string) => void;
  startReplay: (items?: NormalizedEvent[], stepMs?: number) => () => void;
  startDemoFromTranscript: () => () => void;
  filteredEvents: () => ActivityEvent[];
}

let seq = 0;
let replayTimers: number[] = [];

function clearReplayTimers() {
  for (const t of replayTimers) clearTimeout(t);
  replayTimers = [];
}

export const useActivityStore = create<ActivityState>()(
  immer((set, get) => ({
    events: [],
    activeNodeIds: {},
    activeEdgeIds: {},
    running: false,
    mode: "idle",
    replayIndex: 0,
    filterSessionId: null,
    selectedEventId: null,

    setFilterSessionId: (id) =>
      set((state) => {
        state.filterSessionId = id;
      }),

    selectEvent: (id) =>
      set((state) => {
        state.selectedEventId = id;
      }),

    replaceTrace: (events) =>
      set((state) => {
        state.events = events;
        state.selectedEventId = null;
        state.mode = "idle";
        state.running = false;
      }),

    filteredEvents: () => {
      const { events, filterSessionId } = get();
      if (!filterSessionId) return events;
      return events.filter((e) => !e.sessionId || e.sessionId === filterSessionId);
    },

    push: (e) =>
      set((state) => {
        const id = `evt-${++seq}`;
        const ts = e.ts ?? Date.now();
        const hold = e.holdMs ?? 1800;
        const extra = e.nodeIds;
        const related = (e.nodeIds ?? []).filter((n) => n && n !== e.nodeId);
        state.events.unshift({
          id,
          ts,
          kind: e.kind,
          label: e.label,
          detail: e.detail,
          nodeId: e.nodeId,
          sessionId: e.sessionId,
          edgeIds: e.edgeIds,
          relatedNodeIds: related.length ? related : undefined,
          step: e.step
            ? {
                input: e.step.input,
                output: e.step.output,
                targetNodeId: e.step.targetNodeId ?? e.nodeId,
                sessionId: e.step.sessionId ?? e.sessionId,
              }
            : undefined,
        });
        if (state.events.length > 200) state.events.length = 200;
        const until = ts + hold;
        const ids = [e.nodeId, ...(extra ?? [])].filter((n): n is string => !!n);
        for (const nodeId of ids) state.activeNodeIds[nodeId] = until;
        for (const edgeId of e.edgeIds ?? []) state.activeEdgeIds[edgeId] = until;
      }),

    tick: () =>
      set((state) => {
        const now = Date.now();
        for (const k of Object.keys(state.activeNodeIds)) {
          if (state.activeNodeIds[k] < now) delete state.activeNodeIds[k];
        }
        for (const k of Object.keys(state.activeEdgeIds)) {
          if (state.activeEdgeIds[k] < now) delete state.activeEdgeIds[k];
        }
      }),

    clear: () =>
      set((state) => {
        clearReplayTimers();
        state.events = [];
        state.activeNodeIds = {};
        state.activeEdgeIds = {};
        state.running = false;
        state.mode = "idle";
        state.replayIndex = 0;
        state.selectedEventId = null;
      }),

    setRunning: (v) =>
      set((state) => {
        state.running = v;
        if (!v && state.mode !== "idle") state.mode = "idle";
      }),

    loadEvents: (items, sessionId) =>
      set((state) => {
        clearReplayTimers();
        state.events = [];
        state.activeNodeIds = {};
        state.activeEdgeIds = {};
        state.running = false;
        state.mode = "idle";
        state.replayIndex = 0;
        state.selectedEventId = null;
        const base = Date.now();
        items.forEach((e, i) => {
          const id = `evt-${++seq}`;
          state.events.push({
            id,
            ts: e.ts ?? base - (items.length - i) * 1000,
            kind: e.kind,
            label: e.label,
            detail: e.detail,
            nodeId: e.nodeId,
            sessionId,
            relatedNodeIds: e.nodeIds,
            step: e.step
              ? {
                  input: e.step.input,
                  output: e.step.output,
                  targetNodeId: e.step.targetNodeId ?? e.nodeId,
                  sessionId: e.step.sessionId ?? sessionId,
                }
              : undefined,
          });
        });
        state.events.reverse();
      }),

    startReplay: (items, stepMs = 550) => {
      clearReplayTimers();
      const list =
        items ??
        get()
          .events.slice()
          .reverse()
          .map((e) => ({
            kind: e.kind,
            label: e.label,
            detail: e.detail,
            nodeId: e.nodeId,
            sessionId: e.sessionId,
            step: e.step,
            nodeIds: e.relatedNodeIds,
          }));

      set((state) => {
        state.events = [];
        state.activeNodeIds = {};
        state.activeEdgeIds = {};
        state.running = true;
        state.mode = "replay";
        state.replayIndex = 0;
      });

      const { push, setRunning } = get();
      list.forEach((e, i) => {
        const t = window.setTimeout(() => {
          push(e as Omit<ActivityEvent, "id" | "ts">);
          set((s) => {
            s.replayIndex = i + 1;
          });
          if (i === list.length - 1) setRunning(false);
        }, stepMs * (i + 1));
        replayTimers.push(t as unknown as number);
      });

      if (list.length === 0) setRunning(false);

      return () => {
        clearReplayTimers();
        setRunning(false);
      };
    },

    startDemoFromTranscript: () => {
      const parsed = parseTranscript(DEMO_TRANSCRIPT);
      return get().startReplay(parsed.events, 500);
    },
  }))
);
