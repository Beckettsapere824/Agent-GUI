import { useEffect, useRef, useState } from "react";
import { getPlatform } from "../platform";
import { openAppById } from "../desktop/shortcuts";

const COMMANDS = {
  init: "./init.sh",
  audit: "./audit-harness.sh",
} as const;

type HarnessCommand = keyof typeof COMMANDS;

export interface HarnessCommandRequest {
  command: HarnessCommand;
  cwd?: string;
}

interface CommandRun {
  id: number;
  command: HarnessCommand;
  script: string;
  cwd?: string;
  running: boolean;
  code: number | null;
  durationMs: number | null;
  stdout: string;
  stderr: string;
  error: string | null;
}

function commandRequest(value: unknown): HarnessCommandRequest | null {
  if (!value || typeof value !== "object") return null;
  const detail = value as Record<string, unknown>;
  if (detail.command !== "init" && detail.command !== "audit") return null;
  return {
    command: detail.command,
    cwd: typeof detail.cwd === "string" && detail.cwd.trim() ? detail.cwd.trim() : undefined,
  };
}

export function HarnessCommandRunner() {
  const [runs, setRuns] = useState<CommandRun[]>([]);
  const sequence = useRef(0);

  useEffect(() => {
    const onRunCommand = (event: Event) => {
      const request = commandRequest((event as CustomEvent<unknown>).detail);
      if (!request) return;
      const id = ++sequence.current;
      const run: CommandRun = {
        id,
        command: request.command,
        script: COMMANDS[request.command],
        cwd: request.cwd,
        running: true,
        code: null,
        durationMs: null,
        stdout: "",
        stderr: "",
        error: null,
      };
      setRuns((current) => [run, ...current].slice(0, 8));
      openAppById("logs");
      void (async () => {
        try {
          const platform = await getPlatform();
          const result = await platform.runCommand(run.script, run.cwd);
          setRuns((current) => current.map((item) => item.id === id ? {
            ...item,
            running: false,
            code: result.code,
            durationMs: result.durationMs,
            stdout: result.stdout,
            stderr: result.stderr,
          } : item));
        } catch (error) {
          setRuns((current) => current.map((item) => item.id === id ? {
            ...item,
            running: false,
            error: error instanceof Error ? error.message : String(error),
          } : item));
        }
      })();
    };

    window.addEventListener("agent-gui:run-command", onRunCommand);
    return () => window.removeEventListener("agent-gui:run-command", onRunCommand);
  }, []);

  if (runs.length === 0) return null;

  return (
    <aside
      aria-label="Harness command output"
      className="absolute bottom-12 right-3 z-[9997] w-[min(560px,calc(100vw-1.5rem))] max-h-[55vh] overflow-auto rounded-xl border border-border bg-[#11151c]/95 text-gray-200 shadow-2xl backdrop-blur"
    >
      <header className="flex items-center justify-between border-b border-border px-3 py-2">
        <h2 className="text-xs font-semibold text-white">Harness commands</h2>
        <button
          type="button"
          className="text-[11px] text-gray-500 hover:text-gray-200"
          onClick={() => setRuns([])}
        >
          Clear
        </button>
      </header>
      <div className="space-y-2 p-2">
        {runs.map((run) => (
          <section key={run.id} aria-label={`${run.script} output`} className="overflow-hidden rounded-lg border border-white/10 bg-black/25">
            <div className="flex flex-wrap items-center gap-2 px-3 py-2 text-[11px]">
              <code className="text-sky-200">{run.script}</code>
              <span className="text-gray-500">{run.cwd || "host cwd"}</span>
              <span className={`ml-auto ${run.running ? "text-amber-300" : run.code === 0 ? "text-emerald-300" : "text-red-300"}`}>
                {run.running ? "Running…" : run.error ? "Error" : `Exit ${run.code}`}
              </span>
              {run.durationMs != null && <span className="text-gray-500">{run.durationMs} ms</span>}
            </div>
            <div className="space-y-2 border-t border-white/5 px-3 py-2 font-mono text-[10px] leading-relaxed">
              {run.error && <pre role="alert" className="whitespace-pre-wrap break-words text-red-300">{run.error}</pre>}
              {run.stdout && (
                <div>
                  <div className="mb-1 text-gray-500">stdout</div>
                  <pre className="max-h-52 overflow-auto whitespace-pre-wrap break-words text-gray-200">{run.stdout}</pre>
                </div>
              )}
              {run.stderr && (
                <div>
                  <div className="mb-1 text-gray-500">stderr</div>
                  <pre className="max-h-52 overflow-auto whitespace-pre-wrap break-words text-amber-200">{run.stderr}</pre>
                </div>
              )}
            </div>
          </section>
        ))}
      </div>
    </aside>
  );
}
