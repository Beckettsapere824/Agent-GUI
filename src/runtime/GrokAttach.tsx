import { useEffect, useMemo, useRef, useState } from "react";
import { applyProfile } from "../domain/profiles";
import {
  GROK_KEY_MISSING,
  clearGrokLocalKey,
  grokStatus,
  saveGrokLocal,
} from "../agent/grok/config";
import { lookupGrokModel } from "../agent/grok/models";
import { resolveGrokTarget } from "../agent/grok/target";
import { getPlatform, isTauriRuntime } from "../platform";
import type { XaiKeyLocation } from "../platform/types";
import { useGraphStore } from "../store/graphStore";
import { useSessionStore } from "../store/sessionStore";

export const FOCUS_GROK_EVENT = "agent-os:focus-grok";

export function focusGrokAttach(): void {
  window.dispatchEvent(new Event(FOCUS_GROK_EVENT));
}

export function GrokAttach() {
  const attachGrok = useSessionStore((s) => s.attachGrok);
  const sessions = useSessionStore((s) => s.sessions);
  const graph = useGraphStore((s) => s.graph);
  const selectedNodeId = useGraphStore((s) => s.selectedNodeId);

  const [rev, setRev] = useState(0);
  const status = useMemo(() => grokStatus(), [rev]);
  const [hostKey, setHostKey] = useState<XaiKeyLocation>("missing");
  const target = useMemo(() => resolveGrokTarget(selectedNodeId), [graph, selectedNodeId]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (!isTauriRuntime()) {
        if (!cancelled) setHostKey("missing");
        return;
      }
      try {
        const platform = await getPlatform();
        const next = (await platform.xaiKeyStatus?.()) ?? "missing";
        if (!cancelled) setHostKey(next);
      } catch {
        if (!cancelled) setHostKey("missing");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [rev]);

  const [model, setModel] = useState(status.model);
  const [prompt, setPrompt] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [remember, setRemember] = useState(false);
  const [showKey, setShowKey] = useState(!status.hasKey);
  const [localError, setLocalError] = useState<string | null>(null);
  const promptRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onFocus = () => promptRef.current?.focus();
    window.addEventListener(FOCUS_GROK_EVENT, onFocus);
    return () => window.removeEventListener(FOCUS_GROK_EVENT, onFocus);
  }, []);

  const grokRunning = sessions.some(
    (s) => s.transport === "grok" && (s.status === "running" || s.status === "starting")
  );

  const hostHasKey = hostKey === "env" || hostKey === "file";
  const hasKey = status.hasKey || hostHasKey;
  const keyLabel =
    status.keySource === "env"
      ? "key: dev env"
      : status.keySource === "local"
        ? "key: this machine"
        : hostKey === "env"
          ? "key: process env"
          : hostKey === "file"
            ? "key: key file"
            : "no key";

  const run = () => {
    setLocalError(null);
    const typed = apiKey.trim();
    saveGrokLocal({
      model: model.trim(),
      ...(remember && typed ? { apiKey: typed } : {}),
    });
    if (remember && typed) setApiKey("");
    setRev((n) => n + 1);
    void attachGrok({
      prompt: prompt.trim(),
      model: model.trim(),
      nodeId: target.nodeId,
      apiKey: typed || undefined,
      label: target.label ? `Grok · ${target.label}` : "Grok",
    }).catch((e: unknown) => setLocalError(e instanceof Error ? e.message : String(e)));
  };

  return (
    <div className="shrink-0 border-b border-border bg-[#10131a] px-3 py-2 space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] font-medium text-sky-300">Grok</span>
        <span
          className={`text-[10px] px-1.5 py-0.5 rounded border ${
            hasKey
              ? "border-emerald-500/30 text-emerald-300"
              : "border-amber-500/40 text-amber-300"
          }`}
          title="Whether a key is configured. The value is never shown."
        >
          {keyLabel}
        </span>
        <input
          className="h-7 min-w-[140px] flex-1 bg-[#0c0e14] border border-border rounded px-2 text-[11px] text-gray-200 outline-none font-mono"
          value={model}
          onChange={(e) => setModel(e.target.value)}
          placeholder="model id from console.x.ai"
          spellCheck={false}
          aria-label="Grok model id"
        />
        <button
          type="button"
          className="h-7 px-2 rounded text-[10px] border border-border text-gray-300 hover:bg-white/5 disabled:opacity-40"
          disabled={grokRunning}
          title="GET /v1/models. Does nothing when no key is set."
          onClick={() => {
            setLocalError(null);
            void lookupGrokModel({ apiKey: apiKey.trim() || undefined }).then((found) => {
              if (found.model) {
                setModel(found.model);
                saveGrokLocal({ model: found.model });
                setRev((n) => n + 1);
                return;
              }
              if (found.error) setLocalError(found.error);
            });
          }}
        >
          Models
        </button>
        <button
          type="button"
          className="h-7 px-2 rounded text-[10px] bg-sky-500/15 text-sky-200 border border-sky-500/30 hover:bg-sky-500/25 disabled:opacity-40"
          disabled={grokRunning || !prompt.trim()}
          onClick={run}
          title="Multi-turn Responses API loop. Tool calls wait for approval. Missing key does not call the network."
        >
          {grokRunning ? "Running…" : "Run loop"}
        </button>
      </div>

      <div className="flex gap-1.5 items-center">
        <input
          ref={promptRef}
          className="h-7 flex-1 min-w-0 bg-[#0c0e14] border border-border rounded px-2 text-[11px] text-gray-200 outline-none"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Prompt for this agent. Tool calls wait for approval."
          aria-label="Grok prompt"
          onKeyDown={(e) => {
            if (e.key === "Enter" && prompt.trim() && !grokRunning) run();
          }}
        />
      </div>

      {(!hasKey || showKey) && (
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="password"
            className="h-7 flex-1 min-w-[160px] bg-[#0c0e14] border border-border rounded px-2 text-[11px] text-gray-200 outline-none"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder="XAI_API_KEY for this turn"
            autoComplete="off"
            aria-label="xAI API key"
          />
          <label className="flex items-center gap-1 text-[10px] text-gray-500 cursor-pointer">
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
            />
            remember on this machine
          </label>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] text-gray-500">
        <span>
          Target: <span className="text-gray-300">{target.label}</span>
          <span className="text-gray-600"> · {target.detail}</span>
        </span>
        <button
          type="button"
          className="text-sky-400/90 hover:text-sky-300"
          title="Replaces the current graph and harness with the Grok profile. Does not call the API."
          onClick={() => applyProfile("grok")}
        >
          Apply Grok profile
        </button>
        {hasKey && !showKey && (
          <button type="button" className="hover:text-gray-300" onClick={() => setShowKey(true)}>
            Different key
          </button>
        )}
        {status.keySource === "local" && (
          <button
            type="button"
            className="hover:text-red-300"
            onClick={() => {
              clearGrokLocalKey();
              setRev((n) => n + 1);
            }}
          >
            Forget saved key
          </button>
        )}
      </div>

      <p className="text-[10px] text-gray-600 leading-snug">
        Model ids change. Copy one from the Grok console, or use Models when a key is set. Nothing is
        sent until you run a loop, and a missing key does not close the app.
        {hostKey === "file" ? " Desktop key file: ~/.agent-os/xai_api_key." : ""}
        {hostKey === "env" ? " Desktop process key: XAI_API_KEY." : ""}
      </p>

      {!hasKey && !apiKey.trim() && (
        <p className="text-[10px] text-amber-300/90 leading-snug">{GROK_KEY_MISSING}</p>
      )}
      {localError && <p className="text-[10px] text-red-400 leading-snug">{localError}</p>}
    </div>
  );
}
