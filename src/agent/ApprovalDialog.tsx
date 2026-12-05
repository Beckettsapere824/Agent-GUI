import { useEffect } from "react";
import { decideApproval, useApprovalStore } from "./approval";
import { findToolNode } from "../tools/bindings";
import { useGraphStore } from "../store/graphStore";
import { useOSStore } from "../store/osStore";

/** Human gate for tool calls and agent handoffs. Reject does not run the action. */
export function ApprovalDialog() {
  const pending = useApprovalStore((s) => s.pending);

  useEffect(() => {
    if (!pending) return;
    if (pending.handoff) {
      useGraphStore.getState().setSelection(pending.handoff.toNodeId, null);
    } else if (pending.call) {
      const node = findToolNode(useGraphStore.getState().graph, pending.call.name);
      if (node) useGraphStore.getState().setSelection(node.id, null);
    }
    useOSStore.getState().openWindow({
      id: "main-graph",
      title: "Agent Graph",
      type: "graph",
      x: 24,
      y: 28,
      width: 1100,
      height: 700,
    });
  }, [pending]);

  useEffect(() => {
    if (!pending) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        decideApproval("reject");
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [pending]);

  if (!pending) return null;

  const handoff = pending.handoff;
  const graph = useGraphStore.getState().graph;
  const from = handoff ? graph.nodes.find((n) => n.id === handoff.fromNodeId) : undefined;
  const to = handoff ? graph.nodes.find((n) => n.id === handoff.toNodeId) : undefined;
  const args = pending.call ? JSON.stringify(pending.call.arguments, null, 2) : "";

  return (
    <div className="absolute inset-0 z-[10001] flex items-center justify-center bg-black/55">
      <div
        className="w-[min(480px,94vw)] rounded-lg border border-amber-500/40 bg-[#12151c] shadow-2xl"
        role="dialog"
        aria-label={handoff ? "Approve handoff" : "Approve tool call"}
      >
        <div className="h-10 flex items-center justify-between px-4 border-b border-border">
          <span className="text-sm text-amber-200 font-medium">
            {handoff ? "Approve handoff" : "Approve tool call"}
          </span>
          <span className="text-[10px] uppercase tracking-wide text-gray-500">{pending.source}</span>
        </div>
        <div className="p-4 space-y-2 text-xs">
          {handoff ? (
            <>
              <div className="font-mono text-gray-100">
                {from?.data.label ?? handoff.fromNodeId} → {to?.data.label ?? handoff.toNodeId}
              </div>
              <p className="text-gray-300 whitespace-pre-wrap">{handoff.summary}</p>
              <p className="text-[11px] text-gray-500">
                Target node {handoff.toNodeId}. Session {pending.sessionId}.
              </p>
            </>
          ) : (
            <>
              <div className="font-mono text-gray-100">{pending.call?.name}</div>
              <p className="text-gray-300">{pending.summary}</p>
              <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap font-mono text-[10px] text-gray-400 bg-[#0f1115] border border-border rounded p-2">
                {args}
              </pre>
            </>
          )}
          <p className="text-[11px] text-gray-500">{pending.allowNote}</p>
          <p className="text-[10px] text-gray-600">
            {handoff
              ? "Reject leaves ownership where it is. Esc rejects. Stop cancels a running handoff session."
              : "Reject stops this loop and does not run the tool. Esc rejects. Bash still has to pass the shell allowlist."}
          </p>
        </div>
        <div className="flex gap-2 px-4 pb-4">
          <button
            className="flex-1 h-8 rounded border border-red-500/40 text-red-300 hover:bg-red-500/10"
            onClick={() => decideApproval("reject")}
          >
            Reject
          </button>
          <button
            className="flex-1 h-8 rounded bg-emerald-500/20 text-emerald-200 border border-emerald-500/40 hover:bg-emerald-500/30"
            onClick={() => decideApproval("approve")}
          >
            Approve
          </button>
        </div>
      </div>
    </div>
  );
}
