import { create } from "zustand";
import {
  EMPTY_OWNERSHIP,
  normalizeOwnership,
  ownershipSnapshot,
  type OwnershipHistoryEntry,
  type OwnershipSnapshot,
  type OwnershipState,
} from "../agent/handoffModel";
import { getPlatform } from "../platform";
import { parseSessionHandoff, patchSessionHandoff } from "../harness/sessionHandoffDoc";
import { enqueueHarnessWrite } from "../harness/tracePersist";

export type OwnershipResult =
  | { ok: true; ownership: OwnershipState }
  | { ok: false; error: string };

export type OwnershipTransition = "delegate" | "reject" | "cancel" | "complete";

export interface OwnershipStore {
  ownership: OwnershipState;
  persistenceError: string | null;
  persist: () => Promise<void>;
  persistFromCard: (card: {
    status: "accepted" | "rejected" | "cancelled";
    fromNodeId: string;
    toNodeId: string;
    summary: string;
    sessionId: string;
    ownerNodeId: string;
    queuedNodeIds?: string[];
    history?: OwnershipHistoryEntry[];
    updatedAt?: string;
  }) => Promise<void>;
  loadFromSessionHandoff: (markdown: string) => OwnershipState;
  replaceOwnership: (ownership: OwnershipState) => void;
  resetOwnership: () => void;
  enqueue: (nodeId: string) => OwnershipResult;
  delegate: (fromNodeId: string, toNodeId: string) => OwnershipResult;
  reject: (nodeId: string, fromNodeId?: string) => OwnershipResult;
  cancel: (nodeId: string, fromNodeId?: string) => OwnershipResult;
  complete: (nodeId: string) => OwnershipResult;
  transition: (
    action: OwnershipTransition,
    nodeId: string,
    fromNodeId?: string
  ) => OwnershipResult;
  snapshot: () => OwnershipSnapshot;
  currentOwner: () => string;
  queue: () => string[];
}

const HISTORY_CAP = 200;
const FILE_NAME = "session-handoff.md";
let historySequence = 0;

function cloneOwnership(ownership: OwnershipState): OwnershipState {
  return normalizeOwnership(ownership);
}

function now(previous: string): string {
  return new Date(Math.max(Date.now(), Date.parse(previous) || 0)).toISOString();
}

function nodeId(value: string): string {
  return value.trim();
}

function historyEntry(
  fromNodeId: string,
  toNodeId: string,
  action: OwnershipHistoryEntry["action"],
  summary: string,
  at: string
): OwnershipHistoryEntry {
  historySequence += 1;
  return {
    id: `ownership-${at}-${historySequence}`,
    fromNodeId,
    toNodeId,
    action,
    summary,
    at,
  };
}

function appendHistory(
  ownership: OwnershipState,
  fromNodeId: string,
  toNodeId: string,
  action: OwnershipHistoryEntry["action"],
  summary: string
): OwnershipState {
  const at = now(ownership.updatedAt);
  return {
    ...ownership,
    history: [...ownership.history, historyEntry(fromNodeId, toNodeId, action, summary, at)].slice(-HISTORY_CAP),
    updatedAt: at,
  };
}

function settledAction(action: "reject" | "cancel" | "complete"): OwnershipHistoryEntry["action"] {
  if (action === "reject") return "rejected";
  if (action === "cancel") return "cancelled";
  return "completed";
}

function enqueueNode(ownership: OwnershipState, rawNodeId: string): OwnershipResult {
  const id = nodeId(rawNodeId);
  if (!id) return { ok: false, error: "An agent node id is required." };
  if (id === ownership.ownerNodeId) {
    return { ok: false, error: `${id} already owns this handoff.` };
  }
  if (ownership.queuedNodeIds.includes(id)) {
    return { ok: false, error: `${id} is already queued.` };
  }
  return {
    ok: true,
    ownership: {
      ...appendHistory(ownership, ownership.ownerNodeId, id, "queued", `Queued ${id}.`),
      queuedNodeIds: [...ownership.queuedNodeIds, id],
    },
  };
}

function delegateTo(ownership: OwnershipState, rawFrom: string, rawTo: string): OwnershipResult {
  const from = nodeId(rawFrom);
  const to = nodeId(rawTo);
  if (!from) return { ok: false, error: "The current owner node id is required." };
  if (!to) return { ok: false, error: "A destination agent node id is required." };
  if (ownership.ownerNodeId && from !== ownership.ownerNodeId) {
    return {
      ok: false,
      error: `${from} does not own this handoff; ${ownership.ownerNodeId} does.`,
    };
  }
  if (from === to) return { ok: false, error: "Ownership cannot be delegated to the same agent." };

  const next = appendHistory(ownership, from, to, "delegated", `Delegated to ${to}.`);
  return {
    ok: true,
    ownership: {
      ...next,
      ownerNodeId: to,
      queuedNodeIds: ownership.queuedNodeIds.filter((id) => id !== to),
    },
  };
}

function settleAgent(
  ownership: OwnershipState,
  action: "reject" | "cancel" | "complete",
  rawNodeId: string,
  rawFrom?: string
): OwnershipResult {
  const id = nodeId(rawNodeId);
  const from = nodeId(rawFrom ?? "");
  if (!id) return { ok: false, error: "An agent node id is required." };
  if (action === "complete") {
    if (id !== ownership.ownerNodeId) {
      return { ok: false, error: `${id} does not own this handoff.` };
    }
  } else if (rawFrom !== undefined && from === ownership.ownerNodeId && id !== ownership.ownerNodeId) {
    return enqueueNode(ownership, id);
  }
  if (from && from !== id && from !== ownership.ownerNodeId) {
    return { ok: false, error: `${from} is not the current owner.` };
  }
  if (id !== ownership.ownerNodeId) {
    return {
      ok: false,
      error: ownership.queuedNodeIds.includes(id)
        ? `${id} is queued and does not own this handoff.`
        : `${id} does not own this handoff.`,
    };
  }

  const summary = action === "complete"
    ? `Completed by ${id}.`
    : `${action === "reject" ? "Rejected" : "Cancelled"} by ${id}.`;
  const next = appendHistory(
    ownership,
    from || ownership.ownerNodeId,
    id,
    settledAction(action),
    summary
  );
  const queue = ownership.queuedNodeIds.filter((queuedId) => queuedId !== id);
  return {
    ok: true,
    ownership: {
      ...next,
      ownerNodeId: action === "complete" ? queue[0] ?? "" : ownership.ownerNodeId,
      queuedNodeIds: action === "complete" ? queue : ownership.queuedNodeIds,
    },
  };
}

function persistInBackground(ownership: OwnershipState): void {
  void enqueueHarnessWrite(() => writeOwnershipToSession(ownership)).catch(() => {
    useOwnershipStore.setState({
      persistenceError: "Ownership changed locally but session-handoff.md could not be saved.",
    });
  });
}

export const useOwnershipStore = create<OwnershipStore>((set, get) => ({
  ownership: cloneOwnership(EMPTY_OWNERSHIP),
  persistenceError: null,

  persist: () => enqueueHarnessWrite(() => writeOwnershipToSession(get().ownership)),

  persistFromCard: (card) => {
    if (card.status !== "accepted") return get().persist();
    const next = cloneOwnership({
      ownerNodeId: card.ownerNodeId || card.toNodeId,
      queuedNodeIds: card.queuedNodeIds ?? [],
      history: card.history ?? [],
      updatedAt: card.updatedAt ?? "",
    });
    set({ ownership: next, persistenceError: null });
    return enqueueHarnessWrite(() => writeOwnershipToSession(next));
  },

  loadFromSessionHandoff: (markdown) => {
    const parsed = parseSessionHandoff(markdown);
    const ownership = parsed.handoff.ownership
      ? cloneOwnership(parsed.handoff.ownership)
      : parsed.handoff.status === "accepted" && parsed.handoff.owner
        ? cloneOwnership({ ...EMPTY_OWNERSHIP, ownerNodeId: parsed.handoff.owner })
        : cloneOwnership(EMPTY_OWNERSHIP);
    set({ ownership });
    return cloneOwnership(ownership);
  },

  replaceOwnership: (ownership) => set({ ownership: cloneOwnership(ownership) }),
  resetOwnership: () => set({ ownership: cloneOwnership(EMPTY_OWNERSHIP), persistenceError: null }),

  enqueue: (nodeId) => {
    const result = enqueueNode(get().ownership, nodeId);
    if (!result.ok) return result;
    const ownership = cloneOwnership(result.ownership);
    set({ ownership, persistenceError: null });
    queueMicrotask(() => persistInBackground(ownership));
    return { ok: true, ownership };
  },

  delegate: (fromNodeId, toNodeId) => get().transition("delegate", toNodeId, fromNodeId),

  reject: (nodeId, fromNodeId) => get().transition("reject", nodeId, fromNodeId),
  cancel: (nodeId, fromNodeId) => get().transition("cancel", nodeId, fromNodeId),
  complete: (nodeId) => get().transition("complete", nodeId),

  transition: (action, nodeId, fromNodeId) => {
    const previous = get().ownership;
    const result = action === "delegate"
      ? delegateTo(previous, fromNodeId ?? previous.ownerNodeId, nodeId)
      : settleAgent(previous, action, nodeId, fromNodeId);
    if (!result.ok) return result;
    const ownership = cloneOwnership(result.ownership);
    set({ ownership, persistenceError: null });
    queueMicrotask(() => persistInBackground(ownership));
    return { ok: true, ownership };
  },

  snapshot: () => ownershipSnapshot(get().ownership),
  currentOwner: () => get().ownership.ownerNodeId,
  queue: () => [...get().ownership.queuedNodeIds],
}));

async function writeOwnershipToSession(ownership: OwnershipState): Promise<void> {
  const platform = await getPlatform();
  const current = await platform.readHarnessFile(FILE_NAME);
  const parsed = parseSessionHandoff(current.text);
  const next = patchSessionHandoff(current.text, {
    ...parsed.handoff,
    owner: ownership.ownerNodeId,
    ownership,
  }, parsed.steps);
  if (next !== current.text) await platform.writeHarnessFile(FILE_NAME, next);
}
