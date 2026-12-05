import type { DomainGraph } from "../domain/types";

export const DEFAULT_HANDOFF_SUMMARY =
  "Review the Cargo.toml read and own the next step on main.rs.";

export interface HandoffCard {
  fromNodeId: string;
  toNodeId: string;
  fromLabel: string;
  toLabel: string;
  summary: string;
  status: "accepted" | "rejected" | "cancelled";
  sessionId: string;
  /** Set only when status is accepted. */
  ownerNodeId: string;
}

/**
 * Accepted cards stamp ownership on the two agents and ensure a handoff edge.
 * Reject and cancel clear a previous stamp and do not add an edge.
 * Returns the same graph reference when nothing changed.
 */
export function applyHandoffToGraph(graph: DomainGraph, card: HandoffCard): DomainGraph {
  if (card.status !== "accepted") {
    if (!graph.nodes.some((n) => n.data.attribution)) return graph;
    return {
      ...graph,
      nodes: graph.nodes.map((n) =>
        n.data.attribution ? { ...n, data: { ...n.data, attribution: "" } } : n
      ),
    };
  }

  const nodes = graph.nodes.map((n) => {
    if (n.kind !== "agent") return n;
    if (n.id === card.fromNodeId) {
      return { ...n, data: { ...n.data, attribution: `handed to ${card.toLabel}` } };
    }
    if (n.id === card.toNodeId) {
      return {
        ...n,
        data: { ...n.data, attribution: `owns · from ${card.fromLabel}\n${card.summary}` },
      };
    }
    if (n.data.attribution) return { ...n, data: { ...n.data, attribution: "" } };
    return n;
  });

  const linked = graph.edges.some((e) => e.source === card.fromNodeId && e.target === card.toNodeId);
  const edges = linked
    ? graph.edges
    : [
        ...graph.edges,
        {
          id: `handoff-${card.fromNodeId}-${card.toNodeId}`,
          source: card.fromNodeId,
          target: card.toNodeId,
          kind: "handoff" as const,
        },
      ];

  return { nodes, edges };
}
