/** feature_list.json from the agent-harness contract. Unknown fields are kept. */

export interface FeatureRecord {
  id: string;
  title: string;
  status: string;
  priority?: number;
  depends_on?: string[];
  definition_of_done?: string[];
  evidence?: string;
  notes?: string;
  [key: string]: unknown;
}

export interface FeatureListFile {
  version: number;
  description?: string;
  features: FeatureRecord[];
  [key: string]: unknown;
}

export type FeatureStatus = "todo" | "in_progress" | "done";

export function parseFeatureList(text: string): { ok: true; doc: FeatureListFile } | { ok: false; reason: string } {
  let value: unknown;
  try {
    value = JSON.parse(text) as unknown;
  } catch (e) {
    return { ok: false, reason: `feature_list.json is not JSON (${e instanceof Error ? e.message : String(e)})` };
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, reason: "feature_list.json must be an object" };
  }
  const doc = value as FeatureListFile;
  if (typeof doc.version !== "number") return { ok: false, reason: "feature_list.json needs a numeric version" };
  if (!Array.isArray(doc.features)) return { ok: false, reason: "feature_list.json needs a features array" };
  for (const f of doc.features) {
    if (!f || typeof f !== "object") return { ok: false, reason: "a feature entry is not an object" };
    if (typeof f.id !== "string" || !f.id) return { ok: false, reason: "a feature is missing id" };
    if (typeof f.title !== "string") return { ok: false, reason: `feature ${f.id} is missing title` };
    if (typeof f.status !== "string") return { ok: false, reason: `feature ${f.id} is missing status` };
  }
  return { ok: true, doc };
}

export function serializeFeatureList(doc: FeatureListFile): string {
  return `${JSON.stringify(doc, null, 2)}\n`;
}

/**
 * Mutates `doc`. `done` requires non-empty evidence.
 * Starting a feature demotes any other `in_progress` row to `todo` (one active feature).
 */
export function applyFeatureStatus(
  doc: FeatureListFile,
  id: string,
  status: FeatureStatus,
  evidence?: string
): { ok: true } | { ok: false; reason: string } {
  const item = doc.features.find((f) => f.id === id);
  if (!item) return { ok: false, reason: `No feature ${id} in feature_list.json` };
  if (status === "done") {
    const ev = evidence?.trim() ?? "";
    if (!ev) return { ok: false, reason: "Marking done requires evidence. The harness contract refuses an empty evidence field." };
    item.evidence = ev;
  }
  if (status === "in_progress") {
    for (const other of doc.features) {
      if (other.id !== id && other.status === "in_progress") other.status = "todo";
    }
  }
  item.status = status;
  return { ok: true };
}

export function activeFeature(doc: FeatureListFile): FeatureRecord | undefined {
  return doc.features.find((f) => f.status === "in_progress");
}
