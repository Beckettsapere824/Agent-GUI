import type {
  ContentBlock,
  PermissionOption,
  PromptResponse,
  RequestPermissionRequest,
  RequestPermissionResponse,
  SessionNotification,
  SessionUpdate,
  ToolCallContent,
  ToolCallUpdate,
} from "@agentclientprotocol/sdk";
import type { NormalizedEvent } from "../runtime/transcript";
import type { ApprovalDecision } from "./approval";
import type { ToolCall } from "../tools/types";

export interface CursorInspectOptions {
  nodeId?: string;
}

export function inspectValue(value: unknown): string {
  if (value === undefined) return "";
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value, null, 2) ?? String(value);
  } catch {
    return String(value);
  }
}

export function contentBlockText(content: ContentBlock): string {
  switch (content.type) {
    case "text":
      return content.text;
    case "resource_link":
      return `${content.name} (${content.uri})`;
    case "resource":
      return "text" in content.resource
        ? `${content.resource.uri}\n${content.resource.text}`
        : `${content.resource.uri} [${content.resource.mimeType ?? "embedded resource"}]`;
    case "image":
      return `[image ${content.mimeType}]`;
    case "audio":
      return `[audio ${content.mimeType}]`;
  }
}

function toolContentText(content: ToolCallContent[] | null | undefined): string {
  if (!content?.length) return "";
  return content
    .map((item) => {
      if (item.type === "content") return contentBlockText(item.content);
      if (item.type === "diff") {
        return `${item.path}\n${item.oldText == null ? "(new file)" : item.oldText}\n→\n${item.newText}`;
      }
      return `[terminal ${item.terminalId}]`;
    })
    .join("\n\n");
}

function toolKind(update: ToolCallUpdate): NormalizedEvent["kind"] {
  if (update.status === "failed") return "error";
  if (update.kind === "read" || update.kind === "search" || update.kind === "fetch") return "read";
  if (update.kind === "edit" || update.kind === "delete") return "write";
  return "tool";
}

function toolEvent(
  update: ToolCallUpdate,
  options: CursorInspectOptions,
  fallbackTitle: string
): NormalizedEvent {
  const label = update.title ?? fallbackTitle;
  const output = update.rawOutput !== undefined
    ? inspectValue(update.rawOutput)
    : toolContentText(update.content);
  const locations = update.locations?.map((location) => location.path).join(", ");
  return {
    kind: toolKind(update),
    label,
    detail: [update.status, update.kind, locations].filter(Boolean).join(" · ") || update.toolCallId,
    nodeId: options.nodeId,
    step: {
      input: update.rawInput === undefined ? "" : inspectValue(update.rawInput),
      output,
      targetNodeId: options.nodeId,
    },
  };
}

export function mapSessionUpdate(
  notification: SessionNotification,
  options: CursorInspectOptions = {}
): NormalizedEvent | null {
  const update = notification.update;
  switch (update.sessionUpdate) {
    case "agent_message_chunk":
    case "agent_thought_chunk":
    case "user_message_chunk": {
      const text = contentBlockText(update.content);
      return {
        kind: "think",
        label: update.sessionUpdate === "agent_message_chunk"
          ? text.slice(0, 80) || "Agent message"
          : update.sessionUpdate === "agent_thought_chunk"
            ? text.slice(0, 80) || "Thinking"
            : "User message",
        detail: text.slice(0, 160),
        nodeId: options.nodeId,
        step: { input: "", output: text, targetNodeId: options.nodeId },
      };
    }
    case "tool_call":
      return toolEvent(update, options, "Tool call");
    case "tool_call_update":
      return toolEvent(update, options, `Tool call ${update.toolCallId}`);
    case "plan":
      return {
        kind: "think",
        label: "Plan",
        detail: `${update.entries.length} step${update.entries.length === 1 ? "" : "s"}`,
        nodeId: options.nodeId,
        step: {
          input: update.entries.map((entry) => `${entry.priority}: ${entry.content}`).join("\n"),
          output: update.entries.map((entry) => `[${entry.status}] ${entry.content}`).join("\n"),
          targetNodeId: options.nodeId,
        },
      };
    default:
      return {
        kind: "think",
        label: update.sessionUpdate.replaceAll("_", " "),
        detail: notification.sessionId,
        nodeId: options.nodeId,
        step: {
          input: update.sessionUpdate,
          output: inspectValue(update),
          targetNodeId: options.nodeId,
        },
      };
  }
}

export function promptResponseEvent(
  response: PromptResponse,
  options: CursorInspectOptions = {}
): NormalizedEvent {
  return {
    kind: "think",
    label: response.stopReason === "cancelled" ? "Cursor turn cancelled" : "Cursor turn ended",
    detail: response.stopReason,
    nodeId: options.nodeId,
    step: {
      input: options.nodeId ?? "",
      output: inspectValue(response),
      targetNodeId: options.nodeId,
    },
  };
}

export function permissionApproval(
  request: RequestPermissionRequest,
  sessionId: string,
  options: CursorInspectOptions = {}
) {
  const raw = request.toolCall.rawInput;
  const call: ToolCall = {
    name: request.toolCall.title ?? "cursor-tool",
    arguments: raw && typeof raw === "object" && !Array.isArray(raw)
      ? raw as Record<string, unknown>
      : raw === undefined ? {} : { input: raw },
    callId: request.toolCall.toolCallId,
  };
  return {
    request: {
      sessionId,
      source: "cursor-acp",
      call,
      summary: request.toolCall.title ?? `Permission for ${request.toolCall.toolCallId}`,
      allowNote: "Cursor's agent executes the approved tool in its own process.",
    },
    event: {
      kind: "think" as const,
      label: "Permission requested",
      detail: request.toolCall.title ?? request.toolCall.toolCallId,
      nodeId: options.nodeId,
      step: {
        input: inspectValue(request.toolCall.rawInput),
        output: request.options.map((option) => `${option.name} (${option.kind})`).join("\n"),
        targetNodeId: options.nodeId,
      },
    },
  };
}

export function permissionResponse(
  decision: ApprovalDecision,
  options: PermissionOption[]
): RequestPermissionResponse {
  if (decision === "cancel") return { outcome: { outcome: "cancelled" } };
  const preferred = decision === "approve" ? "allow_once" : "reject_once";
  const fallback = decision === "approve" ? "allow_always" : "reject_always";
  const option = options.find((candidate) => candidate.kind === preferred)
    ?? options.find((candidate) => candidate.kind === fallback);
  if (!option) return { outcome: { outcome: "cancelled" } };
  return { outcome: { outcome: "selected", optionId: option.optionId } };
}

export function describeSessionUpdate(update: SessionUpdate): string {
  return inspectValue(update);
}
