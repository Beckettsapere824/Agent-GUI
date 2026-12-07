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
import { RuntimePanel } from "../runtime/RuntimePanel";
import { FilesPanel } from "../files/FilesPanel";
import { ShellPanel } from "../runtime/ShellPanel";
import { McpPanel } from "../mcp/McpPanel";
import { VoiceBar } from "../voice/VoiceBar";
import { HarnessCommandRunner } from "../harness/HarnessCommandRunner";
import { getRegisteredActions } from "./actionRegistry";
import { VOICE_INTENT_EVENT, type VoiceIntent } from "../voice/types";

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
    const onVoice = (event: Event) => {
      const intent = (event as CustomEvent<VoiceIntent>).detail;
      const action = getRegisteredActions().find((item) => {
        if (intent.kind === "approve") return item.id === "approval-approve";
        if (intent.kind === "reject") return item.id === "approval-reject";
        if (intent.kind === "stop") return item.id === "session-stop";
        if (intent.kind === "handoff") return item.id === "harness-handoff";
        return false;
      });
      if (action) {
        void action.run();
        return;
      }
      if (intent.kind === "open_window") {
        const target = intent.target.toLowerCase();
        const app = target.includes("graph") ? "main-graph"
          : target.includes("harness") ? "harness"
            : target.includes("runtime") ? "runtime"
              : target.includes("file") ? "files"
                : target.includes("shell") ? "logs"
                  : target.includes("mcp") ? "mcp" : null;
        if (app) useOSStore.getState().openWindow({
          id: app,
          title: app === "main-graph" ? "Agent Graph" : app,
          type: app === "main-graph" ? "graph" : app as "harness" | "runtime" | "files" | "logs" | "mcp",
          x: 80, y: 60, width: 900, height: 600,
        });
      }
    };
    window.addEventListener(VOICE_INTENT_EVENT, onVoice);
    return () => window.removeEventListener(VOICE_INTENT_EVENT, onVoice);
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

      <div className="absolute bottom-11 right-2 z-[9997] w-[min(360px,calc(100vw-1rem))]">
        <VoiceBar />
      </div>
      <Taskbar />
      <HarnessCommandRunner />
      <ApprovalDialog />
      <HelpOverlay open={helpOpen} onClose={() => setHelpOpen(false)} />
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
