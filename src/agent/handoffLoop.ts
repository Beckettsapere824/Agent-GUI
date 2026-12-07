import type { NormalizedEvent } from "../runtime/transcript";
import { useGraphStore } from "../store/graphStore";
import { commitHandoff, requestHandoffApproval } from "./handoff";
import { DEFAULT_HANDOFF_SUMMARY, ownershipCardFields, type HandoffCard } from "./handoffModel";
import { useOwnershipStore } from "../store/ownershipStore";

export interface HandoffLoopOptions {
  sessionId: string;
  signal: AbortSignal;
  summary?: string;
  fromNodeId?: string;
  toNodeId?: string;
  onEvents: (events: NormalizedEvent[]) => void;
  /** Test double. Production writes the graph and the harness files. */
  settle?: (card: HandoffCard) => void | Promise<void>;
}

/**
 * One runtime handoff. Two agent nodes, one task card, the same approval
 * gate as a tool call. Reject and cancel do not move ownership.
 */
export async function runHandoffLoop(
  opts: HandoffLoopOptions
): Promise<"done" | "rejected" | "cancelled" | "error"> {
  const agents = useGraphStore.getState().graph.nodes.filter((n) => n.kind === "agent");
  const from = agents.find((a) => a.id === opts.fromNodeId) ?? agents[0];
  const to =
    agents.find((a) => a.id === opts.toNodeId && a.id !== from?.id) ??
    agents.find((a) => a.id !== from?.id);

  if (!from || !to) {
    opts.onEvents([
      {
        kind: "error",
        label: "handoff",
        detail: "Need two agent nodes on the graph before a task can move.",
        step: {
          input: opts.summary ?? "",
          output: "Need two agent nodes. Ownership did not move.",
        },
      },
    ]);
    return "error";
  }

  const summary = (opts.summary ?? DEFAULT_HANDOFF_SUMMARY).trim();
  if (!summary) {
    opts.onEvents([
      {
        kind: "error",
        label: "handoff",
        detail: "Handoff summary is empty.",
        nodeId: from.id,
        step: { input: "", output: "Empty summary. Ownership did not move.", targetNodeId: from.id },
      },
    ]);
    return "error";
  }

  opts.onEvents([
    {
      kind: "think",
      label: `Hand off to ${to.data.label}`,
      detail: summary,
      nodeId: from.id,
      nodeIds: [to.id],
      step: { input: summary, output: "", targetNodeId: to.id },
    },
  ]);

  if (opts.signal.aborted) return "cancelled";

  const decision = await requestHandoffApproval(
    {
      sessionId: opts.sessionId,
      fromNodeId: from.id,
      toNodeId: to.id,
      fromLabel: from.data.label,
      toLabel: to.data.label,
      summary,
    },
    opts.signal
  );

  const status = decision === "approve" ? "accepted" : decision === "reject" ? "rejected" : "cancelled";
  const card: HandoffCard = {
    fromNodeId: from.id,
    toNodeId: to.id,
    fromLabel: from.data.label,
    toLabel: to.data.label,
    summary,
    status,
    sessionId: opts.sessionId,
    ownerNodeId: status === "accepted" ? to.id : "",
    ...ownershipCardFields(useOwnershipStore.getState().ownership),
  };
  if (status === "accepted") {
    const ownershipStore = useOwnershipStore.getState();
    const currentOwner = ownershipStore.currentOwner();
    if (currentOwner && currentOwner !== from.id) {
      opts.onEvents([{
        kind: "error",
        label: "handoff",
        detail: `${currentOwner} owns this handoff. Ownership did not move.`,
        nodeId: currentOwner,
        step: { input: summary, output: "Ownership did not move.", targetNodeId: currentOwner },
      }]);
      return "error";
    }
    if (!currentOwner) {
      ownershipStore.replaceOwnership({
        ownerNodeId: from.id,
        queuedNodeIds: [],
        history: [],
        updatedAt: "",
      });
    }
    const result = ownershipStore.delegate(from.id, to.id);
    if (!result.ok) {
      opts.onEvents([{
        kind: "error",
        label: "handoff",
        detail: result.error,
        nodeId: to.id,
        step: { input: summary, output: result.error, targetNodeId: to.id },
      }]);
      return "error";
    }
    Object.assign(card, ownershipCardFields(ownershipStore.ownership));
  }

  const output =
    status === "accepted"
      ? `accepted\nowner: ${to.id} ${to.data.label}\nfrom: ${from.id} ${from.data.label}`
      : status === "rejected"
        ? "rejected. Ownership did not move. The handoff did not run."
        : "cancelled. Ownership did not move.";

  opts.onEvents([
    {
      kind: status === "accepted" ? "think" : "error",
      label: status === "accepted" ? `owns · ${to.data.label}` : status,
      detail: output,
      nodeId: to.id,
      nodeIds: [from.id],
      step: { input: summary, output, targetNodeId: to.id },
    },
  ]);

  await (opts.settle ?? commitHandoff)(card);
  if (status === "accepted") return "done";
  if (status === "rejected") return "rejected";
  return "cancelled";
}
