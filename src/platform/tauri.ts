import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type {
  DirEntry,
  FileMeta,
  FsWatchEvent,
  HostInfo,
  Platform,
  RunCommandResult,
  StdioEnd,
  StdioLine,
} from "./types";
import { checkCommand } from "./allowlist";
import { isHarnessFileName } from "../harness/repoFiles";
import { readRepoHarnessFile, writeRepoHarnessFile } from "./harnessDisk";

export const tauriPlatform: Platform = {
  kind: "tauri",

  async hostInfo(): Promise<HostInfo> {
    return invoke<HostInfo>("host_info");
  },

  async listDir(path: string): Promise<DirEntry[]> {
    return invoke<DirEntry[]>("list_dir", { path });
  },

  async readTextFile(path: string): Promise<string> {
    return invoke<string>("read_text_file", { path });
  },

  async writeTextFile(path: string, content: string): Promise<void> {
    await invoke("write_text_file", { path, content });
  },

  async fileMeta(path: string): Promise<FileMeta> {
    return invoke<FileMeta>("file_meta", { path });
  },

  async runCommand(cmd: string, cwd?: string): Promise<RunCommandResult> {
    const gate = checkCommand(cmd);
    if (!gate.ok) {
      return { code: 126, stdout: "", stderr: `allowlist: ${gate.reason}\n`, durationMs: 0 };
    }
    return invoke<RunCommandResult>("run_command", { cmd, cwd: cwd ?? null });
  },

  async streamCommand(
    sessionId: string,
    cmd: string,
    cwd: string | undefined,
    onLine: (ev: StdioLine) => void,
    onEnd: (ev: StdioEnd) => void
  ): Promise<() => void> {
    const gate = checkCommand(cmd);
    if (!gate.ok) {
      onLine({ sessionId, stream: "stderr", line: `allowlist: ${gate.reason}` });
      onEnd({ sessionId, code: 126, durationMs: 0 });
      return () => {};
    }

    const unsubs: UnlistenFn[] = [];
    unsubs.push(
      await listen<StdioLine>("agent-os://stdio-line", (e) => {
        if (e.payload?.sessionId === sessionId) onLine(e.payload);
      })
    );
    unsubs.push(
      await listen<StdioEnd>("agent-os://stdio-end", (e) => {
        if (e.payload?.sessionId === sessionId) onEnd(e.payload);
      })
    );

    await invoke("stream_command", {
      sessionId,
      cmd,
      cwd: cwd ?? null,
    });

    return () => {
      for (const u of unsubs) void u();
      void invoke("kill_stream_command", { sessionId }).catch(() => undefined);
    };
  },

  async killStream(sessionId: string): Promise<void> {
    await invoke("kill_stream_command", { sessionId });
  },

  async writeStreamStdin(sessionId: string, line: string): Promise<{ written: boolean; note: string }> {
    try {
      await invoke("write_stream_stdin", { sessionId, line });
      return {
        written: true,
        note: `Wrote ${line.length} bytes to the process stdin.`,
      };
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      return {
        written: false,
        note: message || "stdin write failed",
      };
    }
  },

  async saveProjectBlob(key: string, json: string): Promise<void> {
    await invoke("save_project_blob", { key, json });
  },

  async loadProjectBlob(key: string): Promise<string | null> {
    return invoke<string | null>("load_project_blob", { key });
  },

  async readHarnessFile(name: string): Promise<{ text: string; source: "repo" | "cwd" | "seed" }> {
    if (!isHarnessFileName(name)) throw new Error(`not a harness file: ${name}`);
    const disk = await readRepoHarnessFile(name);
    if (disk != null) return { text: disk, source: "repo" };
    const text = await tauriPlatform.readTextFile(name);
    return { text, source: "cwd" };
  },

  async writeHarnessFile(name: string, content: string): Promise<"repo" | "cwd" | "memory"> {
    if (!isHarnessFileName(name)) throw new Error(`not a harness file: ${name}`);
    const posted = await writeRepoHarnessFile(name, content);
    if (posted) return "repo";
    await tauriPlatform.writeTextFile(name, content);
    return "cwd";
  },

  watchPath(path: string, onEvent: (ev: FsWatchEvent) => void, intervalMs = 800): () => void {
    const watchId = `w-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    let unlisten: UnlistenFn | null = null;
    let cancelled = false;
    let pollUnsub: (() => void) | null = null;

    const startPoll = () => {
      let lastKey = "";
      const tick = async () => {
        try {
          const meta = await invoke<FileMeta>("file_meta", { path });
          const key = `${meta.len}:${meta.modifiedMs ?? 0}`;
          if (key !== lastKey) {
            const kind: FsWatchEvent["kind"] =
              lastKey === "" || lastKey === "missing" ? "create" : "modify";
            lastKey = key;
            onEvent({ path, kind, meta });
          }
        } catch {
          if (lastKey !== "missing") {
            lastKey = "missing";
            onEvent({ path, kind: "remove" });
          }
        }
      };
      void tick();
      const id = window.setInterval(() => void tick(), intervalMs);
      pollUnsub = () => clearInterval(id);
    };

    void (async () => {
      try {
        unlisten = await listen<{ watchId: string; path: string; kind: string }>(
          "agent-os://fs-event",
          (e) => {
            if (cancelled || e.payload?.watchId !== watchId) return;
            const k = e.payload.kind;
            if (k.startsWith("error")) return;
            const kind: FsWatchEvent["kind"] =
              k === "create" || k === "modify" || k === "remove" ? k : "unknown";
            onEvent({ path: e.payload.path || path, kind });
          }
        );
        await invoke("watch_path_native", { path, watchId });
      } catch {
        if (unlisten) {
          void unlisten();
          unlisten = null;
        }
        startPoll();
      }
    })();

    return () => {
      cancelled = true;
      if (unlisten) void unlisten();
      pollUnsub?.();
      void invoke("unwatch_path_native", { watchId }).catch(() => undefined);
    };
  },
};
