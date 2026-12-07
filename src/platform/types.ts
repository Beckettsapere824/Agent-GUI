/** Host capabilities shared by web stubs and Tauri backend. */

export type HostKind = "web" | "tauri";

export interface DirEntry {
  name: string;
  path: string;
  kind: "file" | "dir";
}

export interface HostInfo {
  kind: HostKind;
  os?: string;
  arch?: string;
  cwd?: string;
}

export interface RunCommandResult {
  code: number;
  stdout: string;
  stderr: string;
  durationMs: number;
}

export interface FileMeta {
  path: string;
  len: number;
  modifiedMs?: number | null;
}

export type FsWatchEvent = {
  path: string;
  kind: "create" | "modify" | "remove" | "unknown";
  meta?: FileMeta;
};

export type StdioLine = { sessionId: string; stream: "stdout" | "stderr" | string; line: string };
export type StdioEnd = { sessionId: string; code: number; durationMs: number };

export interface McpToolInfo {
  name: string;
  description: string | null;
  inputSchema: Record<string, unknown>;
}

export interface McpProbeResult {
  ok: boolean;
  server: {
    protocolVersion: string;
    serverInfo?: { name: string; version: string; [key: string]: unknown };
    [key: string]: unknown;
  } | null;
  tools: McpToolInfo[];
  error: string | null;
}

export interface McpServerConfig {
  command: string;
  args: string[];
}

/** Where the desktop process found a key. The value itself is not returned. */
export type XaiKeyLocation = "env" | "file" | "missing";

export interface XaiHostResult {
  status: number;
  text: string;
  contentType: string;
  retryAfter?: string;
  keySource: "request" | "env" | "file" | "missing";
  cancelled?: boolean;
  timedOut?: boolean;
}

export interface ExecutableProbe {
  path: string;
  executable: boolean;
}

export type ProcessLineEvent = StdioLine;
export type ProcessEndEvent = StdioEnd;

/** Argv-only process host. No shell parsing or command interpolation. */
export interface StartProcessOptions {
  sessionId: string;
  executable: string;
  args: string[];
  cwd?: string;
}

export interface Platform {
  kind: HostKind;
  hostInfo(): Promise<HostInfo>;
  listDir(path: string): Promise<DirEntry[]>;
  readTextFile(path: string): Promise<string>;
  writeTextFile(path: string, content: string): Promise<void>;
  fileMeta(path: string): Promise<FileMeta>;
  runCommand(cmd: string, cwd?: string): Promise<RunCommandResult>;
  streamCommand(
    sessionId: string,
    cmd: string,
    cwd: string | undefined,
    onLine: (ev: StdioLine) => void,
    onEnd: (ev: StdioEnd) => void
  ): Promise<() => void>;
  /** Kill a streamed process by session id (Tauri). Web: no-op. */
  killStream?(sessionId: string): Promise<void>;
  probeExecutable?(executable: string): Promise<ExecutableProbe>;
  startProcess?(
    options: StartProcessOptions,
    onLine: (event: ProcessLineEvent) => void,
    onEnd: (event: ProcessEndEvent) => void
  ): Promise<() => void>;
  writeProcessStdin?(sessionId: string, text: string): Promise<void>;
  stopProcess?(sessionId: string): Promise<void>;
  mcpProbe?(server: McpServerConfig): Promise<McpProbeResult>;
  mcpListTools?(server: McpServerConfig): Promise<McpToolInfo[]>;
  mcpCallTool?(server: McpServerConfig, name: string, toolArguments: Record<string, unknown>): Promise<unknown>;
  saveProjectBlob(key: string, json: string): Promise<void>;
  loadProjectBlob(key: string): Promise<string | null>;
  watchPath(path: string, onEvent: (ev: FsWatchEvent) => void, intervalMs?: number): () => void;
  /**
   * Read a harness contract file: feature_list.json, progress.md, session-handoff.md, or runs.md.
   * `repo` = dev server file, `cwd` = Tauri process directory, `seed` = copy bundled with the UI.
   */
  readHarnessFile(name: string): Promise<{ text: string; source: "repo" | "cwd" | "seed" }>;
  /** Write one harness contract file. Does not invent a second schema. */
  writeHarnessFile(name: string, content: string): Promise<"repo" | "cwd" | "memory">;
  /**
   * Write one line to a stdio session's stdin.
   * Web holds a synthetic session open after a tool_call. Tauri writes the OS pipe.
   */
  writeStreamStdin(sessionId: string, line: string): Promise<{ written: boolean; note: string }>;
  /**
   * Desktop only. Reports whether XAI_API_KEY or ~/.agent-os/xai_api_key is set.
   * Does not call the network and does not return the secret.
   */
  xaiKeyStatus?(): Promise<XaiKeyLocation>;
  /**
   * Desktop only. POST/GET https://api.x.ai/v1 from the Rust process so a
   * packaged window does not depend on the Vite `/__agent-os/xai` proxy.
   */
  xaiFetch?(args: {
    requestId: string;
    path: "models" | "responses";
    key: string;
    body?: string;
    signal?: AbortSignal;
    onChunk?: (chunk: string) => void;
  }): Promise<XaiHostResult>;
}
