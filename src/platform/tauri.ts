import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type {
  DirEntry,
  ExecutableProbe,
  FileMeta,
  FsWatchEvent,
  HostInfo,
  McpProbeResult,
  McpServerConfig,
  McpToolInfo,
  Platform,
  RunCommandResult,
  StartProcessOptions,
  StdioEnd,
  StdioLine,
  XaiHostResult,
  XaiKeyLocation,
} from "./types";
import { checkCommand } from "./allowlist";
import { classifyNativeWatchKind, nativeWatchEventKind } from "./watchMode";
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

  async probeExecutable(executable: string): Promise<ExecutableProbe> {
    return invoke<ExecutableProbe>("probe_executable", { executable });
  },

  async startProcess(
    options: StartProcessOptions,
    onLine: (event: StdioLine) => void,
    onEnd: (event: StdioEnd) => void
  ): Promise<() => void> {
    const unsubs: UnlistenFn[] = [];
    unsubs.push(
      await listen<StdioLine>("agent-os://process-line", (event) => {
        if (event.payload?.sessionId === options.sessionId) onLine(event.payload);
      })
    );
    unsubs.push(
      await listen<StdioEnd>("agent-os://process-end", (event) => {
        if (event.payload?.sessionId === options.sessionId) onEnd(event.payload);
      })
    );
    await invoke("start_process", {
      sessionId: options.sessionId,
      executable: options.executable,
      args: options.args,
      cwd: options.cwd ?? null,
    });
    return () => {
      for (const unsubscribe of unsubs) void unsubscribe();
      void invoke("stop_process", { sessionId: options.sessionId }).catch(() => undefined);
    };
  },

  async writeProcessStdin(sessionId: string, text: string): Promise<void> {
    await invoke("write_process_stdin", { sessionId, text });
  },

  async stopProcess(sessionId: string): Promise<void> {
    await invoke("stop_process", { sessionId });
  },

  async mcpProbe(server: McpServerConfig): Promise<McpProbeResult> {
    return invoke<McpProbeResult>("mcp_probe", { command: server.command, args: server.args });
  },

  async mcpListTools(server: McpServerConfig): Promise<McpToolInfo[]> {
    return invoke<McpToolInfo[]>("mcp_list_tools", { command: server.command, args: server.args });
  },

  async mcpCallTool(server: McpServerConfig, name: string, arguments_: Record<string, unknown>): Promise<unknown> {
    return invoke<unknown>("mcp_call_tool", {
      command: server.command,
      args: server.args,
      name,
      arguments: arguments_,
    });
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

  async xaiKeyStatus(): Promise<XaiKeyLocation> {
    const status = await invoke<string>("xai_key_status");
    if (status === "env" || status === "file") return status;
    return "missing";
  },

  async xaiFetch(args): Promise<XaiHostResult> {
    let unlisten: UnlistenFn | null = null;
    const onAbort = () => {
      void invoke("xai_cancel", { requestId: args.requestId }).catch(() => undefined);
    };
    if (args.signal?.aborted) {
      throw abortError();
    }
    args.signal?.addEventListener("abort", onAbort);
    try {
      unlisten = await listen<{ requestId: string; chunk: string }>("agent-os://xai-chunk", (e) => {
        if (e.payload?.requestId === args.requestId && e.payload.chunk) args.onChunk?.(e.payload.chunk);
      });
      const result = await invoke<XaiHostResult>("xai_fetch", {
        requestId: args.requestId,
        path: args.path,
        key: args.key,
        body: args.body ?? null,
      });
      if (result.cancelled || args.signal?.aborted) throw abortError();
      return result;
    } catch (e) {
      if (args.signal?.aborted) throw abortError();
      const message = e instanceof Error ? e.message : String(e);
      if (/cancelled/i.test(message)) throw abortError();
      if (/timeout/i.test(message)) {
        return { status: 0, text: "", contentType: "", keySource: "missing", timedOut: true };
      }
      return {
        status: 0,
        text: message.replace(/key_missing/g, "No XAI_API_KEY on the desktop process."),
        contentType: "text/plain",
        keySource: "missing",
      };
    } finally {
      args.signal?.removeEventListener("abort", onAbort);
      if (unlisten) unlisten();
    }
  },

  watchPath(path: string, onEvent: (ev: FsWatchEvent) => void, intervalMs = 800): () => void {
    const watchId = `w-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    let unlisten: UnlistenFn | null = null;
    let cancelled = false;
    let pollUnsub: (() => void) | null = null;
    let fellBack = false;

    const startPoll = () => {
      if (pollUnsub || cancelled) return;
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

    const fallbackToPoll = () => {
      if (cancelled || fellBack) return;
      fellBack = true;
      if (unlisten) {
        unlisten();
        unlisten = null;
      }
      void invoke("unwatch_path_native", { watchId }).catch(() => undefined);
      startPoll();
    };

    void (async () => {
      try {
        unlisten = await listen<{ watchId: string; path: string; kind: string }>(
          "agent-os://fs-event",
          (e) => {
            if (cancelled || fellBack || e.payload?.watchId !== watchId) return;
            const raw = e.payload.kind ?? "";
            if (classifyNativeWatchKind(raw) === "fallback") {
              fallbackToPoll();
              return;
            }
            const kind = nativeWatchEventKind(raw);
            if (!kind) return;
            onEvent({ path: e.payload.path || path, kind });
          }
        );
        await invoke("watch_path_native", { path, watchId });
      } catch {
        fallbackToPoll();
      }
    })();

    return () => {
      cancelled = true;
      if (unlisten) unlisten();
      pollUnsub?.();
      void invoke("unwatch_path_native", { watchId }).catch(() => undefined);
    };
  },
};

function abortError(): Error {
  const error = new Error("aborted");
  error.name = "AbortError";
  return error;
}
