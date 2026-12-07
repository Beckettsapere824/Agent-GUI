/**
 * Read and write the runtime trace inside session-handoff.md.
 *
 * The file stays the harness handoff: Timing, Resume checklist, and Known
 * failure modes are left in place. Two sections carry the GUI objects:
 *
 * - `## Agent handoff` uses the same `- **Label:** value` bullets as
 *   progress.md Current.
 * - `## Step log` uses the action-ledger block (`### time | id | type` and
 *   `- **field**: value` from docs/action-ledger.md in agent-harness).
 *
 * Newlines in a step field are escaped so one block stays one record.
 * This is not a second file format.
 */

import {
  normalizeOwnership,
  type OwnershipHistoryEntry,
  type OwnershipState,
} from "../agent/handoffModel";

export type HandoffStatus = "none" | "accepted" | "rejected" | "cancelled";

export interface AgentHandoffState {
  from: string;
  to: string;
  fromLabel: string;
  toLabel: string;
  summary: string;
  status: HandoffStatus;
  session: string;
  owner: string;
  /** Optional so every existing two-agent caller remains source-compatible. */
  ownership?: OwnershipState;
}

export interface TraceStep {
  /** ISO-8601, seconds precision, from the action-ledger heading. */
  ts: string;
  action: string;
  kind: string;
  label: string;
  input: string;
  output: string;
  target: string;
  session: string;
}

export interface SessionHandoffTrace {
  /** False when the file has no Agent handoff section at all. */
  handoffPresent: boolean;
  handoff: AgentHandoffState;
  steps: TraceStep[];
}

export const EMPTY_HANDOFF: AgentHandoffState = {
  from: "",
  to: "",
  fromLabel: "",
  toLabel: "",
  summary: "",
  status: "none",
  session: "",
  owner: "",
};

const OWNERSHIP_CAP = 200;
const STEP_CAP = 40;
const FIELD_CAP = 4000;

function parseStringArray(raw: string): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === "string");
  } catch {
    return raw.split(",").map((item) => item.trim()).filter(Boolean);
  }
}

function parseOwnership(body: string | null): OwnershipState | undefined {
  if (body == null || body.trim() === "No ownership recorded.") return undefined;
  let history: OwnershipHistoryEntry[] = [];
  const rawHistory = bulletValue(body, "History");
  if (rawHistory) {
    try {
      const parsed: unknown = JSON.parse(rawHistory);
      if (Array.isArray(parsed)) {
        history = parsed.filter((item): item is OwnershipHistoryEntry => {
          if (!item || typeof item !== "object") return false;
          const entry = item as Record<string, unknown>;
          return (
            typeof entry.id === "string" &&
            typeof entry.fromNodeId === "string" &&
            typeof entry.toNodeId === "string" &&
            typeof entry.action === "string" &&
            ["queued", "delegated", "rejected", "cancelled", "completed", "complete"].includes(entry.action) &&
            typeof entry.summary === "string" &&
            typeof entry.at === "string"
          );
        });
      }
    } catch {
      history = [];
    }
  }
  return normalizeOwnership({
    ownerNodeId: bulletValue(body, "Current owner") || bulletValue(body, "Owner"),
    queuedNodeIds: parseStringArray(bulletValue(body, "Queue")),
    history,
    updatedAt: bulletValue(body, "Updated"),
  });
}

type ScalarHandoffField = Exclude<keyof AgentHandoffState, "ownership">;

const HANDOFF_FIELDS: { key: ScalarHandoffField; label: string }[] = [
  { key: "from", label: "From" },
  { key: "to", label: "To" },
  { key: "fromLabel", label: "From label" },
  { key: "toLabel", label: "To label" },
  { key: "summary", label: "Summary" },
  { key: "status", label: "Status" },
  { key: "session", label: "Session" },
  { key: "owner", label: "Owner" },
];

function sectionRange(lines: string[], heading: string): { start: number; end: number } | null {
  const start = lines.findIndex((l) => l.trim() === `## ${heading}`);
  if (start < 0) return null;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i].startsWith("## ")) {
      end = i;
      break;
    }
  }
  return { start, end };
}

function sectionBody(markdown: string, heading: string): string | null {
  const lines = markdown.split(/\r?\n/);
  const range = sectionRange(lines, heading);
  if (!range) return null;
  return lines.slice(range.start + 1, range.end).join("\n");
}

/** progress.md bullet: `- **Label:** value` */
function bulletValue(body: string, label: string): string {
  const prefix = `- **${label}:**`;
  for (const line of body.split(/\r?\n/)) {
    if (line.startsWith(prefix)) return line.slice(prefix.length).trim();
  }
  return "";
}

function asStatus(value: string): HandoffStatus {
  if (value === "accepted" || value === "rejected" || value === "cancelled") return value;
  return "none";
}

export function escapeTraceField(value: string): string {
  const clipped = value.length > FIELD_CAP ? `${value.slice(0, FIELD_CAP)}\n… truncated` : value;
  return clipped.replace(/\\/g, "\\\\").replace(/\r\n/g, "\n").replace(/\n/g, "\\n").replace(/\r/g, "\\n");
}

export function unescapeTraceField(value: string): string {
  let out = "";
  for (let i = 0; i < value.length; i++) {
    if (value[i] === "\\" && i + 1 < value.length) {
      const n = value[i + 1];
      if (n === "n") {
        out += "\n";
        i++;
        continue;
      }
      if (n === "\\") {
        out += "\\";
        i++;
        continue;
      }
      out += n;
      i++;
      continue;
    }
    out += value[i];
  }
  return out;
}

function oneLine(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function parseHandoff(body: string | null): { present: boolean; handoff: AgentHandoffState } {
  if (body == null) return { present: false, handoff: { ...EMPTY_HANDOFF } };
  const handoff: AgentHandoffState = { ...EMPTY_HANDOFF };
  for (const field of HANDOFF_FIELDS) {
    const raw = bulletValue(body, field.label);
    if (field.key === "status") handoff.status = asStatus(raw);
    else handoff[field.key] = raw;
  }
  return { present: true, handoff };
}

function parseSteps(body: string | null): TraceStep[] {
  if (!body) return [];
  const lines = body.split(/\r?\n/);
  const steps: TraceStep[] = [];
  let current: { ts: string; session: string; action: string; fields: Record<string, string> } | null = null;

  const flush = () => {
    if (!current) return;
    const sessionField = unescapeTraceField(current.fields.session ?? "");
    steps.push({
      ts: current.ts,
      action: current.action,
      kind: unescapeTraceField(current.fields.kind ?? current.action),
      label: unescapeTraceField(current.fields.label ?? current.action),
      input: unescapeTraceField(current.fields.input ?? ""),
      output: unescapeTraceField(current.fields.output ?? ""),
      target: unescapeTraceField(current.fields.target ?? ""),
      session: sessionField === "-" ? current.session === "-" ? "" : current.session : sessionField,
    });
    current = null;
  };

  for (const line of lines) {
    if (line.startsWith("### ")) {
      flush();
      const parts = line.slice(4).split(" | ");
      const ts = (parts[0] ?? "").trim();
      const session = (parts[1] ?? "").trim();
      const action = (parts[2] ?? "tool").trim();
      if (!ts) continue;
      current = { ts, session: session === "-" ? "" : session, action: action || "tool", fields: {} };
      continue;
    }
    if (!current) continue;
    const match = line.match(/^- \*\*([a-z]+)\*\*: ?(.*)$/);
    if (!match) continue;
    current.fields[match[1]] = match[2] ?? "";
  }
  flush();
  return steps;
}

export function parseSessionHandoff(markdown: string): SessionHandoffTrace {
  const handoffBody = sectionBody(markdown, "Agent handoff");
  const handoff = parseHandoff(handoffBody);
  const ownership = parseOwnership(sectionBody(markdown, "Ownership"));
  const resolvedOwnership = ownership ?? handoff.handoff.ownership;
  return {
    handoffPresent: handoff.present || ownership !== undefined,
    handoff: resolvedOwnership ? { ...handoff.handoff, ownership: resolvedOwnership } : handoff.handoff,
    steps: parseSteps(sectionBody(markdown, "Step log")),
  };
}

function renderHandoff(card: AgentHandoffState): string {
  const lines = HANDOFF_FIELDS.map((field) => {
    const value = field.key === "summary" || field.key === "fromLabel" || field.key === "toLabel"
      ? oneLine(card[field.key])
      : card[field.key];
    return `- **${field.label}:** ${value}`;
  });
  return lines.join("\n");
}

function renderOwnership(ownership: OwnershipState | undefined): string {
  if (!ownership) return "No ownership recorded.";
  const state = normalizeOwnership(ownership);
  return [
    `- **Current owner:** ${state.ownerNodeId}`,
    `- **Queue:** ${JSON.stringify(state.queuedNodeIds.slice(0, OWNERSHIP_CAP))}`,
    `- **History:** ${JSON.stringify(state.history.slice(-OWNERSHIP_CAP))}`,
    `- **Updated:** ${state.updatedAt}`,
  ].join("\n");
}

function renderSteps(steps: TraceStep[]): string {
  const capped = steps.slice(0, STEP_CAP);
  if (capped.length === 0) return "No steps recorded.";
  return capped
    .map((step) => {
      const session = step.session || "-";
      const action = step.action || step.kind || "tool";
      return [
        `### ${step.ts} | ${session} | ${action}`,
        `- **input**: ${escapeTraceField(step.input)}`,
        `- **output**: ${escapeTraceField(step.output)}`,
        `- **target**: ${escapeTraceField(step.target)}`,
        `- **session**: ${escapeTraceField(step.session || "-")}`,
        `- **kind**: ${escapeTraceField(step.kind)}`,
        `- **label**: ${escapeTraceField(step.label)}`,
      ].join("\n");
    })
    .join("\n\n");
}

function replaceSection(markdown: string, heading: string, body: string): string {
  const newline = markdown.includes("\r\n") ? "\r\n" : "\n";
  const lines = markdown.split(/\r?\n/);
  const block = [`## ${heading}`, "", ...body.replace(/\s*$/, "").split(/\r?\n/), ""];
  const range = sectionRange(lines, heading);
  let next: string[];
  if (!range) {
    while (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
    next = [...lines, "", ...block];
  } else {
    next = [...lines.slice(0, range.start), ...block, ...lines.slice(range.end)];
  }
  let text = next.join(newline).replace(/(?:\r?\n){3,}/g, newline + newline);
  if (!text.endsWith(newline)) text += newline;
  return text;
}

/** Replace only the runtime sections. Every other heading stays. */
export function patchSessionHandoff(
  markdown: string,
  handoff: AgentHandoffState,
  steps: TraceStep[]
): string {
  const withHandoff = replaceSection(markdown, "Agent handoff", renderHandoff(handoff));
  const withOwnership = replaceSection(
    withHandoff,
    "Ownership",
    renderOwnership(handoff.ownership)
  );
  return replaceSection(withOwnership, "Step log", renderSteps(steps));
}

export function mergeSteps(newestFirst: TraceStep[], already: TraceStep[]): TraceStep[] {
  const seen = new Set<string>();
  const out: TraceStep[] = [];
  for (const step of [...newestFirst, ...already]) {
    const key = [step.ts, step.session, step.target, step.label, step.input, step.output].join("\u0000");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(step);
    if (out.length >= STEP_CAP) break;
  }
  return out;
}
