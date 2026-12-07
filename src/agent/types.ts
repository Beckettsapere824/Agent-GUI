/** Agent process / session boundary — UI talks only to this surface. */

import type { NormalizedEvent } from "../runtime/transcript";

export type SessionStatus = "idle" | "starting" | "running" | "stopped" | "error";

export type SessionTransport = "demo" | "file-tail" | "stdio" | "scripted" | "grok" | "handoff" | "cursor" | "none";

export interface AgentSessionInfo {
  id: string;
  label: string;
  status: SessionStatus;
  transport: SessionTransport;
  startedAt?: number;
  lastEventAt?: number;
  error?: string;
}

export type SessionListener = (events: NormalizedEvent[]) => void;

export interface AgentSessionHandle {
  info(): AgentSessionInfo;
  start(onEvents: SessionListener): () => void;
  stop(): void;
}

export interface StdioAttachOptions {
  /** Executable or shell one-liner (subject to allowlist on host). */
  command: string;
  cwd?: string;
  label?: string;
}

/** One turn against the xAI Responses API, bound to a graph agent node. */
export interface GrokAttachOptions {
  prompt: string;
  /** Model id from the Grok console. Empty is rejected without a network call. */
  model: string;
  /** Graph agent to light. Omitted when the graph has no agent node. */
  nodeId?: string;
  /** Turn-only override. Not written to the repo. */
  apiKey?: string;
  baseUrl?: string;
  label?: string;
}

export interface CursorAttachOptions {
  /** Executable name or absolute path. The desktop host always adds `acp`. */
  executable?: string;
  cwd?: string;
  prompt: string;
  /** Existing ACP session id to resume. */
  resume?: string;
  nodeId?: string;
  authMethodId?: string;
  label?: string;
}

export interface AgentRuntime {
  listSessions(): AgentSessionInfo[];
  attachDemo(label?: string): AgentSessionHandle;
  attachFileTail(path: string, label?: string): Promise<AgentSessionHandle>;
  /** Spawn / stream process stdout as JSONL when host supports it. */
  attachStdio(opts: StdioAttachOptions): Promise<AgentSessionHandle>;
  /**
   * Multi-step tool loop with approval. No network. Executes read_file / write_file / bash.
   */
  attachScriptedLoop(label?: string): AgentSessionHandle;
  /**
   * Pass one task card from one agent node to another.
   * Approval uses the same gate as a tool call. Reject does not move ownership.
   */
  attachHandoff(opts?: {
    label?: string;
    summary?: string;
    fromNodeId?: string;
    toNodeId?: string;
  }): AgentSessionHandle;
  /**
   * Multi-turn xAI Responses loop on a graph agent. Missing key or model
   * resolves to an error event and does not call the network. Tool calls
   * wait for approval. Not an official xAI integration.
   */
  attachGrok(opts: GrokAttachOptions): Promise<AgentSessionHandle>;
  /** Cursor's `agent acp` process, bridged through the desktop argv host. */
  attachCursor(opts: CursorAttachOptions): Promise<AgentSessionHandle>;
  detach(id: string): void;
}
