import type { DomainGraph } from "../domain/types";

export const DEFAULT_HANDOFF_SUMMARY =
  "Review the Cargo.toml read and own the next step on main.rs.";

export type OwnershipAction = "queued" | "delegated" | "rejected" | "cancelled" | "completed" | "complete";

export interface OwnershipHistoryEntry {
  id: string;
  fromNodeId: string;
  toNodeId: string;
  action: OwnershipAction;
  summary: string;
  /** ISO-8601 when supplied by the caller; migrated records may be empty. */
  at: string;
}

export interface OwnershipState {
  ownerNodeId: string;
  queuedNodeIds: string[];
  history: OwnershipHistoryEntry[];
  updatedAt: string;
}

export interface OwnershipSnapshot extends OwnershipState {
  /** Participating agents, with the current owner first when one exists. */
  owners: string[];
  /** Alias for queuedNodeIds, convenient for panel consumers. */
  queue: string[];
  /** Alias for ownerNodeId, convenient for panel consumers. */
  currentOwner: string;
}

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
  /** N-agent participants, including the current owner and queued agents. */
  owners?: string[];
  queuedNodeIds?: string[];
  history?: OwnershipHistoryEntry[];
  updatedAt?: string;
}

export const EMPTY_OWNERSHIP: OwnershipState = {
  ownerNodeId: "",
  queuedNodeIds: [],
  history: [],
  updatedAt: "",
};

function uniqueIds(ids: string[]): string[] {
  return [...new Set(ids.filter((id) => id.trim().length > 0))];
}

/** Normalize foreign or migrated data before it enters the ownership store. */
export function normalizeOwnership(value: Partial<OwnershipState> | null | undefined): OwnershipState {
  const ownerNodeId = value?.ownerNodeId?.trim() ?? "";
  const queue = uniqueIds(value?.queuedNodeIds ?? []).filter((id) => id !== ownerNodeId);
  const history = Array.isArray(value?.history)
    ? value.history.filter(isOwnershipHistoryEntry).map((entry) => ({ ...entry }))
    : [];
  return {
    ownerNodeId,
    queuedNodeIds: queue,
    history,
    updatedAt: typeof value?.updatedAt === "string" ? value.updatedAt : "",
  };
}

function isOwnershipHistoryEntry(value: unknown): value is OwnershipHistoryEntry {
  if (!value || typeof value !== "object") return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.id === "string" &&
    typeof entry.fromNodeId === "string" &&
    typeof entry.toNodeId === "string" &&
    typeof entry.action === "string" &&
    ["queued", "delegated", "rejected", "cancelled", "completed", "complete"].includes(entry.action) &&
    typeof entry.summary === "string" &&
    typeof entry.at === "string"
  );
}

export function ownershipSnapshot(state: OwnershipState): OwnershipSnapshot {
  const normalized = normalizeOwnership(state);
  const owners = uniqueIds([
    normalized.ownerNodeId,
    ...normalized.queuedNodeIds,
    ...normalized.history.flatMap((entry) => [entry.fromNodeId, entry.toNodeId]),
  ]);
  return {
    ...normalized,
    owners,
    queue: [...normalized.queuedNodeIds],
    currentOwner: normalized.ownerNodeId,
  };
}

export function ownershipFromCard(card: HandoffCard): OwnershipState {
  return normalizeOwnership({
    ownerNodeId: card.ownerNodeId || card.toNodeId,
    queuedNodeIds: card.queuedNodeIds ?? [],
    history: card.history ?? [],
    updatedAt: card.updatedAt ?? "",
  });
}

export function ownershipCardFields(state: OwnershipState): Pick<
  HandoffCard,
  "owners" | "queuedNodeIds" | "history" | "updatedAt"
> {
  const snapshot = ownershipSnapshot(state);
  return {
    owners: snapshot.owners,
    queuedNodeIds: snapshot.queue,
    history: snapshot.history,
    updatedAt: snapshot.updatedAt,
  };
}

function hasOwnershipFields(card: HandoffCard): boolean {
  return (
    card.owners !== undefined ||
    card.queuedNodeIds !== undefined ||
    card.history !== undefined ||
    card.updatedAt !== undefined
  );
}

/**
 * Legacy cards retain their two-agent stamping behavior. Extended cards only
 * stamp their owner and sender; queued and unrelated agents keep their state.
 * Reject/cancel never move extended ownership. Legacy reject/cancel clear only
 * the exact pair of stamps produced by an earlier accepted card.
 */
export function applyHandoffToGraph(graph: DomainGraph, card: HandoffCard): DomainGraph {
  const extended = hasOwnershipFields(card);
  if (card.status !== "accepted") {
    if (extended) return graph;
    const fromStamp = `handed to ${card.toLabel}`;
    const toStamp = `owns · from ${card.fromLabel}\n${card.summary}`;
    let changed = false;
    const nodes = graph.nodes.map((node) => {
      if (node.kind !== "agent") return node;
      const matches =
        (node.id === card.fromNodeId && node.data.attribution === fromStamp) ||
        (node.id === card.toNodeId && node.data.attribution === toStamp);
      if (!matches) return node;
      changed = true;
      return { ...node, data: { ...node.data, attribution: "" } };
    });
    return changed ? { ...graph, nodes } : graph;
  }

  const ownerNodeId = extended ? card.ownerNodeId || card.toNodeId : card.toNodeId;
  const ownerLabel = ownerNodeId === card.toNodeId ? card.toLabel : ownerNodeId;
  const nodes = graph.nodes.map((node) => {
    if (node.kind !== "agent") return node;
    if (node.id === card.fromNodeId && node.id !== ownerNodeId) {
      return { ...node, data: { ...node.data, attribution: `handed to ${ownerLabel}` } };
    }
    if (node.id === ownerNodeId) {
      return {
        ...node,
        data: { ...node.data, attribution: `owns · from ${card.fromLabel}\n${card.summary}` },
      };
    }
    if (!extended && node.data.attribution) {
      return { ...node, data: { ...node.data, attribution: "" } };
    }
    return node;
  });

  const linked = graph.edges.some(
    (edge) => edge.source === card.fromNodeId && edge.target === ownerNodeId
  );
  const edges = linked
    ? graph.edges
    : [
        ...graph.edges,
        {
          id: `handoff-${card.fromNodeId}-${ownerNodeId}`,
          source: card.fromNodeId,
          target: ownerNodeId,
          kind: "handoff" as const,
        },
      ];

  return { nodes, edges };
}
