import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyHandoffToGraph,
  normalizeOwnership,
  ownershipSnapshot,
  type HandoffCard,
  type OwnershipState,
} from "../src/agent/handoffModel";
import {
  parseSessionHandoff,
  patchSessionHandoff,
  type AgentHandoffState,
  type TraceStep,
} from "../src/harness/sessionHandoffDoc";
import { useOwnershipStore } from "../src/store/ownershipStore";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const file = new Map<string, string>();
const readHarnessFile = vi.fn(async (name: string) => {
  const text = file.get(name);
  if (text === undefined) throw new Error(`Missing ${name}`);
  return { text, source: "repo" as const };
});
const writeHarnessFile = vi.fn(async (name: string, content: string) => {
  file.set(name, content);
  return "repo" as const;
});

vi.mock("../src/platform", () => ({
  getPlatform: async () => ({ readHarnessFile, writeHarnessFile }),
}));

const acceptedCard: HandoffCard = {
  fromNodeId: "agent-a",
  toNodeId: "agent-b",
  fromLabel: "Architect",
  toLabel: "Builder",
  summary: "Implement ownership.",
  status: "accepted",
  sessionId: "session-a",
  ownerNodeId: "agent-b",
  owners: ["agent-b", "agent-c"],
  queuedNodeIds: ["agent-c"],
  history: [],
  updatedAt: "2026-12-07T09:00:00.000Z",
};

const handoff: AgentHandoffState = {
  from: "agent-a",
  to: "agent-b",
  fromLabel: "Architect",
  toLabel: "Builder",
  summary: "Implement ownership.",
  status: "accepted",
  session: "session-a",
  owner: "agent-b",
  ownership: {
    ownerNodeId: "agent-b",
    queuedNodeIds: ["agent-c"],
    history: [{
      id: "event-1",
      fromNodeId: "agent-a",
      toNodeId: "agent-b",
      action: "delegated",
      summary: "Build it",
      at: "2026-12-07T09:00:00.000Z",
    }],
    updatedAt: "2026-12-07T09:00:00.000Z",
  },
};

const step: TraceStep = {
  ts: "2026-12-07T09:01:00Z",
  action: "tool",
  kind: "write",
  label: "write_file",
  input: "{}",
  output: "wrote ownership",
  target: "file-a",
  session: "session-a",
};

const template = `# session-handoff.md

## Timing

Keep this timing table.

## Resume checklist

- [ ] Keep this checklist.

## Known failure modes

Keep these failure modes.

## Agent handoff

- **From:**
- **Status:** none

## Step log

No steps recorded.
`;

beforeEach(async () => {
  file.clear();
  file.set("session-handoff.md", template);
  readHarnessFile.mockClear();
  writeHarnessFile.mockClear();
  useOwnershipStore.getState().resetOwnership();
});

describe("N-agent ownership", () => {
  it("transfers ownership through three agents and keeps an ordered queue", () => {
    let store = useOwnershipStore.getState();
    const queued = store.enqueue("agent-c");
    expect(queued).toMatchObject({ ok: true });
    if (queued.ok) expect(queued.ownership.queuedNodeIds).toEqual(["agent-c"]);
    expect(store.delegate("agent-a", "agent-b").ok).toBe(true);
    store = useOwnershipStore.getState();
    expect(store.snapshot()).toMatchObject({
      currentOwner: "agent-b",
      owners: ["agent-b", "agent-c", "agent-a"],
      queue: ["agent-c"],
    });

    expect(store.delegate("agent-b", "agent-c").ok).toBe(true);
    store = useOwnershipStore.getState();
    expect(store.currentOwner()).toBe("agent-c");
    expect(store.queue()).toEqual([]);
    expect(store.ownership.history.map((entry) => entry.action)).toEqual([
      "queued", "delegated", "delegated",
    ]);
  });

  it("rejects duplicate queue entries and delegation by a non-owner", () => {
    let store = useOwnershipStore.getState();
    store.replaceOwnership({ ownerNodeId: "agent-b", queuedNodeIds: [], history: [], updatedAt: "" });
    expect(store.enqueue("agent-c").ok).toBe(true);
    store = useOwnershipStore.getState();
    expect(store.queue()).toEqual(["agent-c"]);
    const duplicate = store.enqueue("agent-c");
    expect(duplicate).toMatchObject({ ok: false });
    if (!duplicate.ok) expect(duplicate.error).toContain("already queued");

    const wrongOwner = store.delegate("agent-a", "agent-d");
    expect(wrongOwner).toMatchObject({ ok: false });
    expect(useOwnershipStore.getState().currentOwner()).toBe("agent-b");
    expect(useOwnershipStore.getState().queue()).toEqual(["agent-c"]);
  });

  it("reject and cancel preserve owner, queue, and unrelated ownership", () => {
    let store = useOwnershipStore.getState();
    store.replaceOwnership({ ownerNodeId: "agent-b", queuedNodeIds: ["agent-c"], history: [], updatedAt: "" });
    expect(store.reject("agent-b").ok).toBe(true);
    expect(useOwnershipStore.getState().currentOwner()).toBe("agent-b");
    expect(useOwnershipStore.getState().queue()).toEqual(["agent-c"]);
    store = useOwnershipStore.getState();
    expect(store.cancel("agent-b").ok).toBe(true);
    expect(useOwnershipStore.getState().currentOwner()).toBe("agent-b");
    expect(useOwnershipStore.getState().queue()).toEqual(["agent-c"]);
    expect(useOwnershipStore.getState().ownership.history.map((entry) => entry.action)).toEqual(["rejected", "cancelled"]);

    const graph = applyHandoffToGraph({
      nodes: [
        { id: "agent-b", kind: "agent", x: 0, y: 0, data: { label: "Builder" } },
        { id: "agent-c", kind: "agent", x: 100, y: 0, data: { label: "Reviewer" } },
        { id: "agent-d", kind: "agent", x: 200, y: 0, data: { label: "Other", attribution: "owns · independent task" } },
      ],
      edges: [],
    }, { ...acceptedCard, status: "rejected", ownerNodeId: "" });
    expect(graph.nodes[0].data.attribution).toBeUndefined();
    expect(graph.nodes[2].data.attribution).toBe("owns · independent task");
  });

  it("completes the owner and advances the first queued agent", () => {
    let store = useOwnershipStore.getState();
    store.replaceOwnership({ ownerNodeId: "agent-b", queuedNodeIds: ["agent-c"], history: [], updatedAt: "" });
    expect(store.complete("agent-b").ok).toBe(true);
    store = useOwnershipStore.getState();
    expect(store.currentOwner()).toBe("agent-c");
    expect(store.queue()).toEqual([]);
    expect(store.ownership.history.at(-1)?.action).toBe("completed");
    expect(store.ownership.history).toHaveLength(1);
  });

  it("migrates an old accepted handoff without a queue", () => {
    const markdown = template.replace("- **Status:** none", "- **From:** agent-a\n- **To:** agent-b\n- **Status:** accepted\n- **Owner:** agent-b");
    const parsed = parseSessionHandoff(markdown);
    expect(parsed.handoff.ownership).toBeUndefined();
    useOwnershipStore.getState().loadFromSessionHandoff(markdown);
    expect(useOwnershipStore.getState().ownership).toEqual({
      ownerNodeId: "agent-b", queuedNodeIds: [], history: [], updatedAt: "",
    });
    expect(useOwnershipStore.getState().currentOwner()).toBe("agent-b");
    expect(useOwnershipStore.getState().enqueue("agent-c").ok).toBe(true);
  });

  it("round-trips the Ownership section and retains the contract sections and step log", () => {
    const raw = readFileSync(path.join(root, "session-handoff.md"), "utf8");
    const patched = patchSessionHandoff(raw, handoff, [step]);
    expect(patched).toContain("## Ownership");
    expect(patched).toContain("## Timing");
    expect(patched).toContain("## Resume checklist");
    expect(patched).toContain("## Known failure modes");
    expect(patched).toContain("## Step log");
    expect(parseSessionHandoff(patched).handoff.ownership).toEqual(handoff.ownership);
    expect(parseSessionHandoff(patched).steps).toEqual([step]);
  });

  it("persists ownership through session-handoff.md without clearing unrelated content", async () => {
    useOwnershipStore.getState().replaceOwnership(handoff.ownership!);
    await useOwnershipStore.getState().persist();
    const written = file.get("session-handoff.md")!;
    expect(written).toContain("Keep this timing table.");
    expect(written).toContain("Keep this checklist.");
    expect(written).toContain("Keep these failure modes.");
    expect(parseSessionHandoff(written).handoff.ownership).toEqual(handoff.ownership);
    expect(writeHarnessFile).toHaveBeenCalledWith("session-handoff.md", written);
  });

  it("normalizes duplicate and current-owner queue entries", () => {
    expect(normalizeOwnership({
      ownerNodeId: "a",
      queuedNodeIds: ["a", "b", "b", " "],
      history: [],
      updatedAt: "",
    }).queuedNodeIds).toEqual(["b"]);
    expect(ownershipSnapshot(normalizeOwnership({ ownerNodeId: "a" })).owners).toEqual(["a"]);
  });
});
