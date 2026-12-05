import { create } from "zustand";
import {
  activeFeature,
  applyFeatureStatus,
  parseFeatureList,
  serializeFeatureList,
  type FeatureListFile,
  type FeatureRecord,
  type FeatureStatus,
} from "../harness/featureList";
import { parseProgress, patchProgress, type ProgressCurrent } from "../harness/progressDoc";
import { getPlatform } from "../platform";
import type { HarnessPersist } from "../platform/harnessDisk";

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
  load: () => Promise<void>;
  setStatus: (id: string, status: FeatureStatus, evidence?: string) => Promise<boolean>;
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

  load: async () => {
    set({ loading: true, error: null });
    try {
      const read = await readPair();
      if (!read.ok) {
        set({ loading: false, error: read.reason, source: "missing" });
        return;
      }
      set({
        loading: false,
        doc: read.doc,
        features: read.doc.features.map((f) => ({ ...f })),
        progress: read.progress,
        progressText: read.progressText,
        source: read.source,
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

  saveProgress: async (patch) => {
    const doc = get().doc;
    if (!doc) {
      set({ error: "feature_list.json is not loaded" });
      return false;
    }
    const progress = { ...get().progress, ...patch };
    return writeBoth(doc, progress, undefined);
  },
}));

async function writeBoth(
  doc: FeatureListFile,
  progress: ProgressCurrent,
  recentNote: string | undefined
): Promise<boolean> {
  const listText = serializeFeatureList(doc);
  const check = parseFeatureList(listText);
  if (!check.ok) {
    useHarnessTaskStore.setState({ error: check.reason });
    return false;
  }
  const progressText = patchProgress(useHarnessTaskStore.getState().progressText, progress, recentNote);
  const platform = await getPlatform();
  let persist: HarnessPersist = "repo";
  for (const name of ["feature_list.json", "progress.md"] as const) {
    const where = await platform.writeHarnessFile(
      name,
      name === "feature_list.json" ? listText : progressText
    );
    persist = worse(persist, where);
  }
  await useHarnessTaskStore.getState().load();
  const wanted = doc.features.map((f) => `${f.id}:${f.status}:${f.evidence ?? ""}`).join("|");
  const got = useHarnessTaskStore
    .getState()
    .features.map((f) => `${f.id}:${f.status}:${f.evidence ?? ""}`)
    .join("|");
  if (wanted !== got) {
    useHarnessTaskStore.setState({
      error: "Write did not round-trip. Reloaded feature_list.json does not match what the GUI sent.",
      persist,
    });
    return false;
  }
  useHarnessTaskStore.setState({ persist, error: null });
  return true;
}
