import type {
  ContentBlock,
  PermissionOption,
  RequestPermissionResponse,
  SessionNotification,
  ToolCall,
  ToolCallUpdate,
} from "@agentclientprotocol/sdk";

export type CursorToolSnapshot = Omit<ToolCallUpdate, "title" | "content" | "kind" | "locations" | "status"> & {
  title?: string;
  content?: ToolCall["content"];
  kind?: ToolCall["kind"];
  locations?: ToolCall["locations"];
  status?: ToolCall["status"];
  rawInput?: unknown;
  rawOutput?: unknown;
};

export type CursorSessionUpdate = SessionNotification;

export function textContent(block: ContentBlock): string {
  if (block.type === "text") return block.text;
  if (block.type === "resource_link") return `${block.name} (${block.uri})`;
  if (block.type === "resource" && "text" in block.resource && block.resource.text) return block.resource.text;
  return "";
}

export function toolText(call: CursorToolSnapshot): string {
  const parts: string[] = [];
  if (call.title) parts.push(call.title);
  for (const item of call.content ?? []) {
    if (item.type === "content") parts.push(textContent(item.content));
    if (item.type === "diff") parts.push(`${item.path}\n${item.newText ?? ""}`.slice(0, 8000));
    if (item.type === "terminal") parts.push(`terminal ${item.terminalId}`);
  }
  return parts.join("\n");
}

export function permissionOption(
  options: PermissionOption[],
  decision: "approve" | "reject" | "cancel"
): RequestPermissionResponse {
  if (decision === "cancel") return { outcome: { outcome: "cancelled" } };
  const prefix = decision === "approve" ? "allow" : "reject";
  const selected = options.find((option) => option.kind === `${prefix}_once`)
    ?? options.find((option) => option.kind.startsWith(prefix));
  if (!selected) return { outcome: { outcome: "cancelled" } };
  return { outcome: { outcome: "selected", optionId: selected.optionId } };
}

export function normalizeToolCall(call: ToolCall): CursorToolSnapshot {
  return { ...call };
}

export function safeJson(value: unknown, cap = 12000): string {
  if (value === undefined) return "";
  let text: string;
  try {
    text = typeof value === "string" ? value : JSON.stringify(value, null, 2);
  } catch {
    text = String(value);
  }
  return text.length > cap ? `${text.slice(0, cap)}\n… truncated` : text;
}
