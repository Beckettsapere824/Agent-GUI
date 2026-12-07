import type { ActivityEvent, ActivityKind } from "../store/activityStore";
import { useActivityStore } from "../store/activityStore";
import { useGraphStore } from "../store/graphStore";
import { getPlatform } from "../platform";
import { applyHandoffToGraph, ownershipCardFields, ownershipFromCard, type HandoffCard } from "../agent/handoffModel";
import { useOwnershipStore } from "../store/ownershipStore";
import {
  mergeSteps,
  parseSessionHandoff,
  patchSessionHandoff,
  type AgentHandoffState,
  type TraceStep,
} from "./sessionHandoffDoc";
import { prependRunEntry } from "./runsDoc";

function isoFromMs(ms: number): string {
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");
}

function eventToStep(event: ActivityEvent): TraceStep | null {
  const step = event.step;
  if (!step) return null;
  if (!step.output) return null;
  const kind = event.kind;
  const action = event.label.startsWith("owns") || event.label === "handoff" ? "handoff" : kind;
  return {
    ts: isoFromMs(event.ts),
    action,
    kind,
    label: event.label,
    input: step.input,
    output: step.output,
    target: step.targetNodeId ?? event.nodeId ?? "",
    session: step.sessionId ?? event.sessionId ?? "",
  };
}

function cardToState(card: HandoffCard): AgentHandoffState {
  return {
    from: card.fromNodeId,
    to: card.toNodeId,
    fromLabel: card.fromLabel,
    toLabel: card.toLabel,
    summary: card.summary,
    status: card.status,
    session: card.sessionId,
    owner: card.ownerNodeId,
    ownership: ownershipFromCard(card),
  };
}

let chain: Promise<void> = Promise.resolve();

export function enqueueHarnessWrite(job: () => Promise<void>): Promise<void> {
  const run = chain.then(job, job);
  chain = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

async function readText(name: "session-handoff.md" | "runs.md"): Promise<string | null> {
  try {
    const platform = await getPlatform();
    return (await platform.readHarnessFile(name)).text;
  } catch {
    return null;
  }
}

/** Write the step log from in-memory events. Keeps the current handoff card. */
export function scheduleTracePersist(): void {
  void enqueueHarnessWrite(async () => {
    const current = await readText("session-handoff.md");
    if (current == null) return;
    const parsed = parseSessionHandoff(current);
    const fresh = useActivityStore
      .getState()
      .events.map(eventToStep)
      .filter((s): s is TraceStep => !!s);
    const steps = mergeSteps(fresh, parsed.steps);
    const next = patchSessionHandoff(current, parsed.handoff, steps);
    if (next === current) return;
    const platform = await getPlatform();
    await platform.writeHarnessFile("session-handoff.md", next);
  });
}

/** Record a settled handoff in session-handoff.md and prepend runs.md. */
export function persistHandoffCard(card: HandoffCard): Promise<void> {
  void useOwnershipStore.getState().persistFromCard(card).catch(() => undefined);
  return enqueueHarnessWrite(async () => {
    const current = await readText("session-handoff.md");
    if (current == null) return;
    const parsed = parseSessionHandoff(current);
    const fresh = useActivityStore
      .getState()
      .events.map(eventToStep)
      .filter((s): s is TraceStep => !!s);
    const steps = mergeSteps(fresh, parsed.steps);
    const next = patchSessionHandoff(current, cardToState(card), steps);
    const platform = await getPlatform();
    await platform.writeHarnessFile("session-handoff.md", next);

    const runs = await readText("runs.md");
    if (runs == null) return;
    const entry = prependRunEntry(runs, {
      date: new Date().toISOString().slice(0, 10),
      title: `agent handoff ${card.fromLabel} → ${card.toLabel}`,
      feature: "handoff",
      outcome: card.status,
      advanced: card.summary,
      quality: card.status === "accepted" ? "clean" : "incomplete",
      notes: `session ${card.sessionId}. owner ${card.ownerNodeId || "unchanged"}.`,
    });
    await platform.writeHarnessFile("runs.md", entry);
  });
}

function kindOf(value: string): ActivityKind {
  if (value === "read" || value === "write" || value === "tool" || value === "think" || value === "error") {
    return value;
  }
  return "think";
}

/**
 * Cold start: rebuild inspectable steps and ownership from the harness files.
 * No project snapshot is consulted. Missing sections leave the graph alone.
 */
export async function restoreHarnessTrace(): Promise<void> {
  const text = await readText("session-handoff.md");
  if (text == null) return;
  const parsed = parseSessionHandoff(text);
  useOwnershipStore.getState().loadFromSessionHandoff(text);

  if (useActivityStore.getState().events.length === 0 && parsed.steps.length > 0) {
    const restored: ActivityEvent[] = parsed.steps.map((step, index) => {
      const ts = Date.parse(step.ts);
      return {
        id: `restored-${index}-${step.ts}`,
        ts: Number.isFinite(ts) ? ts : Date.now() - index,
        kind: kindOf(step.kind),
        label: step.label || step.action,
        detail: step.output.split("\n")[0]?.slice(0, 160) ?? "",
        nodeId: step.target || undefined,
        sessionId: step.session || undefined,
        step: {
          input: step.input,
          output: step.output,
          targetNodeId: step.target || undefined,
          sessionId: step.session || undefined,
        },
      };
    });
    useActivityStore.getState().replaceTrace(restored);
  }

  if (!parsed.handoffPresent) return;
  if (parsed.handoff.status === "none" && !parsed.handoff.from) return;
  const card: HandoffCard = {
    fromNodeId: parsed.handoff.from,
    toNodeId: parsed.handoff.to,
    fromLabel: parsed.handoff.fromLabel || parsed.handoff.from,
    toLabel: parsed.handoff.toLabel || parsed.handoff.to,
    summary: parsed.handoff.summary,
    status: parsed.handoff.status === "none" ? "cancelled" : parsed.handoff.status,
    sessionId: parsed.handoff.session,
    ownerNodeId: parsed.handoff.status === "accepted" ? parsed.handoff.owner || parsed.handoff.to : "",
    ...ownershipCardFields(useOwnershipStore.getState().ownership),
  };
  if (parsed.handoff.status !== "accepted") {
    Object.assign(card, { owners: undefined, queuedNodeIds: undefined, history: undefined, updatedAt: undefined });
  }
  const current = useGraphStore.getState().graph;
  const next = applyHandoffToGraph(current, card);
  if (next !== current) useGraphStore.getState().replaceGraph(next);
}
