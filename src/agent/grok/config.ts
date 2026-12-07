/**
 * Grok credential resolution.
 *
 * The desktop shell must launch with no key. Nothing here throws.
 * Secrets stay in the environment or localStorage — never in the repo,
 * project snapshots, or session events.
 *
 * Auth scheme: `Authorization: Bearer $XAI_API_KEY`
 * https://docs.x.ai/developers/rest-api-reference/inference
 */

import { getPlatform, isTauriRuntime } from "../../platform";

/** OpenAI-compatible xAI base URL. Paths are appended (`/responses`). */
export const XAI_API_BASE = "https://api.x.ai/v1";

export const GROK_KEY_MISSING =
  "No XAI_API_KEY. In dev, set VITE_XAI_API_KEY or paste a key. In the packaged app, set XAI_API_KEY for the process or put one line in ~/.agent-os/xai_api_key. This run does not call api.x.ai.";

export const GROK_MODEL_MISSING =
  "Enter a model id from the Grok console (console.x.ai). Ids change, so AgentPanel does not ship a default.";

export const GROK_PROMPT_MISSING = "Write a prompt for this Grok turn.";

const STORAGE_KEY = "agent-os.grok.v1";

export type GrokKeySource = "env" | "file" | "local" | "turn" | "missing";

export interface GrokPublicStatus {
  keySource: Exclude<GrokKeySource, "turn">;
  hasKey: boolean;
  model: string;
  baseUrl: string;
}

interface StoredGrok {
  apiKey?: string;
  model?: string;
}

function readStored(): StoredGrok {
  try {
    if (typeof localStorage === "undefined") return {};
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const o = JSON.parse(raw) as StoredGrok;
    return {
      apiKey: typeof o.apiKey === "string" && o.apiKey.trim() ? o.apiKey.trim() : undefined,
      model: typeof o.model === "string" ? o.model : undefined,
    };
  } catch {
    return {};
  }
}

function writeStored(next: StoredGrok): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* private mode or blocked storage — the turn can still use a typed key */
  }
}

/**
 * Vite inlines VITE_XAI_API_KEY when this branch is bundled.
 * Production builds return before reading it, and esbuild drops the branch,
 * so `tauri build` does not embed a key that happened to be in the environment.
 * Packaged apps read XAI_API_KEY at process start instead.
 */
export function grokEnvKey(): string | undefined {
  if (!import.meta.env.DEV) return undefined;
  const v = import.meta.env.VITE_XAI_API_KEY;
  if (typeof v !== "string") return undefined;
  const trimmed = v.trim();
  if (!trimmed) return undefined;
  return trimmed;
}

/** Same rule, with the dev flag passed in so tests can cover a production build. */
export function readDevOrEmptyKey(dev: boolean, raw: string | undefined): string | undefined {
  if (!dev) return undefined;
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  return trimmed || undefined;
}

export function grokStatus(): GrokPublicStatus {
  const stored = readStored();
  const env = grokEnvKey();
  const keySource = env ? "env" : stored.apiKey ? "local" : "missing";
  return {
    keySource,
    hasKey: keySource !== "missing",
    model: (stored.model ?? "").trim(),
    baseUrl: XAI_API_BASE,
  };
}

export function resolveGrokRequest(override?: {
  apiKey?: string;
  model?: string;
  baseUrl?: string;
}): {
  apiKey: string | null;
  keySource: GrokKeySource;
  model: string;
  baseUrl: string;
} {
  const stored = readStored();
  const env = grokEnvKey();
  const typed = override?.apiKey?.trim() || "";
  const apiKey = typed || env || stored.apiKey || null;
  const keySource: GrokKeySource = typed ? "turn" : env ? "env" : stored.apiKey ? "local" : "missing";
  const model = (override?.model ?? stored.model ?? "").trim();
  const baseUrl = (override?.baseUrl?.trim() || XAI_API_BASE).replace(/\/$/, "");
  return { apiKey, keySource, model, baseUrl };
}

export interface GrokLaunch {
  apiKey: string | null;
  keySource: GrokKeySource;
  model: string;
  baseUrl: string;
  /** Desktop process has XAI_API_KEY or ~/.agent-os/xai_api_key. The secret stays in that process. */
  useHostKey: boolean;
}

export function canCallXai(apiKey: string | null | undefined, useHostKey: boolean): boolean {
  return Boolean(apiKey?.trim()) || useHostKey;
}

/**
 * Resolve a key without calling the network.
 * A packaged window with only a process key sets `useHostKey` and leaves `apiKey` null.
 */
export async function resolveGrokLaunch(override?: {
  apiKey?: string;
  model?: string;
  baseUrl?: string;
}): Promise<GrokLaunch> {
  const sync = resolveGrokRequest(override);
  if (sync.apiKey) return { ...sync, useHostKey: false };
  if (!isTauriRuntime()) return { ...sync, useHostKey: false };
  try {
    const platform = await getPlatform();
    const host = (await platform.xaiKeyStatus?.()) ?? "missing";
    if (host === "missing") return { ...sync, useHostKey: false };
    return {
      apiKey: null,
      keySource: host,
      model: sync.model,
      baseUrl: sync.baseUrl,
      useHostKey: true,
    };
  } catch {
    return { ...sync, useHostKey: false };
  }
}

/** Persist the model id. Pass `apiKey` only when the operator asked to remember it. */
export function saveGrokLocal(patch: { model?: string; apiKey?: string }): void {
  const next = readStored();
  if (patch.model !== undefined) next.model = patch.model;
  if (patch.apiKey?.trim()) next.apiKey = patch.apiKey.trim();
  writeStored(next);
}

export function clearGrokLocalKey(): void {
  const next = readStored();
  delete next.apiKey;
  writeStored(next);
}
