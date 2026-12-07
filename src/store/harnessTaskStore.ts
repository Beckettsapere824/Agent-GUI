import { create } from "zustand";
import {
  activeFeature,
  applyFeatureStatus,
  parseFeatureList,
  saveFeature,
  serializeFeatureList,
  type FeatureDraft,
  type FeatureListFile,
  type FeatureRecord,
  type FeatureStatus,
} from "../harness/featureList";
import { parseProgress, patchProgress, type ProgressCurrent } from "../harness/progressDoc";
import { getPlatform } from "../platform";
import type { HarnessPersist } from "../platform/harnessDisk";

export interface HarnessSnapshot {
  revision: number;
  contentHash: string;
  featureText: string;
  progressText: string;
  source: "repo" | "cwd" | "seed";
}

export interface ExternalHarnessChange {
  disk: HarnessSnapshot;
  changedFiles: Array<"feature_list.json" | "progress.md">;
}

export interface HarnessTaskState {
  features: FeatureRecord[];
  doc: FeatureListFile | null;
  progress: ProgressCurrent;
  progressText: string;
  /** Where the last successful read came from. */
  source: "repo" | "cwd" | "seed" | "missing";
  persist: HarnessPersist | null;
  error: string | null;
  loading: boolean;
  saving: boolean;
  /** Content identity of the last loaded or successfully saved files. */
  revision: number;
  contentHash: string | null;
  baseline: HarnessSnapshot | null;
  externalChange: ExternalHarnessChange | null;
  load: () => Promise<void>;
  checkExternalChange: () => Promise<boolean>;
  reloadHarness: () => Promise<boolean>;
  keepMine: () => void;
  setStatus: (id: string, status: FeatureStatus, evidence?: string) => Promise<boolean>;
  saveFeatureDraft: (draft: FeatureDraft, originalId?: string) => Promise<boolean>;
  saveProgress: (patch: Partial<ProgressCurrent>) => Promise<boolean>;
}

const emptyProgress: ProgressCurrent = {
  activeFeature: "",
  state: "",
  nextExact: "",
  blockers: "",
};

async function readPair(): Promise<
  | {
      ok: true;
      doc: FeatureListFile;
      progressText: string;
      progress: ProgressCurrent;
      source: "repo" | "cwd" | "seed";
    }
  | { ok: false; reason: string }
> {
  const platform = await getPlatform();
  const list = await platform.readHarnessFile("feature_list.json");
  const progress = await platform.readHarnessFile("progress.md");
  const parsed = parseFeatureList(list.text);
  if (!parsed.ok) return parsed;
  const source = list.source === "repo" || progress.source === "repo" ? "repo" : list.source;
  return {
    ok: true,
    doc: parsed.doc,
    progressText: progress.text,
    progress: parseProgress(progress.text),
    source,
  };
}

function worse(a: HarnessPersist, b: HarnessPersist): HarnessPersist {
  const rank: Record<HarnessPersist, number> = { memory: 0, cwd: 1, repo: 2 };
  return rank[a] <= rank[b] ? a : b;
}

export const useHarnessTaskStore = create<HarnessTaskState>((set, get) => ({
  features: [],
  doc: null,
  progress: emptyProgress,
  progressText: "",
  source: "missing",
  persist: null,
  error: null,
  loading: false,
  saving: false,
  revision: 0,
  contentHash: null,
  baseline: null,
  externalChange: null,

  load: async () => {
    set({ loading: true, error: null });
    try {
      const read = await readPair();
      if (!read.ok) {
        set({ loading: false, error: read.reason, source: "missing" });
        return;
      }
      const snapshot: HarnessSnapshot = {
        revision: get().revision + 1,
        contentHash: hashHarness(serializeFeatureList(read.doc), read.progressText),
        featureText: serializeFeatureList(read.doc),
        progressText: read.progressText,
        source: read.source,
      };
      set({
        loading: false,
        doc: read.doc,
        features: read.doc.features.map((f) => ({ ...f })),
        progress: read.progress,
        progressText: read.progressText,
        source: read.source,
        revision: snapshot.revision,
        contentHash: snapshot.contentHash,
        baseline: snapshot,
        externalChange: null,
        error: null,
      });
    } catch (e) {
      set({
        loading: false,
        error: e instanceof Error ? e.message : String(e),
        source: "missing",
      });
    }
  },

  setStatus: async (id, status, evidence) => {
    const doc = get().doc;
    if (!doc) {
      set({ error: "feature_list.json is not loaded" });
      return false;
    }
    const copy = JSON.parse(JSON.stringify(doc)) as FeatureListFile;
    const applied = applyFeatureStatus(copy, id, status, evidence);
    if (!applied.ok) {
      set({ error: applied.reason });
      return false;
    }
    const active = activeFeature(copy);
    const progress: ProgressCurrent = {
      ...get().progress,
      activeFeature: active ? `${active.id} ${active.title}` : "none",
      state:
        status === "done"
          ? `GUI marked ${id} done.`
          : status === "in_progress"
            ? `GUI marked ${id} in_progress.`
            : `GUI marked ${id} ${status}.`,
    };
    const note =
      status === "done"
        ? `GUI marked ${id} done. Evidence: ${(evidence ?? "").trim()}`
        : `GUI set ${id} to ${status}.`;
    return writeBoth(copy, progress, note);
  },

  saveFeatureDraft: async (draft, originalId) => {
    const doc = get().doc;
    if (!doc) {
      set({ error: "feature_list.json is not loaded" });
      return false;
    }
    const saved = saveFeature(doc, draft, originalId);
    if (!saved.ok) {
      set({ error: saved.reason });
      return false;
    }
    const active = activeFeature(saved.doc);
    const progress = {
      ...get().progress,
      activeFeature: active ? `${active.id} ${active.title}` : "none",
      state:
        originalId === undefined
          ? `GUI added ${saved.feature.id}.`
          : `GUI edited ${saved.feature.id}.`,
    };
    const note = originalId === undefined ? `GUI added ${saved.feature.id}.` : `GUI edited ${saved.feature.id}.`;
    return writeBoth(saved.doc, progress, note);
  },

  saveProgress: async (patch) => {
    const doc = get().doc;
    if (!doc) {
      set({ error: "feature_list.json is not loaded" });
      return false;
    }
    const progress = { ...get().progress, ...patch };
    return writeBoth(doc, progress, undefined);
  },

  checkExternalChange: async () => {
    const before = get();
    if (!before.baseline) return false;
    try {
      const disk = await readPair();
      if (!disk.ok) {
        set({ error: disk.reason });
        return false;
      }
      if (before.revision !== get().revision || before.baseline?.contentHash !== get().baseline?.contentHash) {
        return false;
      }
      const featureText = serializeFeatureList(disk.doc);
      const changedFiles: ExternalHarnessChange["changedFiles"] = [];
      if (hashText(featureText) !== hashText(before.baseline.featureText)) changedFiles.push("feature_list.json");
      if (hashText(disk.progressText) !== hashText(before.baseline.progressText)) changedFiles.push("progress.md");
      if (changedFiles.length === 0) return false;
      const snapshot: HarnessSnapshot = {
        revision: before.revision,
        contentHash: hashHarness(featureText, disk.progressText),
        featureText,
        progressText: disk.progressText,
        source: disk.source,
      };
      set({ externalChange: { disk: snapshot, changedFiles } });
      return true;
    } catch (e) {
      set({ error: e instanceof Error ? e.message : String(e) });
      return false;
    }
  },

  reloadHarness: async () => {
    await get().load();
    return get().baseline !== null && get().error === null;
  },

  keepMine: () => {
    const state = get();
    if (!state.externalChange || !state.baseline) return;
    set({
      baseline: { ...state.baseline, ...state.externalChange.disk },
      externalChange: null,
      error: null,
    });
  },
}));

export function hashText(text: string): string {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

export function hashHarness(featureText: string, progressText: string): string {
  return `${hashText(featureText)}:${hashText(progressText)}`;
}

async function writeBoth(
  doc: FeatureListFile,
  progress: ProgressCurrent,
  recentNote: string | undefined
): Promise<boolean> {
  const state = useHarnessTaskStore.getState();
  if (state.saving || state.loading) {
    useHarnessTaskStore.setState({ error: "A harness operation is already running." });
    return false;
  }
  const baseline = state.baseline;
  if (!baseline) {
    useHarnessTaskStore.setState({ error: "Harness files have no disk baseline. Reload them first." });
    return false;
  }
  const listText = serializeFeatureList(doc);
  const check = parseFeatureList(listText);
  if (!check.ok) {
    useHarnessTaskStore.setState({ error: check.reason });
    return false;
  }
  const progressText = patchProgress(state.progressText, progress, recentNote);
  const diskChanged = await state.checkExternalChange();
  if (diskChanged || useHarnessTaskStore.getState().externalChange) {
    useHarnessTaskStore.setState({
      error: "Harness files changed on disk. Choose Reload or Keep mine before saving.",
    });
    return false;
  }
  useHarnessTaskStore.setState({ saving: true, error: null });
  try {
    const platform = await getPlatform();
    let persist: HarnessPersist = "repo";
    for (const name of ["feature_list.json", "progress.md"] as const) {
      const where = await platform.writeHarnessFile(
        name,
        name === "feature_list.json" ? listText : progressText
      );
      persist = worse(persist, where);
    }
    const listRead = await platform.readHarnessFile("feature_list.json");
    const progressRead = await platform.readHarnessFile("progress.md");
    if (hashText(listRead.text) !== hashText(listText) || hashText(progressRead.text) !== hashText(progressText)) {
      throw new Error("Write did not round-trip. The harness files differ from what the GUI sent.");
    }
    const parsed = parseFeatureList(listRead.text);
    if (!parsed.ok) throw new Error(parsed.reason);
    const source = listRead.source === "repo" || progressRead.source === "repo" ? "repo" : listRead.source;
    const snapshot: HarnessSnapshot = {
      revision: state.revision + 1,
      contentHash: hashHarness(listText, progressText),
      featureText: listText,
      progressText,
      source,
    };
    useHarnessTaskStore.setState({
      doc: parsed.doc,
      features: parsed.doc.features.map((f) => ({ ...f })),
      progress: parseProgress(progressText),
      progressText,
      source,
      persist,
      revision: snapshot.revision,
      contentHash: snapshot.contentHash,
      baseline: snapshot,
      externalChange: null,
      error: null,
    });
    return true;
  } catch (e) {
    useHarnessTaskStore.setState({ error: e instanceof Error ? e.message : String(e) });
    return false;
  } finally {
    useHarnessTaskStore.setState({ saving: false });
  }
}
