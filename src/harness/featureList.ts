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

export interface FeatureDraft {
  id: string;
  title: string;
  status: FeatureStatus;
  priority: number;
  depends_on: string[];
  definition_of_done: string[];
  notes: string;
  [key: string]: unknown;
}

function uniqueStrings(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) return null;
  const items = value.map((item) => (item as string).trim()).filter(Boolean);
  return [...new Set(items)];
}

export function validateFeatureDraft(draft: FeatureDraft, evidence?: string): string | null {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(draft.id)) {
    return "Feature ID must start with a letter or number and use only letters, numbers, dots, underscores, or hyphens.";
  }
  if (!draft.title.trim()) return "Feature title is required.";
  if (!["todo", "in_progress", "done"].includes(draft.status)) return "Choose a valid feature status.";
  if (!Number.isInteger(draft.priority) || draft.priority < 0) return "Priority must be a non-negative whole number.";
  if (!Array.isArray(draft.depends_on) || draft.depends_on.some((id) => typeof id !== "string" || !id.trim())) {
    return "Dependencies must be feature IDs.";
  }
  if (draft.depends_on.some((id) => id.trim() === draft.id)) return "A feature cannot depend on itself.";
  if (
    !Array.isArray(draft.definition_of_done) ||
    draft.definition_of_done.some((item) => typeof item !== "string")
  ) {
    return "Definition of done must be a list of text items.";
  }
  if (draft.status === "done") {
    const doneEvidence = draft.evidence === undefined ? evidence : draft.evidence;
    if (typeof doneEvidence !== "string" || !doneEvidence.trim()) {
      return "A done feature requires evidence. Choose Todo or In progress for a feature without evidence.";
    }
  }
  return null;
}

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
    const dependsOn = uniqueStrings(f.depends_on ?? []);
    const definition = uniqueStrings(f.definition_of_done ?? []);
    if (f.depends_on !== undefined && !dependsOn) {
      return { ok: false, reason: `feature ${f.id} has invalid depends_on` };
    }
    if (f.definition_of_done !== undefined && !definition) {
      return { ok: false, reason: `feature ${f.id} has invalid definition_of_done` };
    }
    if (f.priority !== undefined && (typeof f.priority !== "number" || !Number.isInteger(f.priority) || f.priority < 0)) {
      return { ok: false, reason: `feature ${f.id} has invalid priority` };
    }
  }
  const ids = new Set<string>();
  for (const feature of doc.features) {
    if (ids.has(feature.id)) return { ok: false, reason: `duplicate feature id ${feature.id}` };
    ids.add(feature.id);
    for (const dependency of feature.depends_on ?? []) {
      if (!ids.has(dependency) && !doc.features.some((f) => f.id === dependency)) {
        return { ok: false, reason: `feature ${feature.id} depends on missing feature ${dependency}` };
      }
    }
  }
  if (doc.features.filter((feature) => feature.status === "in_progress").length > 1) {
    return { ok: false, reason: "Only one feature can be in_progress" };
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

export function featureFromDraft(draft: FeatureDraft): FeatureRecord {
  return {
    ...draft,
    id: draft.id.trim(),
    title: draft.title.trim(),
    priority: draft.priority,
    depends_on: [...new Set(draft.depends_on.map((id) => id.trim()))],
    definition_of_done: [...new Set(draft.definition_of_done.map((item) => item.trim()).filter(Boolean))],
    notes: draft.notes.trim(),
  };
}

export function saveFeature(
  doc: FeatureListFile,
  draft: FeatureDraft,
  originalId?: string
): { ok: true; doc: FeatureListFile; feature: FeatureRecord } | { ok: false; reason: string } {
  const existing = originalId === undefined ? undefined : doc.features.find((f) => f.id === originalId);
  const invalid = validateFeatureDraft(draft, existing?.evidence);
  if (invalid) return { ok: false, reason: invalid };
  const id = draft.id.trim();
  if (originalId !== undefined && !doc.features.some((f) => f.id === originalId)) {
    return { ok: false, reason: `No feature ${originalId} to edit.` };
  }
  if (doc.features.some((f) => f.id === id && f.id !== originalId)) {
    return { ok: false, reason: `Feature ID ${id} already exists.` };
  }
  if (draft.status !== "in_progress" && doc.features.some((f) => f.id !== originalId && f.status === "in_progress")) {
    return { ok: false, reason: "Another feature is already in_progress. Set it to todo first." };
  }
  const copy = JSON.parse(JSON.stringify(doc)) as FeatureListFile;
  const feature = featureFromDraft(draft);
  const index = originalId === undefined ? copy.features.length : copy.features.findIndex((f) => f.id === originalId);
  if (feature.status === "done" && feature.evidence === undefined && typeof existing?.evidence === "string") {
    feature.evidence = existing.evidence;
  }
  if (originalId === undefined) copy.features.push(feature);
  else copy.features[index] = { ...copy.features[index], ...feature };
  const parsed = parseFeatureList(serializeFeatureList(copy));
  if (!parsed.ok) return parsed;
  return { ok: true, doc: parsed.doc, feature: parsed.doc.features[index] };
}
