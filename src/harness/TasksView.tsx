import { useEffect, useState } from "react";
import type { FeatureDraft, FeatureRecord, FeatureStatus } from "../harness/featureList";
import { useHarnessTaskStore } from "../store/harnessTaskStore";

const badge: Record<string, string> = {
  done: "bg-emerald-500/15 text-emerald-300",
  in_progress: "bg-amber-500/15 text-amber-300",
  todo: "bg-white/5 text-gray-400",
};

const inputClass =
  "w-full min-w-0 bg-[#0f1115] border border-border rounded px-2 py-1.5 text-[11px] text-gray-200 outline-none focus:border-accent disabled:opacity-50";

const NEW_FEATURE_EVENT = "agent-gui:new-feature";

function emptyDraft(): FeatureDraft {
  return {
    id: "",
    title: "",
    status: "todo",
    priority: 1,
    depends_on: [],
    definition_of_done: [],
    notes: "",
  };
}

function draftFrom(feature: FeatureRecord): FeatureDraft {
  return {
    ...feature,
    status: (["todo", "in_progress", "done"].includes(feature.status) ? feature.status : "todo") as FeatureStatus,
    priority: feature.priority ?? 1,
    depends_on: Array.isArray(feature.depends_on) ? feature.depends_on.map(String) : [],
    definition_of_done: Array.isArray(feature.definition_of_done) ? feature.definition_of_done.map(String) : [],
    notes: typeof feature.notes === "string" ? feature.notes : "",
  };
}

function DiffView({ mine, disk }: { mine: string; disk: string }) {
  const mineLines = mine.split("\n");
  const diskLines = disk.split("\n");
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 min-h-0">
      {[
        { title: "Mine (unsaved view)", lines: mineLines },
        { title: "Disk (external changes)", lines: diskLines },
      ].map((side) => (
        <section key={side.title} className="min-w-0 rounded border border-border bg-[#0f1115] overflow-hidden">
          <h3 className="px-2 py-1 text-[10px] uppercase tracking-wide text-gray-500 border-b border-border">
            {side.title}
          </h3>
          <pre className="m-0 p-2 text-[10px] leading-relaxed text-gray-300 whitespace-pre-wrap break-words max-h-64 overflow-auto select-text">
            {side.lines.join("\n")}
          </pre>
        </section>
      ))}
    </div>
  );
}

export function TasksView() {
  const features = useHarnessTaskStore((s) => s.features);
  const progress = useHarnessTaskStore((s) => s.progress);
  const source = useHarnessTaskStore((s) => s.source);
  const persist = useHarnessTaskStore((s) => s.persist);
  const error = useHarnessTaskStore((s) => s.error);
  const loading = useHarnessTaskStore((s) => s.loading);
  const saving = useHarnessTaskStore((s) => s.saving);
  const setStatus = useHarnessTaskStore((s) => s.setStatus);
  const saveFeatureDraft = useHarnessTaskStore((s) => s.saveFeatureDraft);
  const saveProgress = useHarnessTaskStore((s) => s.saveProgress);
  const checkExternalChange = useHarnessTaskStore((s) => s.checkExternalChange);
  const reloadHarness = useHarnessTaskStore((s) => s.reloadHarness);
  const keepMine = useHarnessTaskStore((s) => s.keepMine);
  const externalChange = useHarnessTaskStore((s) => s.externalChange);
  const baseline = useHarnessTaskStore((s) => s.baseline);
  const revision = useHarnessTaskStore((s) => s.revision);

  const [selected, setSelected] = useState<string | null>(null);
  const [evidence, setEvidence] = useState("");
  const [nextExact, setNextExact] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [originalId, setOriginalId] = useState<string | undefined>();
  const [draft, setDraft] = useState<FeatureDraft>(emptyDraft);
  const [dependsOn, setDependsOn] = useState("");
  const [definition, setDefinition] = useState("");
  const [diffOpen, setDiffOpen] = useState(false);

  useEffect(() => {
    setNextExact(progress.nextExact);
  }, [progress.nextExact]);

  useEffect(() => {
    const openNewFeature = () => {
      setOriginalId(undefined);
      setDraft(emptyDraft());
      setDependsOn("");
      setDefinition("");
      setEditorOpen(true);
    };
    window.addEventListener(NEW_FEATURE_EVENT, openNewFeature);
    return () => window.removeEventListener(NEW_FEATURE_EVENT, openNewFeature);
  }, []);

  const feature = features.find((f) => f.id === selected) ?? null;
  const disabled = busy || saving || loading;

  const run = async (fn: () => Promise<boolean>, ok: string): Promise<boolean> => {
    setBusy(true);
    setNote(null);
    const good = await fn();
    setBusy(false);
    if (!good) return false;
    const where = useHarnessTaskStore.getState().persist;
    const landed =
      where === "repo"
        ? "Saved in the repository. Reload reads it back."
        : where === "cwd"
          ? "Saved via the desktop filesystem (process working directory)."
          : "Saved in this tab only. npm run dev writes the repository files.";
    setNote(`${ok}. ${landed}`);
    return good;
  };

  const openEditor = (item?: FeatureRecord) => {
    const next = item ? draftFrom(item) : emptyDraft();
    setOriginalId(item?.id);
    setDraft(next);
    setDependsOn(next.depends_on.join("\n"));
    setDefinition(next.definition_of_done.join("\n"));
    setEditorOpen(true);
    setNote(null);
  };

  const submitFeature = () => {
    const next: FeatureDraft = {
      ...draft,
      depends_on: dependsOn.split(/[\n,]/).map((id) => id.trim()).filter(Boolean),
      definition_of_done: definition.split("\n").map((item) => item.trim()).filter(Boolean),
    };
    void run(
      () => saveFeatureDraft(next, originalId),
      originalId === undefined ? `Added ${next.id.trim()}` : `Saved ${originalId}`
    ).then((good) => {
      if (!good) return;
      setEditorOpen(false);
      setSelected(next.id.trim());
      setEvidence(next.status === "done" ? String(next.evidence ?? "") : "");
    });
  };

  const mine = baseline
    ? `feature_list.json\n${baseline.featureText}\nprogress.md\n${baseline.progressText}`
    : "No harness files loaded.";
  const disk = externalChange
    ? `feature_list.json\n${externalChange.disk.featureText}\nprogress.md\n${externalChange.disk.progressText}`
    : "No external change detected.";

  return (
    <div className="w-full h-full min-w-0 flex flex-col text-xs">
      <div className="shrink-0 px-3 py-2 border-b border-border bg-[#12151c] space-y-1">
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="text-sky-300">feature_list.json + progress.md</span>
          <span className="text-gray-600">source {source}</span>
          {persist && <span className="text-gray-500">last write {persist}</span>}
          <span className="text-gray-600">revision {revision}</span>
          <div className="ml-auto flex flex-wrap gap-1">
            <button
              className="h-6 px-2 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30 disabled:opacity-40"
              onClick={() => openEditor()}
              disabled={disabled}
            >
              Add feature
            </button>
            <button
              className="h-6 px-2 rounded border border-border text-gray-400 hover:bg-white/5 disabled:opacity-40"
              onClick={() => void run(() => checkExternalChange(), "Checked harness files")}
              disabled={disabled}
            >
              Check disk
            </button>
            <button
              className="h-6 px-2 rounded border border-border text-gray-400 hover:bg-white/5 disabled:opacity-40"
              onClick={() => void reloadHarness()}
              disabled={disabled}
            >
              Reload files
            </button>
          </div>
        </div>
        <p className="text-[10px] text-gray-500 leading-snug">
          Saves use the agent-harness files and verify the write. External edits pause saving so you can
          compare them with the open view. Marking done requires evidence; one feature can be in progress.
        </p>
      </div>

      {externalChange && (
        <section className="shrink-0 px-3 py-2 border-b border-amber-500/30 bg-amber-500/10 space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-amber-200">
            <span className="font-medium">External changes detected in {externalChange.changedFiles.join(", ")}.</span>
            <span className="text-amber-200/70">Your open view is unchanged.</span>
          </div>
          <div className="flex flex-wrap gap-1">
            <button
              className="h-6 px-2 rounded border border-amber-500/40 text-amber-100 disabled:opacity-40"
              disabled={disabled}
              onClick={() => void run(() => reloadHarness(), "Loaded the external changes")}
            >
              Reload
            </button>
            <button
              className="h-6 px-2 rounded border border-border text-gray-300 disabled:opacity-40"
              disabled={disabled}
              onClick={() => {
                keepMine();
                setNote("Kept the open view. The next save will replace the external disk version.");
              }}
            >
              Keep mine
            </button>
            <button
              className="h-6 px-2 rounded border border-border text-gray-300 disabled:opacity-40"
              onClick={() => setDiffOpen((open) => !open)}
            >
              {diffOpen ? "Hide diff" : "View diff"}
            </button>
          </div>
          {diffOpen && <DiffView mine={mine} disk={disk} />}
        </section>
      )}

      <div className="shrink-0 px-3 py-2 border-b border-border space-y-1">
        <div className="text-[10px] uppercase tracking-wide text-gray-500">Next exact</div>
        <textarea
          className={`${inputClass} h-14 resize-y`}
          value={nextExact}
          onChange={(e) => setNextExact(e.target.value)}
        />
        <div className="flex flex-wrap items-center gap-2">
          <button
            className="h-6 px-2 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30 disabled:opacity-40"
            disabled={disabled}
            onClick={() => void run(() => saveProgress({ nextExact }), "Saved progress.md")}
          >
            Save progress
          </button>
          <span className="text-[10px] text-gray-600 truncate">Active: {progress.activeFeature || "—"}</span>
        </div>
      </div>

      {(error || note) && (
        <div className={`shrink-0 px-3 py-1.5 text-[11px] ${error ? "text-red-300" : "text-emerald-300/90"}`}>
          {error ?? note}
        </div>
      )}

      <div className="flex-1 min-h-0 flex flex-col sm:flex-row">
        <ul className="sm:w-1/2 max-h-[38%] sm:max-h-none overflow-y-auto border-b sm:border-b-0 sm:border-r border-border">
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
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[10px] text-gray-500">{f.id}</span>
                  <span className={`text-[9px] uppercase px-1 rounded ${badge[f.status] ?? badge.todo}`}>
                    {f.status}
                  </span>
                  {f.priority !== undefined && <span className="text-[9px] text-gray-600">P{f.priority}</span>}
                </div>
                <div className="text-gray-200 mt-0.5 break-words">{f.title}</div>
              </button>
            </li>
          ))}
          {!loading && features.length === 0 && (
            <li className="px-3 py-6 text-gray-600">No features loaded from feature_list.json</li>
          )}
        </ul>

        <div className="flex-1 min-w-0 min-h-0 overflow-y-auto p-3 space-y-2">
          {!feature && <div className="text-gray-600">Select a feature, or add one.</div>}
          {feature && (
            <>
              <div className="flex flex-wrap items-start gap-2">
                <div className="flex-1 min-w-0 text-gray-100 break-words">{feature.title}</div>
                <button
                  className="h-6 px-2 rounded border border-border text-gray-300 shrink-0"
                  onClick={() => openEditor(feature)}
                  disabled={disabled}
                >
                  Edit feature
                </button>
              </div>
              <div className="text-[10px] text-gray-500 break-words">
                Priority {feature.priority ?? "—"}
                {Array.isArray(feature.depends_on) && feature.depends_on.length > 0 &&
                  ` · Depends on ${feature.depends_on.join(", ")}`}
              </div>
              {feature.definition_of_done && Array.isArray(feature.definition_of_done) && (
                <ul className="text-[11px] text-gray-400 list-disc pl-4 space-y-0.5 break-words">
                  {feature.definition_of_done.map((d) => (
                    <li key={d}>{d}</li>
                  ))}
                </ul>
              )}
              {feature.notes && (
                <div>
                  <div className="text-[10px] uppercase text-gray-500">Notes</div>
                  <div className="text-gray-300 whitespace-pre-wrap break-words">{feature.notes}</div>
                </div>
              )}
              {feature.evidence && (
                <div>
                  <div className="text-[10px] uppercase text-gray-500">Evidence</div>
                  <div className="text-gray-300 whitespace-pre-wrap break-words">{feature.evidence}</div>
                </div>
              )}
              <div className="text-[10px] uppercase text-gray-500">Evidence to mark done</div>
              <textarea
                className={`${inputClass} h-16 resize-y`}
                value={evidence}
                onChange={(e) => setEvidence(e.target.value)}
                placeholder="What was verified"
              />
              <div className="flex flex-wrap gap-1">
                <button
                  className="h-7 px-2 rounded border border-border text-gray-300 disabled:opacity-40"
                  disabled={disabled}
                  onClick={() => void run(() => setStatus(feature.id, "todo"), `Set ${feature.id} todo`)}
                >
                  Todo
                </button>
                <button
                  className="h-7 px-2 rounded border border-amber-500/40 text-amber-200 disabled:opacity-40"
                  disabled={disabled}
                  onClick={() => void run(() => setStatus(feature.id, "in_progress"), `Started ${feature.id}`)}
                >
                  In progress
                </button>
                <button
                  className="h-7 px-2 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 disabled:opacity-40"
                  disabled={disabled || !evidence.trim()}
                  onClick={() =>
                    void run(() => setStatus(feature.id, "done", evidence.trim()), `Marked ${feature.id} done`)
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

      {editorOpen && (
        <div className="absolute inset-0 z-[10000] flex items-center justify-center bg-black/60 p-3">
          <form
            role="dialog"
            aria-modal="true"
            aria-label={originalId === undefined ? "Add feature" : `Edit ${originalId}`}
            className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-lg border border-border bg-[#12151c] shadow-2xl"
            onSubmit={(e) => {
              e.preventDefault();
              if (!disabled) submitFeature();
            }}
          >
            <div className="px-4 py-3 border-b border-border flex items-center gap-2">
              <h2 className="text-sm text-gray-100">{originalId === undefined ? "Add feature" : `Edit ${originalId}`}</h2>
              <button
                type="button"
                className="ml-auto h-6 px-2 rounded border border-border text-gray-400"
                onClick={() => setEditorOpen(false)}
                disabled={busy}
              >
                Close
              </button>
            </div>
            <div className="p-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1 min-w-0">
                  <span className="block text-[10px] uppercase text-gray-500">Feature ID</span>
                  <input
                    className={inputClass}
                    value={draft.id}
                    onChange={(e) => setDraft({ ...draft, id: e.target.value })}
                    placeholder="H004"
                    disabled={busy}
                  />
                </label>
                <label className="space-y-1 min-w-0">
                  <span className="block text-[10px] uppercase text-gray-500">Priority</span>
                  <input
                    className={inputClass}
                    type="number"
                    min={0}
                    step={1}
                    value={draft.priority}
                    onChange={(e) => setDraft({ ...draft, priority: Number(e.target.value) })}
                    disabled={busy}
                  />
                </label>
              </div>
              <label className="space-y-1 block min-w-0">
                <span className="block text-[10px] uppercase text-gray-500">Title</span>
                <input
                  className={inputClass}
                  value={draft.title}
                  onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                  placeholder="What should the agent deliver?"
                  disabled={busy}
                />
              </label>
              <label className="space-y-1 block">
                <span className="block text-[10px] uppercase text-gray-500">Status</span>
                <select
                  className={inputClass}
                  value={draft.status}
                  onChange={(e) => setDraft({ ...draft, status: e.target.value as FeatureStatus })}
                  disabled={busy}
                >
                  <option value="todo">Todo</option>
                  <option value="in_progress">In progress</option>
                  <option value="done">Done (requires evidence)</option>
                </select>
              </label>
              <label className="space-y-1 block">
                <span className="block text-[10px] uppercase text-gray-500">Depends on (one ID per line)</span>
                <textarea
                  className={`${inputClass} h-16 resize-y`}
                  value={dependsOn}
                  onChange={(e) => setDependsOn(e.target.value)}
                  placeholder={"H001\nH003"}
                  disabled={busy}
                />
              </label>
              <label className="space-y-1 block">
                <span className="block text-[10px] uppercase text-gray-500">Definition of done (one item per line)</span>
                <textarea
                  className={`${inputClass} h-20 resize-y`}
                  value={definition}
                  onChange={(e) => setDefinition(e.target.value)}
                  placeholder="A verifiable outcome"
                  disabled={busy}
                />
              </label>
              <label className="space-y-1 block">
                <span className="block text-[10px] uppercase text-gray-500">Notes</span>
                <textarea
                  className={`${inputClass} h-20 resize-y`}
                  value={draft.notes}
                  onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                  disabled={busy}
                />
              </label>
              {draft.status === "done" && (
                <label className="space-y-1 block">
                  <span className="block text-[10px] uppercase text-gray-500">Evidence</span>
                  <textarea
                    className={`${inputClass} h-16 resize-y`}
                    value={String(draft.evidence ?? "")}
                    onChange={(e) => setDraft({ ...draft, evidence: e.target.value })}
                    disabled={busy}
                  />
                </label>
              )}
              {error && <p className="text-[11px] text-red-300 whitespace-pre-wrap">{error}</p>}
              <p className="text-[10px] text-gray-600">
                A second in_progress feature is rejected. Use Todo to release the active feature first.
              </p>
              <div className="flex flex-wrap justify-end gap-2 pt-1">
                <button
                  type="button"
                  className="h-7 px-3 rounded border border-border text-gray-300"
                  onClick={() => setEditorOpen(false)}
                  disabled={busy}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="h-7 px-3 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30 disabled:opacity-40"
                  disabled={disabled}
                >
                  {busy ? "Saving…" : originalId === undefined ? "Add feature" : "Save feature"}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
