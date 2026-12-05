import type { ApprovalDecision } from "./approval";
import { requestApproval } from "./approval";
import { applyHandoffToGraph, type HandoffCard } from "./handoffModel";
import { persistHandoffCard } from "../harness/tracePersist";
import { useGraphStore } from "../store/graphStore";

export { applyHandoffToGraph, DEFAULT_HANDOFF_SUMMARY } from "./handoffModel";
export type { HandoffCard } from "./handoffModel";

/** Apply a settled card to the live graph, then write session-handoff.md and runs.md. */
export async function commitHandoff(card: HandoffCard): Promise<void> {
  const current = useGraphStore.getState().graph;
  const next = applyHandoffToGraph(current, card);
  if (next !== current) {
    useGraphStore.getState().replaceGraph(next);
    const focus = card.status === "accepted" ? card.toNodeId : card.fromNodeId;
    useGraphStore.getState().setSelection(focus, null);
  }
  await persistHandoffCard(card);
}

export async function requestHandoffApproval(
  card: Pick<HandoffCard, "fromNodeId" | "toNodeId" | "fromLabel" | "toLabel" | "summary" | "sessionId">,
  signal?: AbortSignal
): Promise<ApprovalDecision> {
  return requestApproval(
    {
      sessionId: card.sessionId,
      source: "handoff",
      summary: `${card.fromLabel} → ${card.toLabel}: ${card.summary}`,
      allowNote:
        "Reject does not pass the task. Ownership stays where it is. Stop cancels this handoff the same way it cancels a tool call.",
      handoff: {
        fromNodeId: card.fromNodeId,
        toNodeId: card.toNodeId,
        summary: card.summary,
      },
    },
    signal
  );
}
