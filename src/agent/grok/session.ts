import { cancelSessionApprovals } from "../approval";
import type { AgentSessionHandle, AgentSessionInfo, GrokAttachOptions, SessionListener } from "../types";
import { runGrokLoop } from "../grokLoop";
import {
  GROK_KEY_MISSING,
  GROK_MODEL_MISSING,
  GROK_PROMPT_MISSING,
  canCallXai,
  resolveGrokLaunch,
} from "./config";

/**
 * Grok as an AgentPanel session on one graph node.
 * Missing key, model, or prompt emits an error and does not call the network.
 * When those are set, a short multi-turn loop runs. Tool calls wait for approval
 * and then use the same executor as a selected tool node.
 */
export class GrokSession implements AgentSessionHandle {
  private id: string;
  private label: string;
  private opts: GrokAttachOptions;
  private status: AgentSessionInfo["status"] = "idle";
  private startedAt?: number;
  private lastEventAt?: number;
  private error?: string;
  private runId = 0;
  private abort: AbortController | null = null;

  constructor(opts: GrokAttachOptions, id: string) {
    this.opts = opts;
    this.id = id;
    this.label = opts.label?.trim() || "Grok";
  }

  info(): AgentSessionInfo {
    return {
      id: this.id,
      label: this.label,
      status: this.status,
      transport: "grok",
      startedAt: this.startedAt,
      lastEventAt: this.lastEventAt,
      error: this.error,
    };
  }

  start(onEvents: SessionListener): () => void {
    this.stop();
    const runId = ++this.runId;
    const ac = new AbortController();
    this.abort = ac;
    this.status = "starting";
    this.startedAt = Date.now();
    this.error = undefined;
    void this.run(runId, ac, onEvents);
    return () => {
      if (this.runId === runId) this.stop();
    };
  }

  stop(): void {
    this.runId += 1;
    this.abort?.abort();
    this.abort = null;
    cancelSessionApprovals(this.id);
    if (this.status === "running" || this.status === "starting") this.status = "stopped";
  }

  private async run(runId: number, ac: AbortController, onEvents: SessionListener): Promise<void> {
    const nodeId = this.opts.nodeId;
    const alive = () => this.runId === runId && !ac.signal.aborted;

    const fail = (message: string) => {
      if (!alive()) return;
      this.status = "error";
      this.error = message;
      this.lastEventAt = Date.now();
      onEvents([{ kind: "error", label: "Grok", detail: message, nodeId }]);
    };

    const prompt = this.opts.prompt?.trim() ?? "";
    if (!prompt) {
      fail(GROK_PROMPT_MISSING);
      return;
    }

    const req = await resolveGrokLaunch({
      apiKey: this.opts.apiKey,
      model: this.opts.model,
      baseUrl: this.opts.baseUrl,
    });
    if (!alive()) return;
    if (!canCallXai(req.apiKey, req.useHostKey)) {
      fail(GROK_KEY_MISSING);
      return;
    }
    if (!req.model) {
      fail(GROK_MODEL_MISSING);
      return;
    }

    this.status = "running";
    const result = await runGrokLoop({
      sessionId: this.id,
      prompt,
      signal: ac.signal,
      apiKey: req.apiKey ?? "",
      useHostKey: req.useHostKey,
      model: req.model,
      baseUrl: req.baseUrl,
      nodeId,
      onEvents: (batch) => {
        if (!alive()) return;
        this.lastEventAt = Date.now();
        onEvents(batch);
      },
    });

    if (!alive()) return;
    if (result === "error") {
      this.status = "error";
      if (!this.error) this.error = "grok loop failed";
    } else if (this.status === "running") {
      this.status = "stopped";
    }
    this.lastEventAt = Date.now();
    onEvents([]);
  }
}
