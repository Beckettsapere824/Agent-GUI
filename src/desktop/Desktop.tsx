import { useEffect, useState } from "react";
import { ApprovalDialog } from "../agent/ApprovalDialog";
import { useOSStore } from "../store/osStore";
import { useProjectStore } from "../store/projectStore";
import { useHarnessTaskStore } from "../store/harnessTaskStore";
import { useActivityStore } from "../store/activityStore";
import { restoreHarnessTrace } from "../harness/tracePersist";
import { Window } from "./Window";
import { Taskbar } from "./Taskbar";
import { StatusBar } from "./StatusBar";
import { HelpOverlay } from "./HelpOverlay";
import { CommandPalette } from "./CommandPalette";
import { useGlobalShortcuts } from "./useGlobalShortcuts";
import { GraphWorkspace } from "../graph/GraphWorkspace";
import { HarnessPanel } from "../harness/HarnessPanel";
import { HarnessCommandRunner } from "../harness/HarnessCommandRunner";
import { RuntimePanel } from "../runtime/RuntimePanel";
import { FilesPanel } from "../files/FilesPanel";
import { ShellPanel } from "../runtime/ShellPanel";
import { McpPanel } from "../mcp/McpPanel";
import { VoiceBar } from "../voice/VoiceBar";
import { VOICE_INTENT_EVENT, type VoiceIntent } from "../voice/types";
import { APP_DEFS, openAppById } from "./shortcuts";
import { useSessionStore } from "../store/sessionStore";

const VOICE_WINDOW_ALIASES: Record<string, string> = {
  graph: "main-graph",
  "agent graph": "main-graph",
  shell: "logs",
  "mcp server": "mcp",
  "mcp servers": "mcp",
  "model context protocol": "mcp",
};

function openVoiceWindow(target: string): boolean {
  const normalized = target.trim().toLowerCase().replace(/[_-]+/g, " ");
  const id = VOICE_WINDOW_ALIASES[normalized] ?? APP_DEFS.find((app) =>
    app.id === normalized || app.type === normalized || app.title.toLowerCase() === normalized
  )?.id;
  if (!id) return false;
  openAppById(id);
  return true;
}

function runVoiceIntent(
  intent: VoiceIntent,
  runAction: (id: string, detail?: unknown) => boolean
): void {
  switch (intent.kind) {
    case "open_window":
      openVoiceWindow(intent.target);
      break;
    case "run_scripted":
      openAppById("runtime");
      useSessionStore.getState().startScriptedLoop();
      window.dispatchEvent(new CustomEvent("agent-gui:voice-scripted", { detail: intent }));
      break;
    case "handoff":
      runAction("harness-handoff", intent);
      break;
    case "approve":
      runAction("approval-approve");
      break;
    case "reject":
      runAction("approval-reject");
      break;
    case "stop":
      runAction("session-stop");
      break;
    case "update_progress":
      void useHarnessTaskStore.getState().saveProgress({ nextExact: intent.note });
      break;
    case "dictate":
      break;
  }
}

export function Desktop() {
  const windows = useOSStore((s) => s.windows);
  const [helpOpen, setHelpOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  useGlobalShortcuts({
    helpOpen,
    setHelpOpen,
    paletteOpen,
    setPaletteOpen,
  });

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void import("./actionRegistry").then(({ ensureHarnessActions }) => ensureHarnessActions());
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  // Restore last project (graph + harness + profile/layout) once on mount
  useEffect(() => {
    useProjectStore.getState().loadLocal();
    void useHarnessTaskStore.getState().load();
    void restoreHarnessTrace();
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => useActivityStore.getState().tick(), 400);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const onVoiceIntent = (event: Event) => {
      const intent = (event as CustomEvent<VoiceIntent>).detail;
      if (!intent || typeof intent.kind !== "string") return;
      void import("./actionRegistry").then(({ ensureHarnessActions, runRegisteredAction }) => {
        ensureHarnessActions();
        runVoiceIntent(intent, runRegisteredAction);
      }).catch(() => undefined);
    };
    window.addEventListener(VOICE_INTENT_EVENT, onVoiceIntent);
    return () => window.removeEventListener(VOICE_INTENT_EVENT, onVoiceIntent);
  }, []);

  return (
    <div className="relative w-full h-full bg-desktop overflow-hidden">
      <div
        className="absolute inset-0 opacity-[0.035] pointer-events-none"
        style={{
          backgroundImage:
            "linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg, #fff 1px, transparent 1px)",
          backgroundSize: "48px 48px",
        }}
      />

      <StatusBar />

      {windows
        .filter((w) => !w.minimized)
        .sort((a, b) => a.zIndex - b.zIndex)
        .map((w) => (
          <Window key={w.id} win={w}>
            {w.type === "graph" && <GraphWorkspace />}
            {w.type === "harness" && <HarnessPanel />}
            {w.type === "runtime" && <RuntimePanel />}
            {w.type === "files" && <FilesPanel />}
            {w.type === "logs" && <ShellPanel />}
            {w.type === "mcp" && <McpPanel />}
          </Window>
        ))}

      <HarnessCommandRunner />
      <div className="absolute bottom-12 right-3 z-[9997] w-[min(320px,calc(100vw-1.5rem))]">
        <VoiceBar />
      </div>
      <Taskbar />
      <ApprovalDialog />
      <HelpOverlay open={helpOpen} onClose={() => setHelpOpen(false)} />
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
