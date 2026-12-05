import { useMemo, useState } from "react";
import { DEFAULT_HANDOFF_SUMMARY } from "../agent/handoffModel";
import { useGraphStore } from "../store/graphStore";
import { useSessionStore } from "../store/sessionStore";

/** Start a runtime handoff from this agent. Approval is the same gate as a tool call. */
export function HandoffPanel({ fromNodeId }: { fromNodeId: string }) {
  const nodes = useGraphStore((s) => s.graph.nodes);
  const running = useSessionStore((s) => s.sessions.some((s) => s.status === "running" || s.status === "starting"));
  const startHandoff = useSessionStore((s) => s.startHandoff);
  const others = useMemo(
    () => nodes.filter((n) => n.kind === "agent" && n.id !== fromNodeId),
    [nodes, fromNodeId]
  );
  const [toNodeId, setToNodeId] = useState(others[0]?.id ?? "");
  const [summary, setSummary] = useState(DEFAULT_HANDOFF_SUMMARY);

  const target = others.some((n) => n.id === toNodeId) ? toNodeId : others[0]?.id ?? "";

  return (
    <div className="pt-2 border-t border-border space-y-2">
      <div className="text-[10px] uppercase tracking-wide text-gray-500">Hand off</div>
      {others.length === 0 ? (
        <p className="text-[11px] text-amber-200/90">
          Add a second agent node. A handoff needs a sender and a receiver.
        </p>
      ) : (
        <>
          <select
            className="w-full h-8 bg-[#0f1115] border border-border rounded px-2 text-gray-100 outline-none focus:border-accent"
            value={target}
            onChange={(e) => setToNodeId(e.target.value)}
          >
            {others.map((n) => (
              <option key={n.id} value={n.id}>
                {n.data.label} ({n.id})
              </option>
            ))}
          </select>
          <textarea
            className="w-full min-h-[64px] bg-[#0f1115] border border-border rounded px-2 py-1.5 text-gray-100 outline-none focus:border-accent"
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
          />
          <button
            className="w-full h-8 rounded bg-amber-500/15 text-amber-200 hover:bg-amber-500/25 disabled:opacity-40"
            disabled={running || !summary.trim() || !target}
            onClick={() =>
              startHandoff({ fromNodeId, toNodeId: target, summary: summary.trim() })
            }
          >
            Hand off
          </button>
          <p className="text-[10px] text-gray-600">
            Opens the approval dialog. Reject or Stop leaves ownership where it is.
          </p>
        </>
      )}
    </div>
  );
}
