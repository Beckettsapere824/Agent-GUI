import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  parseFeatureList,
  saveFeature,
  serializeFeatureList,
  type FeatureDraft,
  type FeatureListFile,
} from "../src/harness/featureList";
import { parseProgress } from "../src/harness/progressDoc";
import { __setHarnessFiles, __writeHarnessFile } from "../src/platform";
import { hashHarness, useHarnessTaskStore } from "../src/store/harnessTaskStore";
import {
  dispatchApprovalDecision,
  dispatchCursorAttach,
  dispatchHarnessCommand,
  ensureHarnessActions,
  getRegisteredActions,
  registerAction,
  unregisterAction,
} from "../src/desktop/actionRegistry";
import { ensureBuiltinPalettePlugins } from "../src/desktop/builtinPalettePlugins";
import { collectPluginActions, unregisterPalettePlugin } from "../src/desktop/palettePlugins";

vi.mock("../src/agent/approval", () => ({ decideApproval: vi.fn() }));
vi.mock("../src/store/sessionStore", () => ({
  useSessionStore: { getState: () => ({ stopActive: vi.fn(), startHandoff: vi.fn() }) },
}));
vi.mock("../src/domain/profiles", () => ({
  AGENT_PROFILES: [{ id: "test-profile", name: "Test Profile", description: "Test" }],
  applyProfile: vi.fn(),
}));
vi.mock("../src/store/projectStore", () => ({
  useProjectStore: { getState: () => ({ saveLocal: vi.fn(), exportJson: () => "{}", name: "test" }) },
}));
vi.mock("../src/runtime/GrokAttach", () => ({ focusGrokAttach: vi.fn() }));
vi.mock("../src/desktop/shortcuts", () => ({
  APP_DEFS: [{ id: "main-graph", title: "Agent Graph", type: "graph", key: "1" }],
  openAppById: vi.fn(),
}));
const platformHarness = vi.hoisted(() => ({
  files: {} as Record<string, string>,
  writes: [] as Array<{ name: string; content: string }>,
  corrupt: false,
}));

vi.mock("../src/platform", () => {
  const { files } = platformHarness;
  return {
    isTauriRuntime: () => false,
    getPlatform: async () => ({
      readHarnessFile: async (name: string) => ({ text: files[name], source: "cwd" }),
      writeHarnessFile: async (name: string, content: string) => {
        platformHarness.writes.push({ name, content });
        files[name] = platformHarness.corrupt && name === "feature_list.json" ? `${content}\n` : content;
        return "cwd";
      },
    }),
    __setHarnessFiles(next: Record<string, string>) {
      for (const key of Object.keys(files)) delete files[key];
      Object.assign(files, next);
    },
    __writeHarnessFile(name: string, content: string) {
      files[name] = content;
    },
  };
});

let disk: Record<string, string>;

function list(features: FeatureListFile["features"] = []): FeatureListFile {
  return { version: 1, features };
}

function draft(overrides: Partial<FeatureDraft> = {}): FeatureDraft {
  return {
    id: "H004",
    title: "Ship feature editing",
    status: "todo",
    priority: 4,
    depends_on: ["H001"],
    definition_of_done: ["A user can edit a feature", "The file round-trips"],
    notes: "Keep the harness schema",
    ...overrides,
  };
}

describe("feature editing", () => {
  it("round-trips editable fields and preserves unknown feature fields", () => {
    const original = list([
      { id: "H001", title: "Base", status: "done", evidence: "verified", custom: { keep: true } },
    ]);
    const saved = saveFeature(original, draft(), undefined);
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    expect(saved.feature).toMatchObject(draft());
    const reparsed = parseFeatureList(serializeFeatureList(saved.doc));
    expect(reparsed.ok).toBe(true);
    if (!reparsed.ok) return;
    expect(reparsed.doc.features[0]).toMatchObject({ custom: { keep: true } });

    const edited = saveFeature(saved.doc, draft({ title: "Edited title", notes: "Updated" }), "H004");
    expect(edited.ok).toBe(true);
    if (!edited.ok) return;
    expect(edited.doc.features).toHaveLength(2);
    expect(edited.feature).toMatchObject({ id: "H004", title: "Edited title", notes: "Updated" });
  });

  it("rejects invalid titles, priorities, IDs, self-dependencies, and missing dependencies", () => {
    const doc = list([{ id: "H001", title: "Base", status: "todo" }]);
    for (const [input, reason] of [
      [draft({ title: "  " }), /title is required/],
      [draft({ priority: -1 }), /Priority/],
      [draft({ priority: 1.5 }), /Priority/],
      [draft({ id: "bad id" }), /Feature ID/],
      [draft({ depends_on: ["H004"] }), /cannot depend on itself/],
      [draft({ depends_on: ["MISSING"] }), /missing feature/],
    ] as const) {
      const result = saveFeature(doc, input, undefined);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.reason).toMatch(reason);
    }
  });

  it("allows todo and done additions while another feature is in_progress", () => {
    const doc = list([{ id: "H001", title: "Base", status: "in_progress" }]);
    const added = saveFeature(doc, draft({ status: "todo" }), undefined);
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    expect(added.doc.features.map((feature) => feature.status)).toEqual(["in_progress", "todo"]);

    const completed = saveFeature(added.doc, draft({ id: "H005", status: "done", evidence: "verified" }), undefined);
    expect(completed.ok).toBe(true);
    if (!completed.ok) return;
    expect(completed.doc.features.map((feature) => feature.status)).toEqual(["in_progress", "todo", "done"]);
  });

  it("enforces one in_progress feature when adding, editing, or parsing", () => {
    const doc = list([{ id: "H001", title: "Base", status: "in_progress" }]);
    const conflict = saveFeature(doc, draft({ status: "in_progress" }), undefined);
    expect(conflict.ok).toBe(false);
    if (!conflict.ok) expect(conflict.reason).toMatch(/Only one feature can be in_progress/);

    const invalid = list([
      { id: "A", title: "A", status: "in_progress" },
      { id: "B", title: "B", status: "in_progress" },
    ]);
    expect(parseFeatureList(serializeFeatureList(invalid)).ok).toBe(false);
  });

  it("requires evidence for a new done feature and preserves evidence when editing", () => {
    const doc = list([{ id: "A", title: "A", status: "done", evidence: "verified" }]);
    const invalid = saveFeature(doc, draft({ status: "done" }), undefined);
    expect(invalid.ok).toBe(false);
    const edited = saveFeature(doc, draft({ id: "A", status: "done", depends_on: [] }), "A");
    expect(edited.ok).toBe(true);
    if (edited.ok) expect(edited.feature.evidence).toBe("verified");
  });
});

describe("harness store", () => {
  let disk: Record<string, string>;

  const progressText = "# Progress\n\n## Current\n\n- **Active feature:** none\n- **State:** ready\n- **Next exact:** Test\n- **Blockers:** none\n\n## Recent\n";

  beforeEach(() => {
    disk = {
      "feature_list.json": serializeFeatureList(list([{ id: "H001", title: "Base", status: "todo" }])),
      "progress.md": progressText,
    };
    platformHarness.writes = [];
    platformHarness.corrupt = false;
    __setHarnessFiles(disk);
    useHarnessTaskStore.setState({
      doc: null,
      features: [],
      progressText: "",
      progress: { activeFeature: "", state: "", nextExact: "", blockers: "" },
      baseline: null,
      externalChange: null,
      revision: 0,
      contentHash: null,
      error: null,
      loading: false,
      saving: false,
    });
  });

  it("saves a feature and reads the exact files back", async () => {
    await useHarnessTaskStore.getState().load();
    expect(useHarnessTaskStore.getState().error).toBeNull();
    expect(useHarnessTaskStore.getState().baseline).not.toBeNull();
    const revision = useHarnessTaskStore.getState().revision;
    const ok = await useHarnessTaskStore.getState().saveFeatureDraft(draft(), undefined);
    expect(ok).toBe(true);
    expect(platformHarness.writes.map((write) => write.name)).toEqual(["feature_list.json", "progress.md"]);
    expect(platformHarness.files["feature_list.json"]).toBe(platformHarness.writes[0].content);
    const parsed = parseFeatureList(platformHarness.files["feature_list.json"]);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(platformHarness.writes[0].content).toContain("H004");
      expect(parsed.doc.features[1]).toMatchObject(draft());
    }
    expect(useHarnessTaskStore.getState().revision).toBe(revision + 1);
    expect(useHarnessTaskStore.getState().contentHash).toBe(
      hashHarness(platformHarness.files["feature_list.json"], platformHarness.files["progress.md"])
    );
    expect(parseProgress(disk["progress.md"]).nextExact).toBe("Test");
  });

  it("detects external changes without replacing the open view, then reloads", async () => {
    await useHarnessTaskStore.getState().load();
    disk["feature_list.json"] = serializeFeatureList(list([{ id: "EXTERNAL", title: "Agent edit", status: "todo" }]));
    __writeHarnessFile("feature_list.json", disk["feature_list.json"]);
    expect(await useHarnessTaskStore.getState().checkExternalChange()).toBe(true);
    expect(useHarnessTaskStore.getState().externalChange?.changedFiles).toEqual(["feature_list.json"]);
    expect(useHarnessTaskStore.getState().features[0].id).toBe("H001");
    expect(await useHarnessTaskStore.getState().reloadHarness()).toBe(true);
    expect(useHarnessTaskStore.getState().features[0].id).toBe("EXTERNAL");
    expect(useHarnessTaskStore.getState().externalChange).toBeNull();
  });

  it("blocks a save after an external edit until Keep mine is chosen", async () => {
    await useHarnessTaskStore.getState().load();
    disk["feature_list.json"] = serializeFeatureList(list([{ id: "EXTERNAL", title: "Agent edit", status: "todo" }]));
    __writeHarnessFile("feature_list.json", disk["feature_list.json"]);
    expect(await useHarnessTaskStore.getState().saveFeatureDraft(draft(), undefined)).toBe(false);
    expect(platformHarness.writes).toHaveLength(0);
    expect(useHarnessTaskStore.getState().externalChange).not.toBeNull();
    useHarnessTaskStore.getState().keepMine();
    expect(useHarnessTaskStore.getState().externalChange).toBeNull();
    expect(await useHarnessTaskStore.getState().saveFeatureDraft(draft(), undefined)).toBe(true);
    const parsed = parseFeatureList(platformHarness.files["feature_list.json"]);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.doc.features.map((feature) => feature.id)).toEqual(["H001", "H004"]);
  });

  it("reports a failed round-trip without claiming success", async () => {
    await useHarnessTaskStore.getState().load();
    platformHarness.corrupt = true;
    expect(await useHarnessTaskStore.getState().saveFeatureDraft(draft(), undefined)).toBe(false);
    expect(useHarnessTaskStore.getState().error).toMatch(/did not round-trip/);
    expect(useHarnessTaskStore.getState().features).toHaveLength(1);
  });
});

describe("shared action registry", () => {
  beforeEach(() => {
    ensureHarnessActions();
    const eventTarget = new EventTarget();
    vi.stubGlobal("window", eventTarget);
    vi.stubGlobal("CustomEvent", class<T> extends Event {
      detail: T;
      constructor(name: string, options: CustomEventInit<T>) {
        super(name);
        this.detail = options.detail as T;
      }
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("registers each required verb once and keeps custom actions", () => {
    ensureHarnessActions();
    registerAction({ id: "custom", group: "Test", label: "Custom", run: () => undefined });
    const ids = getRegisteredActions().map((action) => action.id);
    expect(ids).toEqual(expect.arrayContaining([
      "harness-new-feature",
      "harness-reload",
      "harness-init",
      "harness-audit",
      "harness-handoff",
      "approval-approve",
      "approval-reject",
      "cursor-attach",
      "session-stop",
      "custom",
    ]));
    expect(ids.filter((id) => id === "harness-init")).toHaveLength(1);
    unregisterAction("custom");
  });

  it("dispatches the parent-owned command, approval, and Cursor events", async () => {
    const events: Array<{ name: string; detail: unknown }> = [];
    const listener = (event: Event) => events.push({ name: event.type, detail: (event as CustomEvent).detail });
    const target = typeof window === "undefined" ? globalThis : window;
    for (const name of ["agent-gui:run-command", "agent-gui:approval", "agent-gui:cursor-attach"]) {
      target.addEventListener(name, listener);
    }
    try {
      dispatchHarnessCommand("init", "/project");
      dispatchHarnessCommand("audit");
      dispatchApprovalDecision("approve");
      dispatchApprovalDecision("reject");
      dispatchCursorAttach();
      expect(events).toEqual([
        { name: "agent-gui:run-command", detail: { command: "init", cwd: "/project" } },
        { name: "agent-gui:run-command", detail: { command: "audit", cwd: undefined } },
        { name: "agent-gui:approval", detail: { decision: "approve" } },
        { name: "agent-gui:approval", detail: { decision: "reject" } },
        { name: "agent-gui:cursor-attach", detail: undefined },
      ]);
    } finally {
      for (const name of ["agent-gui:run-command", "agent-gui:approval", "agent-gui:cursor-attach"]) {
        target.removeEventListener(name, listener);
      }
    }
  });

  it("adds shared harness actions to the palette while retaining existing groups", () => {
    ensureBuiltinPalettePlugins();
    const actions = collectPluginActions(() => undefined);
    const ids = actions.map((action) => action.id);
    expect(ids).toEqual(expect.arrayContaining([
      "app-main-graph",
      "profile-test-profile",
      "attach-grok-turn",
      "runtime-demo",
      "project-save",
      "harness-new-feature",
      "harness-audit",
      "cursor-attach",
    ]));
    unregisterPalettePlugin("harness-actions");
  });
});
