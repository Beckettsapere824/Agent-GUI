import { afterEach, describe, expect, it } from "vitest";
import type {
  Client,
  InitializeResponse,
  NewSessionResponse,
  PromptResponse,
  RequestPermissionResponse,
  SessionNotification,
  Stream,
} from "@agentclientprotocol/sdk";
import { CursorSession, type CursorSessionDependencies } from "../src/agent/CursorSession";
import { resetApprovalQueueForTests, useApprovalStore } from "../src/agent/approval";
import type {
  ExecutableProbe,
  Platform,
  ProcessEndEvent,
  ProcessLineEvent,
  StartProcessOptions,
} from "../src/platform/types";
import type { NormalizedEvent } from "../src/runtime/transcript";

class MockPlatform implements Platform {
  kind = "tauri" as const;
  executable = "agent";
  probeResult: ExecutableProbe = { path: "/resolved/agent", executable: true };
  starts: StartProcessOptions[] = [];
  writes: string[] = [];
  stops: string[] = [];
  callbacks: {
    line: (event: ProcessLineEvent) => void;
    end: (event: ProcessEndEvent) => void;
  } | null = null;

  async hostInfo() {
    return { kind: "tauri" as const, os: "linux", arch: "x64", cwd: "/workspace" };
  }
  async probeExecutable(executable: string) {
    this.executable = executable;
    return this.probeResult;
  }
  async startProcess(
    options: StartProcessOptions,
    onLine: (event: ProcessLineEvent) => void,
    onEnd: (event: ProcessEndEvent) => void
  ) {
    this.starts.push(options);
    this.callbacks = { line: onLine, end: onEnd };
    return () => this.stopProcess(options.sessionId);
  }
  async writeProcessStdin(_sessionId: string, text: string) {
    this.writes.push(text);
  }
  async stopProcess(sessionId: string) {
    this.stops.push(sessionId);
  }
  async listDir(): Promise<never[]> { return []; }
  async readTextFile(): Promise<string> { return ""; }
  async writeTextFile(): Promise<void> {}
  async fileMeta(): Promise<{ path: string; len: number }> { return { path: "", len: 0 }; }
  async runCommand() { return { code: 0, stdout: "", stderr: "", durationMs: 0 }; }
  async streamCommand(): Promise<() => void> { return () => {}; }
  async saveProjectBlob(): Promise<void> {}
  async loadProjectBlob(): Promise<string | null> { return null; }
  async writeStreamStdin() { return { written: true, note: "" }; }
  async readHarnessFile(): Promise<{ text: string; source: "repo" }> { return { text: "", source: "repo" }; }
  async writeHarnessFile(): Promise<"repo"> { return "repo"; }
  watchPath(): () => void { return () => {}; }
}

type Method = "initialize" | "authenticate" | "newSession" | "loadSession" | "unstable_resumeSession" | "prompt" | "cancel";

class MockAcp {
  static last: MockAcp;
  calls: Array<{ method: Method; params: unknown }> = [];
  client!: Client;
  initialized: InitializeResponse = {
    protocolVersion: 1,
    agentCapabilities: {},
    authMethods: [{ id: "cursor_login", name: "Cursor Login", description: "Use local Cursor login" }],
  };
  promptResponse: PromptResponse = { stopReason: "end_turn" };
  signal = new AbortController().signal;
  onPrompt?: () => void;
  promptPromise: Promise<PromptResponse> | null = null;

  constructor(_client: Client, _stream: Stream) {
    this.client = _client;
    MockAcp.last = this;
  }

  async initialize(params: unknown) {
    this.calls.push({ method: "initialize", params });
    return this.initialized;
  }
  async authenticate(params: unknown) {
    this.calls.push({ method: "authenticate", params });
    return {};
  }
  async newSession(params: unknown) {
    this.calls.push({ method: "newSession", params });
    return { sessionId: "new-session" } satisfies NewSessionResponse;
  }
  async loadSession(params: unknown) {
    this.calls.push({ method: "loadSession", params });
    return {};
  }
  async unstable_resumeSession(params: unknown) {
    this.calls.push({ method: "unstable_resumeSession", params });
    return {};
  }
  prompt(params: unknown): Promise<PromptResponse> {
    this.calls.push({ method: "prompt", params });
    this.onPrompt?.();
    this.promptPromise = Promise.resolve(this.promptResponse);
    return this.promptPromise;
  }
  async cancel(params: unknown) {
    this.calls.push({ method: "cancel", params });
  }
  async update(notification: SessionNotification) {
    await this.client.sessionUpdate(notification);
  }
  async permission(options = [
    { optionId: "reject-1", name: "Reject", kind: "reject_once" as const },
    { optionId: "allow-1", name: "Allow", kind: "allow_once" as const },
  ]): Promise<RequestPermissionResponse> {
    return this.client.requestPermission({
      sessionId: "new-session",
      options,
      toolCall: { toolCallId: "tool-1", title: "Run command", rawInput: { command: "cargo test" } },
    });
  }
}

function dependencies(platform: MockPlatform): CursorSessionDependencies {
  return { platform: platform as Platform, connectionFactory: (client, stream) => new MockAcp(client, stream) };
}

function session(platform: MockPlatform) {
  const batches: NormalizedEvent[][] = [];
  const handle = new CursorSession({ prompt: "Fix the build" }, "gui-session", dependencies(platform));
  handle.start((events) => batches.push(events));
  return { handle, batches };
}

async function eventually(predicate: () => boolean): Promise<void> {
  for (let i = 0; i < 2000; i += 1) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error("condition was not reached");
}

async function waitForPrompt(previous?: MockAcp): Promise<MockAcp> {
  await eventually(() => MockAcp.last !== previous && MockAcp.last?.calls.some((call) => call.method === "prompt"));
  return MockAcp.last;
}

afterEach(() => {
  resetApprovalQueueForTests();
  useApprovalStore.setState({ pending: null });
});

describe("CursorSession mocked ACP lifecycle", () => {
  it("probes and spawns argv, initializes, authenticates, creates a session, and prompts", async () => {
    const platform = new MockPlatform();
    const batches: NormalizedEvent[][] = [];
    const handle = new CursorSession({
      executable: "cursor-agent",
      cwd: "/project",
      prompt: "  Fix the build  ",
      authMethodId: "login",
      nodeId: "agent-1",
    }, "gui-session", dependencies(platform));
    handle.start((events) => batches.push(events));

    const acp = await waitForPrompt();
    await eventually(() => handle.info().status === "stopped");
    expect(platform.executable).toBe("cursor-agent");
    expect(platform.starts).toEqual([{
      sessionId: "gui-session",
      executable: "/resolved/agent",
      args: ["acp"],
      cwd: "/project",
    }]);
    expect(acp.calls.map((call) => call.method)).toEqual([
      "initialize",
      "authenticate",
      "newSession",
      "prompt",
    ]);
    expect(acp.calls[0]?.params).toMatchObject({ protocolVersion: 1, clientCapabilities: {} });
    expect(acp.calls[1]?.params).toEqual({ methodId: "login" });
    expect(acp.calls[2]?.params).toEqual({ cwd: "/project", mcpServers: [] });
    expect(acp.calls[3]?.params).toEqual({
      sessionId: "new-session",
      prompt: [{ type: "text", text: "Fix the build" }],
    });
    expect(batches.flat().some((event) => event.label === "Cursor ACP initialized")).toBe(true);
    expect(batches.flat().some((event) => event.label === "Cursor session created")).toBe(true);
    expect(batches.flat().some((event) => event.label === "Cursor turn ended")).toBe(true);
  });

  it("sends final session updates to the inspector and accepts tool completion after cancel", async () => {
    const platform = new MockPlatform();
    const { handle, batches } = session(platform);
    const acp = await waitForPrompt();
    await acp.update({
      sessionId: "new-session",
      update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Working" } },
    });
    handle.stop();
    await acp.update({
      sessionId: "new-session",
      update: {
        sessionUpdate: "tool_call_update",
        toolCallId: "tool-1",
        title: "Done",
        status: "completed",
      },
    });
    expect(batches.flat().map((event) => event.label)).toContain("Working");
    expect(platform.stops).toContain("gui-session");
  });

  it("maps approve through requestApproval to ACP allow_once", async () => {
    const platform = new MockPlatform();
    const { handle } = session(platform);
    const acp = await waitForPrompt();
    let response: RequestPermissionResponse | null = null;
    const pending = acp.permission().then((value) => { response = value; });
    await eventually(() => useApprovalStore.getState().pending !== null);
    expect(useApprovalStore.getState().pending).toMatchObject({
      sessionId: "gui-session",
      source: "cursor-acp",
      call: { name: "Run command", arguments: { command: "cargo test" } },
    });
    useApprovalStore.setState({ pending: null });
    const { decideApproval } = await import("../src/agent/approval");
    decideApproval("approve");
    await pending;
    expect(response).toEqual({ outcome: { outcome: "selected", optionId: "allow-1" } });
    handle.stop();
  });

  it("maps reject through requestApproval to ACP reject_once", async () => {
    const platform = new MockPlatform();
    const { handle } = session(platform);
    const acp = await waitForPrompt();
    let response: RequestPermissionResponse | null = null;
    const pending = acp.permission().then((value) => { response = value; });
    await eventually(() => useApprovalStore.getState().pending !== null);
    const { decideApproval } = await import("../src/agent/approval");
    decideApproval("reject");
    await pending;
    expect(response).toEqual({ outcome: { outcome: "selected", optionId: "reject-1" } });
    handle.stop();
  });

  it("writes a cancelled permission response after controller abort, then kills the process", { timeout: 20000 }, async () => {
    const platform = new MockPlatform();
    const originalPrompt = MockAcp.prototype.prompt;
    MockAcp.prototype.prompt = function (params: unknown) {
      this.calls.push({ method: "prompt", params });
      this.onPrompt?.();
      return new Promise<PromptResponse>(() => undefined);
    };
    try {
      const previousAcp = MockAcp.last;
      const { handle } = session(platform);
      const acp = await waitForPrompt(previousAcp);
      let response: RequestPermissionResponse | null = null;
      const pending = acp.permission().then((value) => { response = value; });
      await eventually(() => useApprovalStore.getState().pending !== null);

      handle.stop();
      await pending;
      expect(response).toEqual({ outcome: { outcome: "cancelled" } });
      await eventually(() => acp.calls.some((call) => call.method === "cancel"));
      expect(acp.calls).toContainEqual({
        method: "cancel",
        params: { sessionId: "new-session" },
      });
      expect(platform.stops).toContain("gui-session");
    } finally {
      MockAcp.prototype.prompt = originalPrompt;
    }
  });

  it("loads an existing session when loadSession is advertised", async () => {
    const platform = new MockPlatform();
    const original = MockAcp.prototype.initialize;
    MockAcp.prototype.initialize = async function (params: unknown) {
      this.calls.push({ method: "initialize", params });
      return { protocolVersion: 1, agentCapabilities: { loadSession: true } };
    };
    try {
      const handle = new CursorSession({ prompt: "Continue", resume: "old-session" }, "gui-session", dependencies(platform));
      handle.start(() => {});
      const acp = await waitForPrompt();
      await eventually(() => handle.info().status === "stopped");
      expect(acp.calls.find((call) => call.method === "loadSession")?.params).toEqual({
        sessionId: "old-session",
        cwd: "/workspace",
        mcpServers: [],
      });
      expect(acp.calls.some((call) => call.method === "newSession")).toBe(false);
      handle.stop();
    } finally {
      MockAcp.prototype.initialize = original;
    }
  });

  it("uses unstable_resumeSession when only that capability is advertised", async () => {
    const platform = new MockPlatform();
    const original = MockAcp.prototype.initialize;
    MockAcp.prototype.initialize = async function (params: unknown) {
      this.calls.push({ method: "initialize", params });
      return { protocolVersion: 1, agentCapabilities: { sessionCapabilities: { resume: {} } } };
    };
    try {
      const handle = new CursorSession({ prompt: "Continue", resume: "old-session" }, "gui-session", dependencies(platform));
      handle.start(() => {});
      const acp = await waitForPrompt();
      await eventually(() => handle.info().status === "stopped");
      expect(acp.calls.some((call) => call.method === "unstable_resumeSession")).toBe(true);
      handle.stop();
    } finally {
      MockAcp.prototype.initialize = original;
    }
  });

  it("fails before prompting when resume is requested but unsupported", async () => {
    const platform = new MockPlatform();
    const batches: NormalizedEvent[][] = [];
    const handle = new CursorSession({ prompt: "Continue", resume: "old-session" }, "gui-session", dependencies(platform));
    handle.start((events) => batches.push(events));
    await eventually(() => handle.info().status === "error");
    expect(handle.info().error).toMatch(/does not advertise session\/load or session\/resume/);
    expect(MockAcp.last.calls.some((call) => call.method === "prompt")).toBe(false);
    expect(batches.flat().some((event) => event.kind === "error")).toBe(true);
    handle.stop();
  });

  it("rejects a missing executable before starting a process", async () => {
    const platform = new MockPlatform();
    platform.probeResult = { path: "agent", executable: false };
    const { handle } = session(platform);
    await eventually(() => handle.info().status === "error");
    expect(platform.starts).toEqual([]);
    expect(handle.info().error).toMatch(/not executable/);
    handle.stop();
  });
});
