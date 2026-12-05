/** Harness files this app reads and writes. Same names as agent-harness. */

export const HARNESS_FILE_NAMES = [
  "feature_list.json",
  "progress.md",
  "session-handoff.md",
  "runs.md",
] as const;

export type HarnessFileName = (typeof HARNESS_FILE_NAMES)[number];

export function isHarnessFileName(name: string): name is HarnessFileName {
  return (HARNESS_FILE_NAMES as readonly string[]).includes(name);
}

/** Dev-server path segment → harness file. Rejects traversal. */
export function parseHarnessFileName(urlPath: string): HarnessFileName | null {
  const name = decodeURIComponent(urlPath.split("?")[0] ?? "").replace(/^\/+/, "");
  if (!name || name.includes("..") || name.includes("/") || name.includes("\\")) return null;
  return isHarnessFileName(name) ? name : null;
}

/** Dev-server path segment → xAI path. Only the two routes this client calls. */
export function parseXaiProxyPath(urlPath: string): "/v1/models" | "/v1/responses" | null {
  const name = (urlPath.split("?")[0] ?? "").replace(/^\/+/, "");
  if (name === "models") return "/v1/models";
  if (name === "responses") return "/v1/responses";
  return null;
}
