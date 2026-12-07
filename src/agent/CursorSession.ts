import { ClientSideConnection, ndJsonStream } from "@agentclientprotocol/sdk";
import type {
  Client,
  ContentBlock,
  InitializeResponse,
  PromptResponse,
  RequestPermissionRequest,
  SessionNotification,
} from "@agentclientprotocol/sdk";
import { cancelSessionApprovals, requestApproval } from "./approval";
import { permissionOption, normalizeToolCall, safeJson, textContent, toolText, type CursorToolSnapshot } from "./cursorProtocol";
import type { AgentSessionHandle, AgentSessionInfo, CursorAttachOptions, SessionListener } from "./types";
import type { NormalizedEvent } from "../runtime/transcript";
import { getPlatform } from "../platform";

let sequence = 0;
function nextId(): string {
  sequence += 1;
  return `cursor-${Date.now().toString(36)}-${sequence}`;
}

function abortError(): Error {
  const error = new Error("Cursor session stopped");
  error.name = "AbortError";
  return error;
}

function asError(error: unknown): string {
  if (error && typeof error === "object" && "message" in error) {
    const code = "code" in error ? ` (${String(error.code)})` : "";
    return `${String(error.message)}${code}`;
  }
  return String(error);
}

function contentBlock(text: string): ContentBlock {
  return { type: "text", text };
}

export class CursorSession implements AgentSessionHandle {
  private readonly id: string;
  private readonly opts: CursorAttachOptions;
  private status: AgentSessionInfo["status"] = "idle";
  private startedAt?: number;
  private lastEventAt?: number;
  private error?: string;
  private run = 0;
  private controller: AbortController | null = null;
  private tools = new Map<string, CursorToolSnapshot>();
  private emitted = new Set<string>();

  constructor(opts: CursorAttachOptions, id = nextId()) {
    this.opts = opts;
    this.id = id;
  }

  info(): AgentSessionInfo {
    return {
      id: this.id,
      label: this.opts.label?.trim() || "Cursor Agent",
      status: this.status,
      transport: "cursor",
      startedAt: this.startedAt,
      lastEventAt: this.lastEventAt,
      error: this.error,
    };
  }

  start(onEvents: SessionListener): () => void {
    this.stop();
    const run = ++this.run;
    const controller = new AbortController();
    this.controller = controller;
    this.tools.clear();
    this.emitted.clear();
    this.status = "starting";
    this.startedAt = Date.now();
    this.error = undefined;
    void this.execute(run, controller, onEvents);
    return () => {
      if (this.run === run) this.stop();
    };
  }

  stop(): void {
    this.run += 1;
    this.controller?.abort();
    this.controller = null;
    cancelSessionApprovals(this.id);
    if (this.status === "running" || this.status === "starting") this.status = "stopped";
    void getPlatform().then((platform) => platform.stopProcess?.(this.id)).catch(() => undefined);
  }

  private async execute(run: number, controller: AbortController, emit: SessionListener): Promise<void> {
    const alive = () => this.run === run && !controller.signal.aborted;
    const fail = (message: string) => {
      if (!alive()) return;
      this.status = "error";
      this.error = message;
      this.send(emit, [{ kind: "error", label: "Cursor", detail: message, nodeId: this.opts.nodeId }]);
    };
    try {
      const prompt = this.opts.prompt.trim();
      if (!prompt) throw new Error("Enter a prompt before attaching Cursor Agent.");
      const platform = await getPlatform();
      if (!platform.startProcess || !platform.writeProcessStdin || !platform.stopProcess) {
        throw new Error("Cursor Agent attach requires the AgentPanel desktop host. The browser can inspect a recorded session, but it cannot start Cursor.");
      }
      if (!alive()) return;
      let cwd = this.opts.cwd?.trim() || ".";
      if (platform.hostInfo) {
        const host = await platform.hostInfo();
        if (host.cwd) cwd = cwd === "." ? host.cwd : cwd;
      }
      let executable = this.opts.executable?.trim() || "agent";
      if (platform.probeExecutable) {
        const probe = await platform.probeExecutable(executable);
        if (!probe.found) {
          throw new Error("Cursor CLI was not found. Install Cursor CLI and run `agent login`, or set an executable path in Cursor settings.");
        }
        if (probe.path) executable = probe.path;
      }
      if (!alive()) return;

      let stdout = "";
      let stderr = "";
      const endState: { value: { code: number; durationMs: number } | null } = { value: null };
      const waiters = new Set<() => void>();
      const notify = () => {
        for (const wake of [...waiters]) wake();
      };
      const waitForChange = () => new Promise<void>((resolve) => {
        waiters.add(resolve);
        if (controller.signal.aborted) {
          waiters.delete(resolve);
          resolve();
        }
      });
      const session = this;
      const unlisten = await platform.startProcess({
        sessionId: session.id,
        executable,
        args: ["acp"],
        cwd,
        onLine: (event) => {
          if (event.stream === "stderr") {
            stderr = (stderr + event.line + "\n").slice(-16000);
          } else {
            stdout += event.line + "\n";
          }
          notify();
        },
        onEnd: (event) => {
          endState.value = event;
          notify();
        },
      });
      const closeStream = () => unlisten();
      controller.signal.addEventListener("abort", closeStream, { once: true });
      const readStdout = async (): Promise<Uint8Array> => {
        while (!controller.signal.aborted) {
          const split = stdout.indexOf("\n");
          if (split >= 0) {
            const line = stdout.slice(0, split).replace(/\r$/, "");
            stdout = stdout.slice(split + 1);
            return new TextEncoder().encode(line + "\n");
          }
          if (endState.value) return new Uint8Array();
          await waitForChange();
        }
        return new Uint8Array();
      };
      const writeStdin = async (line: string) => {
        if (controller.signal.aborted && !JSON.parse(line).result?.outcome) throw abortError();
        try {
          await platform.writeProcessStdin!(this.id, line);
        } catch (error) {
          controller.abort();
          throw error;
        }
      };
      const stream = ndJsonStream(
        new WritableStream<Uint8Array>({
          async write(chunk) {
            const text = new TextDecoder().decode(chunk);
            for (const line of text.split(/\r?\n/)) if (line) await writeStdin(line);
          },
        }),
        new ReadableStream<Uint8Array>({
          async pull(streamController) {
            try {
              const bytes = await readStdout();
              if (bytes.length) streamController.enqueue(bytes);
              else streamController.close();
            } catch (error) {
              streamController.error(error);
            }
          },
        })
      );

      const client: Client = {
        async sessionUpdate(event: SessionNotification) {
          if (!alive()) return;
          session.acceptUpdate(event, emit);
        },
        async requestPermission(request: RequestPermissionRequest) {
          if (!alive()) return permissionOption(request.options, "cancel");
          const tool = session.tools.get(request.toolCall.toolCallId);
          const input = request.toolCall.rawInput ?? tool?.rawInput;
          const title = request.toolCall.title ?? tool?.title ?? request.toolCall.toolCallId;
          const output = tool ? toolText(tool) : "";
          session.send(emit, [{
            kind: "tool",
            label: title,
            detail: "awaiting approval",
            nodeId: session.opts.nodeId,
            step: {
              input: safeJson(input),
              output: `Cursor is waiting for approval.\n${output}`,
              targetNodeId: session.opts.nodeId,
            },
          }]);
          const decision = await new Promise<"approve" | "reject" | "cancel">((resolve) => {
            void requestApproval({
              sessionId: session.id,
              source: "cursor-acp",
              summary: `${title}\n${output}`.slice(0, 1800),
              allowNote: "Approve returns the selected ACP option to Cursor. Reject selects the reject option. Stop cancels the request and the prompt.",
            }, controller.signal).then((value) => resolve(value === "approve" ? "approve" : value === "reject" ? "reject" : "cancel"));
          });
          const response = permissionOption(request.options, decision);
          session.send(emit, [{
            kind: decision === "approve" ? "tool" : "error",
            label: decision,
            detail: `ACP option ${"optionId" in response.outcome ? response.outcome.optionId : "cancelled"}`,
            nodeId: session.opts.nodeId,
            step: {
              input: safeJson(input),
              output: JSON.stringify(response),
              targetNodeId: session.opts.nodeId,
            },
          }]);
          return response;
        },
      };
      const connection = new ClientSideConnection((_agent) => client, stream);
      const initialized: InitializeResponse = await connection.initialize({
        protocolVersion: 1,
        clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
        clientInfo: { name: "agentpanel", title: "AgentPanel", version: "0.2.0-pre.1" },
      });
      if (!alive()) return;
      this.send(emit, [{
        kind: "think",
        label: `Cursor connected · ACP ${initialized.protocolVersion}`,
        detail: `${initialized.agentInfo?.name ?? "Cursor"} ${initialized.agentInfo?.version ?? ""}`.trim(),
        nodeId: this.opts.nodeId,
      }]);
      if (!initialized.authMethods?.length) {
        throw new Error("Cursor did not advertise a login method. Run `agent login` in a terminal, then attach again.");
      }
      await connection.authenticate({ methodId: initialized.authMethods[0].id });
      if (!alive()) return;

      let sessionId: string;
      if (this.opts.resumeSessionId?.trim() && initialized.agentCapabilities?.loadSession) {
        await connection.loadSession({
          sessionId: this.opts.resumeSessionId.trim(),
          cwd,
          mcpServers: [],
        });
        sessionId = this.opts.resumeSessionId.trim();
      } else {
        const session = await connection.newSession({ cwd, mcpServers: [] });
        sessionId = session.sessionId;
      }
      if (!alive()) return;
      this.status = "running";
      this.send(emit, [{
        kind: "think",
        label: this.opts.resumeSessionId ? "Cursor session resumed" : "Cursor session ready",
        detail: sessionId,
        nodeId: this.opts.nodeId,
        step: { input: prompt, output: `session ${sessionId}`, targetNodeId: this.opts.nodeId },
      }]);
      const result: PromptResponse = await connection.prompt({
        sessionId: sessionId,
        prompt: [contentBlock(prompt)],
      });
      if (!alive()) return;
      this.status = "stopped";
      this.send(emit, [{
        kind: result.stopReason === "refusal" ? "error" : "think",
        label: `Cursor finished · ${result.stopReason}`,
        detail: sessionId,
        nodeId: this.opts.nodeId,
        step: { input: prompt, output: `stop reason: ${result.stopReason}`, targetNodeId: this.opts.nodeId },
      }]);
      if (controller.signal.aborted) return;
      await platform.stopProcess!(this.id);
    } catch (error) {
      if (controller.signal.aborted) {
        if (alive()) this.status = "stopped";
      } else if (error instanceof Error && error.name === "AbortError") {
        if (alive()) this.status = "stopped";
      } else {
        fail(asError(error));
      }
    } finally {
      if (this.run === run) {
        this.controller = null;
        this.send(emit, []);
      }
    }
  }

  private acceptUpdate(event: SessionNotification, emit: SessionListener): void {
    const update = event.update;
    if (update.sessionUpdate === "tool_call") {
      const tool = normalizeToolCall(update);
      this.tools.set(update.toolCallId, tool);
      const input = safeJson(update.rawInput);
      this.send(emit, [{
        kind: update.kind === "read" ? "read" : update.kind === "edit" ? "write" : "tool",
        label: update.title,
        detail: `${update.status ?? "pending"} · ${update.toolCallId}`,
        nodeId: this.opts.nodeId,
        step: { input, output: toolText(tool), targetNodeId: this.opts.nodeId },
      }]);
      return;
    }
    if (update.sessionUpdate === "tool_call_update") {
      const previous = this.tools.get(update.toolCallId) ?? { toolCallId: update.toolCallId };
      const next: CursorToolSnapshot = {
        ...previous,
        ...update,
        title: update.title ?? previous.title,
        content: update.content ?? previous.content,
        kind: update.kind ?? previous.kind,
        locations: update.locations ?? previous.locations,
        status: update.status ?? previous.status,
      };
      this.tools.set(update.toolCallId, next);
      const key = `${update.toolCallId}:${update.status ?? ""}:${toolText(next).length}`;
      if (this.emitted.has(key)) return;
      this.emitted.add(key);
      this.send(emit, [{
        kind: update.status === "failed" ? "error" : next.kind === "edit" ? "write" : next.kind === "read" ? "read" : "tool",
        label: update.title ?? next.title ?? update.toolCallId,
        detail: `${update.status ?? previous.status ?? "running"} · ${update.toolCallId}`,
        nodeId: this.opts.nodeId,
        step: { input: safeJson(next.rawInput), output: toolText(next), targetNodeId: this.opts.nodeId },
      }]);
      return;
    }
    if (update.sessionUpdate === "agent_message_chunk" || update.sessionUpdate === "agent_thought_chunk") {
      const text = textContent(update.content);
      if (!text) return;
      this.send(emit, [{
        kind: "think",
        label: update.sessionUpdate === "agent_thought_chunk" ? "Cursor thinking" : "Cursor",
        detail: text.slice(0, 600),
        nodeId: this.opts.nodeId,
        step: { input: "", output: text, targetNodeId: this.opts.nodeId },
      }]);
      return;
    }
    if (update.sessionUpdate === "plan") {
      this.send(emit, [{
        kind: "think",
        label: "Cursor plan",
        detail: update.entries.map((entry) => `${entry.status}: ${entry.content}`).join("\n"),
        nodeId: this.opts.nodeId,
        step: { input: "", output: toolText({ toolCallId: "plan", content: [] }) || safeJson(update.entries), targetNodeId: this.opts.nodeId },
      }]);
    }
  }

  private send(emit: SessionListener, events: NormalizedEvent[]): void {
    this.lastEventAt = Date.now();
    emit(events);
  }
}
