import { useState } from "react";
import { useOwnershipStore } from "../store/ownershipStore";
import { ownershipSnapshot, type OwnershipSnapshot } from "../agent/handoffModel";

export interface OwnershipPanelProps {
  /** Node label lookup; falls back to the id. */
  getNodeLabel?: (nodeId: string) => string;
  /** When true, render compact delegation/settlement controls bound to the store. */
  showActions?: boolean;
  className?: string;
}

function formatUpdated(value: string): string {
  if (!value) return "Not recorded";
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? new Date(timestamp).toLocaleString() : value;
}

/** Responsive, read-by-default ownership surface for any workspace container. */
export function OwnershipPanel({ getNodeLabel, showActions = false, className = "" }: OwnershipPanelProps) {
  const persistenceError = useOwnershipStore((state) => state.persistenceError);
  const ownership = useOwnershipStore((state) => state.ownership);
  const snapshot = ownershipSnapshot(ownership);
  const ownerId = snapshot.currentOwner;
  const label = (id: string) => getNodeLabel?.(id) || id;
  const available = snapshot.owners.filter((id) => id !== ownerId && !snapshot.queue.includes(id));
  const history = [...snapshot.history].reverse();

  return (
    <section
      className={`w-full min-w-0 rounded-xl border border-white/10 bg-[#11151c] text-gray-200 shadow-xl ${className}`}
      aria-label="Handoff ownership"
    >
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 px-4 py-3 sm:px-5">
        <div>
          <h2 className="text-sm font-semibold tracking-wide text-white">Ownership</h2>
          <p className="mt-0.5 text-xs text-gray-500">Queue and handoff history for this task</p>
        </div>
        <span className="rounded-full border border-sky-400/20 bg-sky-400/10 px-2.5 py-1 text-[11px] font-medium text-sky-200">
          {snapshot.queue.length} queued
        </span>
      </header>

      {persistenceError && (
        <p role="status" className="border-b border-amber-400/20 bg-amber-400/10 px-4 py-2 text-xs text-amber-200 sm:px-5">
          {persistenceError}
        </p>
      )}

      <div className="grid gap-4 p-4 sm:p-5 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
        <div className="min-w-0 space-y-4">
          <div className="rounded-lg border border-emerald-400/20 bg-emerald-400/[0.06] p-3">
            <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-emerald-300">Current owner</div>
            <div className="mt-1 break-words text-sm font-medium text-white" title={ownerId || undefined}>
              {ownerId ? label(ownerId) : "Unassigned"}
            </div>
            {ownerId && <div className="mt-0.5 break-all text-[11px] text-gray-500">{ownerId}</div>}
          </div>

          <div>
            <h3 className="mb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-gray-500">Queue</h3>
            {snapshot.queue.length === 0 ? (
              <p className="rounded-lg border border-dashed border-white/10 px-3 py-3 text-xs text-gray-500">
                No agents are waiting.
              </p>
            ) : (
              <ol className="space-y-2">
                {snapshot.queue.map((id, index) => (
                  <li key={id} className="flex items-start gap-3 rounded-lg border border-white/10 bg-white/[0.025] px-3 py-2">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/10 text-[10px] text-gray-300">
                      {index + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="break-words text-xs font-medium text-gray-100">{label(id)}</div>
                      <div className="break-all text-[10px] text-gray-500">{id}</div>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </div>

          {showActions && <OwnershipActions snapshot={snapshot} label={label} available={available} />}
        </div>

        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[10px] font-semibold uppercase tracking-[0.16em] text-gray-500">History</h3>
            <span className="text-[10px] text-gray-600">Updated {formatUpdated(snapshot.updatedAt)}</span>
          </div>
          {history.length === 0 ? (
            <p className="rounded-lg border border-dashed border-white/10 px-3 py-3 text-xs text-gray-500">
              Handoff activity will appear here.
            </p>
          ) : (
            <ol className="max-h-80 space-y-2 overflow-y-auto pr-1">
              {history.map((entry) => (
                <li key={entry.id} className="rounded-lg border border-white/10 bg-white/[0.025] px-3 py-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${actionClass(entry.action)}`}>
                      {entry.action}
                    </span>
                    <time className="text-[10px] text-gray-600" dateTime={entry.at}>{formatUpdated(entry.at)}</time>
                  </div>
                  <div className="mt-2 break-words text-xs text-gray-200">
                    {entry.fromNodeId ? label(entry.fromNodeId) : "Unassigned"}
                    <span className="mx-1.5 text-gray-600" aria-hidden="true">→</span>
                    {entry.toNodeId ? label(entry.toNodeId) : "Unassigned"}
                  </div>
                  {entry.summary && <p className="mt-1 whitespace-pre-wrap break-words text-[11px] leading-relaxed text-gray-500">{entry.summary}</p>}
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </section>
  );
}

function OwnershipActions({ snapshot, label, available }: { snapshot: OwnershipSnapshot; label: (id: string) => string; available: string[] }) {
  const [selected, setSelected] = useState(available[0] ?? "");
  const effectiveTarget = available.includes(selected) ? selected : available[0] ?? "";
  return (
    <div className="space-y-2 border-t border-white/10 pt-3">
      <h3 className="text-[10px] font-semibold uppercase tracking-[0.16em] text-gray-500">Delegate</h3>
      <div className="flex flex-col gap-2 sm:flex-row">
        <select
          aria-label="Next agent"
          className="h-9 min-w-0 flex-1 rounded-md border border-white/10 bg-[#0b0e13] px-2 text-xs text-gray-100 outline-none focus:border-sky-400"
          value={effectiveTarget}
          onChange={(event) => setSelected(event.target.value)}
          disabled={!snapshot.currentOwner || available.length === 0}
        >
          {available.length === 0 && <option value="">No available agents</option>}
          {available.map((id) => <option key={id} value={id}>{label(id)}</option>)}
        </select>
        <button
          type="button"
          className="h-9 rounded-md bg-sky-400/15 px-3 text-xs font-medium text-sky-200 hover:bg-sky-400/25 disabled:cursor-not-allowed disabled:opacity-40"
          disabled={!snapshot.currentOwner || !effectiveTarget}
          onClick={() => useOwnershipStore.getState().delegate(snapshot.currentOwner, effectiveTarget)}
        >
          Delegate
        </button>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="h-8 rounded-md border border-rose-400/20 px-3 text-xs text-rose-200 hover:bg-rose-400/10 disabled:opacity-40"
          disabled={!snapshot.currentOwner}
          onClick={() => useOwnershipStore.getState().reject(snapshot.currentOwner)}
        >
          Reject
        </button>
        <button
          type="button"
          className="h-8 rounded-md border border-white/10 px-3 text-xs text-gray-300 hover:bg-white/5 disabled:opacity-40"
          disabled={!snapshot.currentOwner}
          onClick={() => useOwnershipStore.getState().cancel(snapshot.currentOwner)}
        >
          Cancel
        </button>
        <button
          type="button"
          className="h-8 rounded-md border border-emerald-400/20 px-3 text-xs text-emerald-200 hover:bg-emerald-400/10 disabled:opacity-40"
          disabled={!snapshot.currentOwner}
          onClick={() => useOwnershipStore.getState().complete(snapshot.currentOwner)}
        >
          Complete
        </button>
      </div>
    </div>
  );
}

function actionClass(action: string): string {
  if (action === "delegated" || action === "queued") return "bg-sky-400/10 text-sky-200";
  if (action === "completed") return "bg-emerald-400/10 text-emerald-200";
  if (action === "rejected" || action === "cancelled") return "bg-rose-400/10 text-rose-200";
  return "bg-white/10 text-gray-300";
}
