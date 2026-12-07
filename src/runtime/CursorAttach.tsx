import { useEffect, useMemo, useState } from "react";
import { useSessionStore } from "../store/sessionStore";
import { useGraphStore } from "../store/graphStore";
import { useWorkspaceStore } from "../store/workspaceStore";
import { getPlatform } from "../platform";

const SETTINGS_KEY = "agent-gui.cursor.v1";

interface SavedCursor {
  executable: string;
  cwd: string;
  resumeSessionId: string;
}

function load(): SavedCursor {
  try {
    const value = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "{}") as Partial<SavedCursor>;
    return {
      executable: typeof value.executable === "string" ? value.executable : "agent",
      cwd: typeof value.cwd === "string" ? value.cwd : "",
      resumeSessionId: typeof value.resumeSessionId === "string" ? value.resumeSessionId : "",
    };
  } catch {
    return { executable: "agent", cwd: "", resumeSessionId: "" };
  }
}

export function focusCursorAttach() {
  window.dispatchEvent(new CustomEvent("agent-gui:focus-cursor"));
}

export function CursorAttach() {
  const attach = useSessionStore((state) => state.attachCursor);
  const nodes = useGraphStore((state) => state.graph.nodes);
  const agents = useMemo(() => nodes.filter((node) => node.kind === "agent"), [nodes]);
  const root = useWorkspaceStore((state) => state.root);
  const [saved, setSaved] = useState<SavedCursor>(load);
  const [prompt, setPrompt] = useState("Explain this repository and propose the next step.");
  const [nodeId, setNodeId] = useState("");
  const [host, setHost] = useState<"desktop" | "web" | "checking">("checking");
  const [probe, setProbe] = useState<{ found: boolean; path: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void getPlatform().then(async (platform) => {
      setHost(platform.kind === "tauri" ? "desktop" : "web");
      if (platform.probeExecutable) {
        const result = await platform.probeExecutable(saved.executable || "agent");
        setProbe(result);
        if (result.path && saved.executable === "agent") {
          setSaved((current) => ({ ...current, executable: result.path! }));
        }
      }
    }).catch(() => setHost("web"));
    const focus = () => document.getElementById("cursor-prompt")?.focus();
    window.addEventListener("agent-gui:focus-cursor", focus);
    return () => window.removeEventListener("agent-gui:focus-cursor", focus);
  }, []);

  const update = (patch: Partial<SavedCursor>) => {
    setSaved((current) => {
      const next = { ...current, ...patch };
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
      return next;
    });
  };

  const check = async () => {
    const platform = await getPlatform();
    if (!platform.probeExecutable) return;
    setProbe(await platform.probeExecutable(saved.executable || "agent"));
  };

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      await attach({
        prompt,
        cwd: saved.cwd || root || undefined,
        executable: saved.executable || "agent",
        resumeSessionId: saved.resumeSessionId || undefined,
        nodeId: nodeId || undefined,
        label: "Cursor Agent",
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="shrink-0 border-b border-border bg-[#0f1115] p-2 space-y-2" aria-label="Cursor Agent attach">
      <div className="flex flex-wrap items-center gap-2 text-[10px]">
        <span className="text-violet-300 font-medium">Cursor Agent</span>
        <span className={host === "desktop" ? "text-emerald-400" : "text-amber-400"}>
          {host === "checking" ? "checking host" : host === "desktop" ? "desktop ACP" : "desktop required"}
        </span>
        {probe && <span className={probe.found ? "text-gray-500" : "text-red-400"}>{probe.found ? probe.path : "CLI not found"}</span>}
        <button type="button" className="ml-auto h-6 px-2 rounded border border-border text-gray-400" onClick={() => void check()}>
          Check CLI
        </button>
      </div>
      {host === "web" && (
        <p className="text-[10px] text-amber-300/90">Cursor starts in the desktop host. Use the app to attach a live agent; this browser remains available for recorded sessions and demos.</p>
      )}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-1">
        <input
          className="h-7 bg-[#0c0e14] border border-border rounded px-2 text-[11px] text-gray-300 font-mono"
          value={saved.executable}
          onChange={(event) => update({ executable: event.target.value })}
          placeholder="agent or executable path"
          aria-label="Cursor executable"
        />
        <input
          className="h-7 bg-[#0c0e14] border border-border rounded px-2 text-[11px] text-gray-300 font-mono"
          value={saved.cwd}
          onChange={(event) => update({ cwd: event.target.value })}
          placeholder="working directory (defaults to workspace)"
          aria-label="Cursor working directory"
        />
      </div>
      <div className="flex flex-wrap gap-1">
        <textarea
          id="cursor-prompt"
          className="flex-1 min-w-[180px] h-16 bg-[#0c0e14] border border-border rounded p-2 text-[11px] text-gray-200 outline-none focus:border-violet-500"
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          placeholder="Prompt for Cursor Agent"
        />
        <div className="flex flex-col gap-1">
          <select
            className="h-7 bg-[#0c0e14] border border-border rounded px-1 text-[10px] text-gray-300"
            value={nodeId}
            onChange={(event) => setNodeId(event.target.value)}
            aria-label="Target agent node"
          >
            <option value="">Auto node</option>
            {agents.map((agent) => <option key={agent.id} value={agent.id}>{agent.data.label}</option>)}
          </select>
          <input
            className="h-7 w-36 bg-[#0c0e14] border border-border rounded px-2 text-[10px] text-gray-300 font-mono"
            value={saved.resumeSessionId}
            onChange={(event) => update({ resumeSessionId: event.target.value })}
            placeholder="resume session id"
            aria-label="Cursor resume session"
          />
        </div>
      </div>
      {error && <div role="alert" className="text-[10px] text-red-400">{error}</div>}
      <div className="flex items-center gap-2">
        <button
          type="button"
          className="h-7 px-3 rounded bg-violet-500/20 text-violet-200 border border-violet-500/40 disabled:opacity-40"
          disabled={busy || host !== "desktop" || !prompt.trim()}
          onClick={() => void run()}
        >
          {busy ? "Attaching…" : saved.resumeSessionId ? "Resume Cursor" : "Attach Cursor"}
        </button>
        <span className="text-[10px] text-gray-600">Tools execute in Cursor after ACP approval. Run `agent login` once in your terminal.</span>
      </div>
    </section>
  );
}
