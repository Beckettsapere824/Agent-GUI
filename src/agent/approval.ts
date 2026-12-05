import { create } from "zustand";
import type { ToolCall } from "../tools/types";

export type ApprovalDecision = "approve" | "reject" | "cancel";

export interface HandoffApproval {
  fromNodeId: string;
  toNodeId: string;
  summary: string;
}

export interface ApprovalRequest {
  sessionId: string;
  source: string;
  /** Set for a tool call. Absent when `handoff` is set. */
  call?: ToolCall;
  /** Set when the action is passing a task card between two agents. */
  handoff?: HandoffApproval;
  summary: string;
  allowNote: string;
}

interface ApprovalState {
  pending: ApprovalRequest | null;
}

export const useApprovalStore = create<ApprovalState>(() => ({ pending: null }));

type Waiter = {
  request: ApprovalRequest;
  signal?: AbortSignal;
  resolve: (d: ApprovalDecision) => void;
  onAbort: () => void;
};

let queue: Waiter[] = [];
let current: Waiter | null = null;

function dropListener(w: Waiter) {
  w.signal?.removeEventListener("abort", w.onAbort);
}

function pump() {
  if (current || queue.length === 0) return;
  const next = queue.shift();
  if (!next) return;
  if (next.signal?.aborted) {
    dropListener(next);
    next.resolve("cancel");
    pump();
    return;
  }
  current = next;
  useApprovalStore.setState({ pending: next.request });
}

/** Show the approval dialog and wait. Reject and cancel do not execute the tool. */
export function requestApproval(request: ApprovalRequest, signal?: AbortSignal): Promise<ApprovalDecision> {
  if (signal?.aborted) return Promise.resolve("cancel");
  return new Promise((resolve) => {
    const waiter: Waiter = {
      request,
      signal,
      resolve,
      onAbort: () => undefined,
    };
    waiter.onAbort = () => {
      if (current === waiter) {
        current = null;
        useApprovalStore.setState({ pending: null });
        dropListener(waiter);
        waiter.resolve("cancel");
        pump();
        return;
      }
      queue = queue.filter((w) => w !== waiter);
      dropListener(waiter);
      waiter.resolve("cancel");
    };
    signal?.addEventListener("abort", waiter.onAbort);
    queue.push(waiter);
    pump();
  });
}

export function decideApproval(decision: "approve" | "reject"): void {
  if (!current) return;
  const waiter = current;
  current = null;
  useApprovalStore.setState({ pending: null });
  dropListener(waiter);
  waiter.resolve(decision);
  pump();
}

export function cancelSessionApprovals(sessionId: string): void {
  const kept: Waiter[] = [];
  for (const w of queue) {
    if (w.request.sessionId === sessionId) {
      dropListener(w);
      w.resolve("cancel");
    } else {
      kept.push(w);
    }
  }
  queue = kept;
  if (current?.request.sessionId === sessionId) {
    const waiter = current;
    current = null;
    useApprovalStore.setState({ pending: null });
    dropListener(waiter);
    waiter.resolve("cancel");
  }
  pump();
}

/** Test hook. Not used by the UI. */
export function resetApprovalQueueForTests(): void {
  for (const w of queue) {
    dropListener(w);
    w.resolve("cancel");
  }
  queue = [];
  if (current) {
    dropListener(current);
    current.resolve("cancel");
    current = null;
  }
  useApprovalStore.setState({ pending: null });
}
