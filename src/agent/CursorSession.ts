import {
  ClientSideConnection,
  ndJsonStream,
  PROTOCOL_VERSION,
  type Client,
  type InitializeResponse,
  type RequestPermissionResponse,
  type Stream,
} from "@agentclientprotocol/sdk";
import { requestApproval } from "./approval";
import {
  mapSessionUpdate,
  permissionApproval,
  permissionResponse,
  promptResponseEvent,
} from "./cursorProtocol";
import type {
  AgentSessionHandle,
  AgentSessionInfo,
  CursorAttachOptions,
  SessionListener,
} from "./types";
import type { Platform, StartProcessOptions } from "../platform/types";
import type { NormalizedEvent } from "../runtime/transcript";

export type CursorConnectionFactory = (
  client: Client,
  stream: Stream
) => Pick<ClientSideConnection, "signal" | "initialize" | "authenticate" | "newSession" | "loadSession" | "unstable_resumeSession" | "prompt" | "cancel">;

export interface CursorSessionDependencies {
  platform: Platform;
  connectionFactory?: CursorConnectionFactory;
  now?: () => number;
}

interface CursorRuntime {
  abort: AbortController;
  cancelled: boolean;
  connection: CursorConnection | null;
  options: StartProcessOptions;
  permissions: Set<string>;
  pendingPermissions: Set<Promise<unknown>>;
  sessionId: string;
  unsubscribe: (() => void) | null;
}

type CursorConnection = ReturnType<CursorConnectionFactory>;

class AcpProcessStream {
  readonly output = new WritableStream<Uint8Array>({
    write: (chunk) => this.writeChunk(chunk),
  });
  readonly input: ReadableStream<Uint8Array>;
  private inputController!: ReadableStreamDefaultController<Uint8Array>;
  private buffer = "";
  private ended = false;
  private writeChain: Promise<void> = Promise.resolve();
  private readonly writeLine: (text: string) => Promise<void>;

  constructor(writeLine: (text: string) => Promise<void>) {
    this.writeLine = writeLine;
    this.input = new ReadableStream<Uint8Array>({
      start: (controller) => {
        this.inputController = controller;
      },
    });
  }

  get writable(): WritableStream<Uint8Array> {
    return this.output;
  }

  get readable(): ReadableStream<Uint8Array> {
    return this.input;
  }

  push(line: string): void {
    if (this.ended) return;
    this.buffer += line + "\n";
    const lines = this.buffer.split("\n");
    this.buffer = lines.pop() ?? "";
    for (const complete of lines) {
      this.inputController.enqueue(new TextEncoder().encode(complete + "\n"));
    }
  }

  close(): void {
    if (this.ended) return;
    if (this.buffer.trim()) {
      this.inputController.enqueue(new TextEncoder().encode(this.buffer));
      this.buffer = "";
    }
    this.ended = true;
    this.inputController.close();
  }

  fail(error: unknown): void {
    if (this.ended) return;
    this.ended = true;
    this.inputController.error(error);
  }

  flush(): Promise<void> {
    return this.writeChain;
  }

  private writeChunk(chunk: Uint8Array): Promise<void> {
    const write = async () => {
      await this.writeLine(new TextDecoder().decode(chunk).trimEnd());
    };
    const next = this.writeChain.then(write, write);
    this.writeChain = next.catch(() => undefined);
    return next;
  }
}

function defaultConnectionFactory(client: Client, stream: Stream): CursorConnection {
  return new ClientSideConnection((_agent) => client, stream);
}

function errorMessage(error: unknown): string {
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message) return message;
  }
  return String(error);
}

function throwIfCancelled(runtime: CursorRuntime): void {
  if (runtime.cancelled || runtime.abort.signal.aborted) throw new Error("Cursor session cancelled");
}

function canResume(initialized: InitializeResponse): boolean {
  return Boolean(
    initialized.agentCapabilities?.loadSession
    || initialized.agentCapabilities?.sessionCapabilities?.resume != null
  );
}

export class CursorSession implements AgentSessionHandle {
  private readonly id: string;
  private readonly label: string;
  private readonly options: CursorAttachOptions;
  private readonly platform: Platform;
  private readonly connectionFactory: CursorConnectionFactory;
  private readonly now: () => number;
  private status: AgentSessionInfo["status"] = "idle";
  private startedAt?: number;
  private lastEventAt?: number;
  private error?: string;
  private runtime: CursorRuntime | null = null;
  private runId = 0;

  constructor(options: CursorAttachOptions, id: string, dependencies: CursorSessionDependencies) {
    this.options = options;
    this.id = id;
    this.label = options.label?.trim() || `Cursor${options.resume ? ` · ${options.resume}` : ""}`;
    this.platform = dependencies.platform;
    this.connectionFactory = dependencies.connectionFactory ?? defaultConnectionFactory;
    this.now = dependencies.now ?? Date.now;
  }

  info(): AgentSessionInfo {
    return {
      id: this.id,
      label: this.label,
      status: this.status,
      transport: "cursor",
      startedAt: this.startedAt,
      lastEventAt: this.lastEventAt,
      error: this.error,
    };
  }

  start(onEvents: SessionListener): () => void {
    this.stop();
    const runId = ++this.runId;
    this.status = "starting";
    this.startedAt = this.now();
    this.error = undefined;
    const runtime: CursorRuntime = {
      abort: new AbortController(),
      cancelled: false,
      connection: null as CursorConnection | null,
      options: {
        sessionId: this.id,
        executable: this.options.executable?.trim() || "agent",
        args: ["acp"],
        cwd: this.options.cwd?.trim() || undefined,
      },
      permissions: new Set<string>(),
      pendingPermissions: new Set<Promise<unknown>>(),
      sessionId: "",
      unsubscribe: null,
    };
    this.runtime = runtime;
    void this.run(runtime, runId, onEvents);
    return () => {
      if (this.runId === runId) this.stop();
    };
  }

  stop(): void {
    const runtime = this.runtime;
    this.runId += 1;
    if (runtime) runtime.cancelled = true;
    this.runtime = null;
    runtime?.abort.abort();
    if (runtime) void this.finishStop(runtime);
    if (this.status === "running" || this.status === "starting") this.status = "stopped";
  }

  private alive(runtime: CursorRuntime, runId: number): boolean {
    return this.runtime === runtime && this.runId === runId && !runtime.cancelled;
  }

  private emit(runtime: CursorRuntime, runId: number, onEvents: SessionListener, events: NormalizedEvent[]): void {
    if (!this.alive(runtime, runId)) return;
    this.lastEventAt = this.now();
    onEvents(events);
  }

  private async run(runtime: CursorRuntime, runId: number, onEvents: SessionListener): Promise<void> {
    let stream: AcpProcessStream | null = null;
    try {
      const required = ["probeExecutable", "startProcess", "writeProcessStdin", "stopProcess"] as const;
      for (const method of required) {
        if (typeof this.platform[method] !== "function") {
          throw new Error(`Cursor ACP requires the desktop process host (${method} unavailable)`);
        }
      }
      if (!this.options.prompt.trim()) throw new Error("Cursor ACP requires a prompt");
      const probe = await this.platform.probeExecutable!(runtime.options.executable);
      if (!probe.executable) {
        throw new Error(`Cursor executable is not executable: ${probe.path}`);
      }
      runtime.options.executable = probe.path;
      throwIfCancelled(runtime);

      stream = new AcpProcessStream((text) => this.platform.writeProcessStdin!(this.id, text));
      const client: Client = {
        requestPermission: async (request) => {
          const pending: Promise<RequestPermissionResponse> = (async () => {
            const approval = permissionApproval(request, this.id, { nodeId: this.options.nodeId });
            if (!runtime.permissions.has(request.toolCall.toolCallId)) {
              runtime.permissions.add(request.toolCall.toolCallId);
              this.emit(runtime, runId, onEvents, [approval.event]);
            }
            const decision = await requestApproval(approval.request, runtime.abort.signal);
            const response = permissionResponse(decision, request.options);
            try {
              await stream!.flush();
            } catch (error) {
              if (!runtime.cancelled) throw error;
            }
            return response;
          })();
          runtime.pendingPermissions.add(pending);
          try {
            return await pending;
          } finally {
            runtime.pendingPermissions.delete(pending);
          }
        },
        sessionUpdate: async (notification) => {
          const event = mapSessionUpdate(notification, { nodeId: this.options.nodeId });
          this.emit(runtime, runId, onEvents, event ? [event] : []);
        },
      };
      runtime.connection = this.connectionFactory(client, ndJsonStream(stream.output, stream.input));
      runtime.connection.signal.addEventListener("abort", () => {
        runtime.cancelled = true;
      }, { once: true });

      const unsub = await this.platform.startProcess!(runtime.options, (event) => {
        if (event.stream === "stderr") {
          if (event.line.trim()) {
            this.emit(runtime, runId, onEvents, [{ kind: "error", label: "Cursor stderr", detail: event.line.slice(0, 200) }]);
          }
          return;
        }
        stream!.push(event.line);
      }, () => {
        stream?.close();
      });
      runtime.unsubscribe = unsub;
      runtime.abort.signal.addEventListener("abort", () => {
        runtime.unsubscribe?.();
        runtime.unsubscribe = null;
      }, { once: true });
      if (runtime.abort.signal.aborted) unsub();

      if (!this.alive(runtime, runId)) return;
      this.status = "running";
      const initialized = await runtime.connection!.initialize({
        protocolVersion: PROTOCOL_VERSION,
        clientCapabilities: {},
        clientInfo: { name: "Agent-GUI", version: "0.2.0" },
      });
      throwIfCancelled(runtime);
      this.emit(runtime, runId, onEvents, [{
        kind: "think",
        label: "Cursor ACP initialized",
        detail: `ACP v${initialized.protocolVersion}`,
        nodeId: this.options.nodeId,
        step: { input: "", output: JSON.stringify(initialized, null, 2), targetNodeId: this.options.nodeId },
      }]);

      const authMethodId = this.options.authMethodId
        ?? initialized.authMethods?.find((method) => method.id === "cursor_login")?.id
        ?? initialized.authMethods?.[0]?.id;
      if (authMethodId) {
        await runtime.connection!.authenticate({ methodId: authMethodId });
        throwIfCancelled(runtime);
        this.emit(runtime, runId, onEvents, [{
          kind: "think",
          label: "Cursor authenticated",
          detail: authMethodId,
          nodeId: this.options.nodeId,
        }]);
      }

      if (this.options.resume) {
        if (!canResume(initialized)) {
          throw new Error(`Cursor agent does not advertise session/load or session/resume; cannot resume ${this.options.resume}`);
        }
        const session = {
          sessionId: this.options.resume,
          cwd: runtime.options.cwd || await this.currentDirectory(),
          mcpServers: [],
        };
        if (initialized.agentCapabilities?.loadSession) {
          await runtime.connection!.loadSession!(session);
        } else {
          await runtime.connection!.unstable_resumeSession!(session);
        }
        runtime.sessionId = this.options.resume;
      } else {
        const created = await runtime.connection!.newSession({
          cwd: runtime.options.cwd || await this.currentDirectory(),
          mcpServers: [],
        });
        runtime.sessionId = created.sessionId;
      }
      throwIfCancelled(runtime);
      this.emit(runtime, runId, onEvents, [{
        kind: "think",
        label: this.options.resume ? "Cursor session resumed" : "Cursor session created",
        detail: runtime.sessionId,
        nodeId: this.options.nodeId,
        step: {
          input: runtime.options.cwd ?? "",
          output: runtime.sessionId,
          targetNodeId: this.options.nodeId,
        },
      }]);

      const response = await runtime.connection!.prompt({
        sessionId: runtime.sessionId,
        prompt: [{ type: "text", text: this.options.prompt.trim() }],
      });
      this.emit(runtime, runId, onEvents, [promptResponseEvent(response, { nodeId: this.options.nodeId })]);
      await this.kill(runtime);
    } catch (error) {
      if (this.alive(runtime, runId)) {
        this.status = "error";
        this.error = errorMessage(error);
        this.emit(runtime, runId, onEvents, [{ kind: "error", label: "Cursor ACP", detail: this.error, nodeId: this.options.nodeId }]);
      }
    } finally {
      runtime.unsubscribe?.();
      runtime.unsubscribe = null;
      if (runtime.cancelled) {
        await Promise.allSettled([...runtime.pendingPermissions]);
      } else if (stream) {
        try {
          await stream.flush();
        } catch {
          // The process-end path already records the transport failure.
        }
      }
      if (this.alive(runtime, runId)) {
        this.status = this.status === "error" ? "error" : "stopped";
        this.emit(runtime, runId, onEvents, []);
      }
      if (this.runtime === runtime) this.runtime = null;
    }
  }

  private async finishStop(runtime: CursorRuntime): Promise<void> {
    const pending = Promise.allSettled([...runtime.pendingPermissions]);
    const timeout = new Promise<void>((resolve) => {
      const timer = globalThis.setTimeout(resolve, 1000);
      runtime.abort.signal.addEventListener("abort", () => {
        globalThis.clearTimeout(timer);
        resolve();
      }, { once: true });
    });
    await Promise.race([pending, timeout]);
    if (runtime.sessionId) await this.cancel(runtime);
    await this.kill(runtime);
  }

  private async currentDirectory(): Promise<string> {
    const host = await this.platform.hostInfo();
    return host.cwd || "/";
  }

  private waitForAbort(runtime: CursorRuntime): Promise<void> {
    return new Promise((resolve) => {
      if (runtime.abort.signal.aborted) {
        resolve();
        return;
      }
      runtime.abort.signal.addEventListener("abort", () => resolve(), { once: true });
    });
  }

  private async cancel(runtime: CursorRuntime): Promise<void> {
    try {
      await runtime.connection?.cancel({ sessionId: runtime.sessionId });
    } catch {
      // Stop remains authoritative even if the agent has already closed its pipe.
    }
  }

  private async kill(_runtime: CursorRuntime): Promise<void> {
    try {
      await this.platform.stopProcess!(this.id);
    } catch {
      // Session stop is idempotent.
    }
  }
}
