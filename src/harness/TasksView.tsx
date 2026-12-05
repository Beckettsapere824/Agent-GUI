import { useEffect, useState } from "react";
import { useHarnessTaskStore } from "../store/harnessTaskStore";

const badge: Record<string, string> = {
  done: "bg-emerald-500/15 text-emerald-300",
  in_progress: "bg-amber-500/15 text-amber-300",
  todo: "bg-white/5 text-gray-400",
};

export function TasksView() {
  const features = useHarnessTaskStore((s) => s.features);
  const progress = useHarnessTaskStore((s) => s.progress);
  const source = useHarnessTaskStore((s) => s.source);
  const persist = useHarnessTaskStore((s) => s.persist);
  const error = useHarnessTaskStore((s) => s.error);
  const loading = useHarnessTaskStore((s) => s.loading);
  const load = useHarnessTaskStore((s) => s.load);
  const setStatus = useHarnessTaskStore((s) => s.setStatus);
  const saveProgress = useHarnessTaskStore((s) => s.saveProgress);

  const [selected, setSelected] = useState<string | null>(null);
  const [evidence, setEvidence] = useState("");
  const [nextExact, setNextExact] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    setNextExact(progress.nextExact);
  }, [progress.nextExact]);

  const feature = features.find((f) => f.id === selected) ?? null;

  const run = async (fn: () => Promise<boolean>, ok: string) => {
    setBusy(true);
    setNote(null);
    const good = await fn();
    setBusy(false);
    if (!good) return;
    const where = useHarnessTaskStore.getState().persist;
    const landed =
      where === "repo"
        ? "Saved in the repository. Reload reads it back."
        : where === "cwd"
          ? "Saved via the desktop filesystem (process working directory)."
          : "Saved in this tab only. npm run dev writes the repository files.";
    setNote(`${ok}. ${landed}`);
  };

  return (
    <div className="w-full h-full flex flex-col text-xs">
      <div className="shrink-0 px-3 py-2 border-b border-border bg-[#12151c] space-y-1">
        <div className="flex items-center gap-2 text-[11px]">
          <span className="text-sky-300">feature_list.json + progress.md</span>
          <span className="text-gray-600">source {source}</span>
          {persist && <span className="text-gray-500">last write {persist}</span>}
          <button
            className="ml-auto h-6 px-2 rounded border border-border text-gray-400 hover:bg-white/5"
            onClick={() => void load()}
            disabled={loading || busy}
          >
            Reload files
          </button>
        </div>
        <p className="text-[10px] text-gray-500 leading-snug">
          Same files as the agent-harness contract. Marking done requires evidence. One feature can be
          in progress. A reload reads those files again and does not use the project snapshot.
        </p>
      </div>

      <div className="shrink-0 px-3 py-2 border-b border-border space-y-1">
        <div className="text-[10px] uppercase tracking-wide text-gray-500">Next exact</div>
        <textarea
          className="w-full h-14 bg-[#0f1115] border border-border rounded px-2 py-1 text-[11px] text-gray-200 outline-none focus:border-accent"
          value={nextExact}
          onChange={(e) => setNextExact(e.target.value)}
        />
        <div className="flex items-center gap-2">
          <button
            className="h-6 px-2 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30 disabled:opacity-40"
            disabled={busy || loading}
            onClick={() => void run(() => saveProgress({ nextExact }), "Saved progress.md")}
          >
            Save progress
          </button>
          <span className="text-[10px] text-gray-600 truncate">
            Active: {progress.activeFeature || "—"}
          </span>
        </div>
      </div>

      {(error || note) && (
        <div className={`px-3 py-1.5 text-[11px] ${error ? "text-red-300" : "text-emerald-300/90"}`}>
          {error ?? note}
        </div>
      )}

      <div className="flex-1 min-h-0 flex">
        <ul className="w-1/2 overflow-y-auto border-r border-border">
          {features.map((f) => (
            <li key={f.id}>
              <button
                className={`w-full text-left px-3 py-2 border-b border-border/50 hover:bg-white/5 ${
                  selected === f.id ? "bg-white/5" : ""
                }`}
                onClick={() => {
                  setSelected(f.id);
                  setEvidence(f.status === "done" ? "" : (f.evidence ?? ""));
                  setNote(null);
                }}
              >
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[10px] text-gray-500">{f.id}</span>
                  <span className={`text-[9px] uppercase px-1 rounded ${badge[f.status] ?? badge.todo}`}>
                    {f.status}
                  </span>
                </div>
                <div className="text-gray-200 mt-0.5">{f.title}</div>
              </button>
            </li>
          ))}
          {!loading && features.length === 0 && (
            <li className="px-3 py-6 text-gray-600">No features loaded from feature_list.json</li>
          )}
        </ul>

        <div className="w-1/2 overflow-y-auto p-3 space-y-2">
          {!feature && <div className="text-gray-600">Select a feature</div>}
          {feature && (
            <>
              <div className="text-gray-100">{feature.title}</div>
              {feature.definition_of_done && Array.isArray(feature.definition_of_done) && (
                <ul className="text-[11px] text-gray-400 list-disc pl-4 space-y-0.5">
                  {feature.definition_of_done.map((d) => (
                    <li key={d}>{d}</li>
                  ))}
                </ul>
              )}
              {feature.evidence && (
                <div>
                  <div className="text-[10px] uppercase text-gray-500">Evidence</div>
                  <div className="text-gray-300 whitespace-pre-wrap">{feature.evidence}</div>
                </div>
              )}
              <div className="text-[10px] uppercase text-gray-500">Evidence to mark done</div>
              <textarea
                className="w-full h-16 bg-[#0f1115] border border-border rounded px-2 py-1 text-[11px] text-gray-200 outline-none focus:border-accent"
                value={evidence}
                onChange={(e) => setEvidence(e.target.value)}
                placeholder="What was verified"
              />
              <div className="flex flex-wrap gap-1">
                <button
                  className="h-7 px-2 rounded border border-border text-gray-300 disabled:opacity-40"
                  disabled={busy}
                  onClick={() => void run(() => setStatus(feature.id, "todo"), `Set ${feature.id} todo`)}
                >
                  Todo
                </button>
                <button
                  className="h-7 px-2 rounded border border-amber-500/40 text-amber-200 disabled:opacity-40"
                  disabled={busy}
                  onClick={() =>
                    void run(() => setStatus(feature.id, "in_progress"), `Started ${feature.id}`)
                  }
                >
                  In progress
                </button>
                <button
                  className="h-7 px-2 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 disabled:opacity-40"
                  disabled={busy || !evidence.trim()}
                  onClick={() =>
                    void run(
                      () => setStatus(feature.id, "done", evidence.trim()),
                      `Marked ${feature.id} done`
                    )
                  }
                >
                  Mark done
                </button>
              </div>
              <p className="text-[10px] text-gray-600">
                Done stays disabled until evidence is non-empty. Starting this feature sets any other
                in_progress row back to todo.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
