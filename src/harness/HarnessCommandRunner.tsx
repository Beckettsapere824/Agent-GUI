import { useEffect, useRef, useState } from "react";
import { getPlatform, type RunCommandResult } from "../platform";
import { useWorkspaceStore } from "../store/workspaceStore";
import { useHarnessTaskStore } from "../store/harnessTaskStore";

interface CommandState {
  command: "init" | "audit";
  result: RunCommandResult;
}

export function HarnessCommandRunner() {
  const root = useWorkspaceStore((state) => state.root);
  const [runs, setRuns] = useState<CommandState[]>([]);
  const [busy, setBusy] = useState(false);
  const rootRef = useRef(root);
  rootRef.current = root;

  useEffect(() => {
    const run = async (event: Event) => {
      const command = (event as CustomEvent<{ command?: "init" | "audit"; cwd?: string }>).detail?.command;
      if ((command !== "init" && command !== "audit") || busy) return;
      setBusy(true);
      try {
        const platform = await getPlatform();
        const cwd = (event as CustomEvent<{ cwd?: string }>).detail?.cwd || rootRef.current || undefined;
        const result = await platform.runCommand(`./${command === "init" ? "init.sh" : "audit-harness.sh"}`, cwd);
        setRuns((previous) => [{ command, result }, ...previous].slice(0, 6));
        await useHarnessTaskStore.getState().reloadHarness();
      } finally {
        setBusy(false);
      }
    };
    const onOpen = () => {
      const target = document.getElementById("harness-command-output");
      target?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    };
    window.addEventListener("agent-gui:run-command", run);
    window.addEventListener("agent-gui:show-command-output", onOpen);
    return () => {
      window.removeEventListener("agent-gui:run-command", run);
      window.removeEventListener("agent-gui:show-command-output", onOpen);
    };
  }, [busy]);

  if (runs.length === 0) return null;
  return (
    <section id="harness-command-output" className="absolute bottom-12 left-2 z-[9996] w-[min(620px,calc(100vw-1rem))] max-h-64 overflow-y-auto rounded-lg border border-border bg-[#0c0e14]/95 shadow-2xl backdrop-blur" aria-label="Harness command output">
      {runs.map((run, index) => (
        <div key={`${run.command}-${index}`} className="p-2 text-[10px] border-b border-border/50 last:border-0">
          <div className={run.result.code === 0 ? "text-emerald-400" : "text-red-400"}>
            ./{run.command === "init" ? "init.sh" : "audit-harness.sh"} · exit {run.result.code} · {run.result.durationMs}ms {busy && index === 0 ? "· running" : ""}
          </div>
          <pre className="whitespace-pre-wrap text-gray-400 mt-1">{run.result.stdout}</pre>
          {run.result.stderr && <pre className="whitespace-pre-wrap text-red-400/80 mt-1">{run.result.stderr}</pre>}
        </div>
      ))}
    </section>
  );
}
