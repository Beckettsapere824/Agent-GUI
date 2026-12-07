import { useEffect, useRef, useState } from "react";
import { isTauriRuntime } from "../platform";
import { useSessionStore } from "../store/sessionStore";

export const FOCUS_CURSOR_EVENT = "agent-os:focus-cursor";

export function focusCursorAttach(): void {
  window.dispatchEvent(new Event(FOCUS_CURSOR_EVENT));
}

export function CursorAttach() {
  const attachCursor = useSessionStore((session) => session.attachCursor);
  const sessions = useSessionStore((session) => session.sessions);
  const [executable, setExecutable] = useState("agent");
  const [cwd, setCwd] = useState("");
  const [prompt, setPrompt] = useState("");
  const [resume, setResume] = useState("");
  const [node, setNode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const promptRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const onFocus = () => promptRef.current?.focus();
    window.addEventListener(FOCUS_CURSOR_EVENT, onFocus);
    return () => window.removeEventListener(FOCUS_CURSOR_EVENT, onFocus);
  }, []);

  const running = sessions.some(
    (session) => session.transport === "cursor"
      && (session.status === "running" || session.status === "starting")
  );

  const run = () => {
    setError(null);
    if (!prompt.trim()) {
      setError("Enter a prompt for Cursor.");
      promptRef.current?.focus();
      return;
    }
    void attachCursor({
      executable: executable.trim() || "agent",
      cwd: cwd.trim() || undefined,
      prompt: prompt.trim(),
      resume: resume.trim() || undefined,
      nodeId: node.trim() || undefined,
    }).catch((cause: unknown) => {
      setError(cause instanceof Error ? cause.message : String(cause));
    });
  };

  return (
    <div className="shrink-0 border-b border-border bg-[#10131a] px-3 py-2 space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] font-medium text-violet-300">Cursor ACP</span>
        <span className="text-[10px] text-gray-500">desktop only</span>
        <input
          className="h-7 min-w-[120px] flex-1 bg-[#0c0e14] border border-border rounded px-2 text-[11px] text-gray-200 outline-none font-mono"
          value={executable}
          onChange={(event) => setExecutable(event.target.value)}
          placeholder="agent executable"
          aria-label="Cursor executable"
          spellCheck={false}
        />
        <input
          className="h-7 min-w-[140px] flex-1 bg-[#0c0e14] border border-border rounded px-2 text-[11px] text-gray-200 outline-none font-mono"
          value={cwd}
          onChange={(event) => setCwd(event.target.value)}
          placeholder="working directory (optional)"
          aria-label="Cursor working directory"
          spellCheck={false}
        />
      </div>

      <textarea
        ref={promptRef}
        className="w-full h-16 resize-y bg-[#0c0e14] border border-border rounded p-2 text-[11px] text-gray-200 outline-none"
        value={prompt}
        onChange={(event) => setPrompt(event.target.value)}
        placeholder="Prompt for Cursor. Tool permissions use the shared approval gate."
        aria-label="Cursor prompt"
      />

      <div className="flex flex-wrap items-center gap-1.5">
        <input
          className="h-7 min-w-[140px] flex-1 bg-[#0c0e14] border border-border rounded px-2 text-[11px] text-gray-200 outline-none font-mono"
          value={resume}
          onChange={(event) => setResume(event.target.value)}
          placeholder="resume session id (optional)"
          aria-label="Cursor resume session id"
          spellCheck={false}
        />
        <input
          className="h-7 w-28 bg-[#0c0e14] border border-border rounded px-2 text-[11px] text-gray-200 outline-none font-mono"
          value={node}
          onChange={(event) => setNode(event.target.value)}
          placeholder="graph node"
          aria-label="Cursor graph node"
          spellCheck={false}
        />
        <button
          type="button"
          className="h-7 px-3 rounded text-[10px] bg-violet-500/15 text-violet-200 border border-violet-500/30 hover:bg-violet-500/25 disabled:opacity-40"
          disabled={running || !isTauriRuntime()}
          onClick={run}
          title={isTauriRuntime()
            ? "Probe the executable, spawn `agent acp`, initialize ACP, then send one prompt."
            : "Cursor ACP needs the desktop process host."}
        >
          {running ? "Running…" : "Run Cursor"}
        </button>
      </div>

      <p className="text-[10px] text-gray-600 leading-snug">
        Cursor runs locally through <code>agent acp</code>. PATH and ~/.local/bin are resolved by the
        desktop host; commands are launched with argv and no shell.
      </p>
      {!isTauriRuntime() && (
        <p className="text-[10px] text-amber-300/90">
          Cursor ACP is available in the desktop app. The web host cannot spawn the local process.
        </p>
      )}
      {error && <p className="text-[10px] text-red-400 leading-snug">{error}</p>}
    </div>
  );
}
