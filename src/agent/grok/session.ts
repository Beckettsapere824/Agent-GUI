import type { NormalizedEvent } from "../../runtime/transcript";
import type { AgentSessionHandle, AgentSessionInfo, GrokAttachOptions, SessionListener } from "../types";
import { requestGrokTurn } from "./client";
import {
  GROK_KEY_MISSING,
  GROK_MODEL_MISSING,
  GROK_PROMPT_MISSING,
  resolveGrokRequest,
} from "./config";
import { grokTurnInput } from "./target";

const CHUNK = 420;

/**
 * One Grok turn as an Agent OS session.
 * Events use the same path as demo / file-tail / stdio and carry the graph node id.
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
    if (this.status === "running" || this.status === "starting") this.status = "stopped";
  }

  private async run(runId: number, ac: AbortController, onEvents: SessionListener): Promise<void> {
    const nodeId = this.opts.nodeId;
    const alive = () => this.runId === runId && !ac.signal.aborted;
    let failed = false;

    const fail = (message: string) => {
      if (!alive()) return;
      failed = true;
      this.status = "error";
      this.error = message;
      this.lastEventAt = Date.now();
      onEvents([{ kind: "error", label: "Grok", detail: message, nodeId }]);
      ac.abort();
    };

    const prompt = this.opts.prompt?.trim() ?? "";
    if (!prompt) {
      fail(GROK_PROMPT_MISSING);
      return;
    }

    const req = resolveGrokRequest({
      apiKey: this.opts.apiKey,
      model: this.opts.model,
      baseUrl: this.opts.baseUrl,
    });
    if (!req.apiKey) {
      fail(GROK_KEY_MISSING);
      return;
    }
    if (!req.model) {
      fail(GROK_MODEL_MISSING);
      return;
    }

    let textBuf = "";
    let reasonBuf = "";
    let sawDone = false;
    let timer: number | null = null;

    const flush = () => {
      if (!alive()) return;
      const batch: NormalizedEvent[] = [];
      while (reasonBuf) {
        const piece = reasonBuf.slice(0, CHUNK);
        reasonBuf = reasonBuf.slice(CHUNK);
        batch.push({ kind: "think", label: "reasoning", detail: piece, nodeId });
      }
      while (textBuf) {
        const piece = textBuf.slice(0, CHUNK);
        textBuf = textBuf.slice(CHUNK);
        batch.push({ kind: "think", label: "Grok", detail: piece, nodeId });
      }
      if (!batch.length) return;
      this.lastEventAt = Date.now();
      onEvents(batch);
    };

    const schedule = () => {
      if (timer != null) return;
      timer = window.setTimeout(() => {
        timer = null;
        flush();
      }, 320);
    };

    this.status = "running";

    try {
      await requestGrokTurn({
        apiKey: req.apiKey,
        baseUrl: req.baseUrl,
        model: req.model,
        input: grokTurnInput(prompt, nodeId),
        signal: ac.signal,
        onDelta: (delta) => {
          if (!alive() || failed) return;
          if (delta.kind === "reasoning") {
            reasonBuf += delta.text;
            schedule();
            return;
          }
          if (delta.kind === "text") {
            textBuf += delta.text;
            schedule();
            return;
          }
          if (delta.kind === "tool") {
            flush();
            this.lastEventAt = Date.now();
            onEvents([
              {
                kind: "tool",
                label: delta.name,
                detail: "Model requested a tool. This runtime does not execute it.",
                nodeId,
              },
            ]);
            return;
          }
          if (delta.kind === "error") {
            flush();
            fail(delta.message);
            return;
          }
          sawDone = true;
          flush();
        },
      });
    } catch (e) {
      if (timer != null) window.clearTimeout(timer);
      if (!alive()) return;
      if (isAbort(e)) {
        if (!failed && (this.status === "running" || this.status === "starting")) this.status = "stopped";
        return;
      }
      fail(e instanceof Error ? e.message : String(e));
      return;
    }

    if (timer != null) window.clearTimeout(timer);
    if (!alive() || failed) return;
    flush();
    this.status = "stopped";
    this.lastEventAt = Date.now();
    onEvents([
      {
        kind: "think",
        label: "Done",
        detail: sawDone ? `Grok turn complete (${req.model})` : `Grok stream ended (${req.model})`,
        nodeId,
      },
    ]);
  }
}

function isAbort(e: unknown): boolean {
  return e instanceof Error && e.name === "AbortError";
}
