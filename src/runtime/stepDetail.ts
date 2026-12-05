import type { ActivityEvent } from "../store/activityStore";

/** Fields a click must show. Empty strings mean the event did not record that part. */
export interface StepDetail {
  input: string;
  output: string;
  targetNodeId?: string;
  sessionId?: string;
}

export function resolveStep(event: ActivityEvent): StepDetail {
  const step = event.step;
  return {
    input: step?.input ?? event.detail ?? "",
    output: step?.output ?? "",
    targetNodeId: step?.targetNodeId ?? event.nodeId,
    sessionId: step?.sessionId ?? event.sessionId,
  };
}

export function eventTouchesNode(event: ActivityEvent, nodeId: string): boolean {
  if (event.nodeId === nodeId) return true;
  if (event.step?.targetNodeId === nodeId) return true;
  return (event.relatedNodeIds ?? []).includes(nodeId);
}

export function formatStepClipboard(event: ActivityEvent): string {
  const step = resolveStep(event);
  return [
    `input:\n${step.input}`,
    `output:\n${step.output}`,
    `target node: ${step.targetNodeId ?? ""}`,
    `session id: ${step.sessionId ?? ""}`,
  ].join("\n\n");
}
