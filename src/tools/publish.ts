import { useActivityStore } from "../store/activityStore";
import { useGraphStore } from "../store/graphStore";
import { scheduleTracePersist } from "../harness/tracePersist";
import type { ToolCall, ToolExecution } from "./types";

const HOLD_MS = 4200;

/** Record a finished tool execution on the graph and the event stream. */
export function publishExecution(exec: ToolExecution, sessionId?: string, call?: ToolCall): void {
  const graph = useGraphStore.getState();
  for (const ef of exec.effects) {
    graph.patchNodeDataSilent(ef.nodeId, { effect: ef.effect });
  }
  const primary = exec.nodeIds[0];
  const input = call
    ? JSON.stringify({ name: call.name, arguments: call.arguments, callId: call.callId ?? "" }, null, 2)
    : exec.label;
  useActivityStore.getState().push({
    kind: exec.activityKind,
    label: exec.label,
    detail: exec.message,
    nodeId: primary,
    nodeIds: exec.nodeIds.slice(1),
    edgeIds: exec.edgeIds,
    holdMs: HOLD_MS,
    sessionId,
    step: {
      input,
      output: exec.output || exec.message,
      targetNodeId: primary,
      sessionId,
    },
  });
  scheduleTracePersist();
}
