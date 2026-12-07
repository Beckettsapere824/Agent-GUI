import { describe, expect, it } from "vitest";
import { normalizeToolCall, permissionOption, safeJson, textContent, toolText } from "../src/agent/cursorProtocol";

describe("Cursor ACP protocol", () => {
  it("maps approval and rejection to the agent's option ids", () => {
    const options = [
      { optionId: "yes", name: "Allow once", kind: "allow_once" as const },
      { optionId: "no", name: "Reject", kind: "reject_once" as const },
    ];
    expect(permissionOption(options, "approve")).toEqual({ outcome: { outcome: "selected", optionId: "yes" } });
    expect(permissionOption(options, "reject")).toEqual({ outcome: { outcome: "selected", optionId: "no" } });
    expect(permissionOption(options, "cancel")).toEqual({ outcome: { outcome: "cancelled" } });
  });

  it("cancels instead of inventing an option id when the agent offers no matching choice", () => {
    expect(permissionOption([], "approve")).toEqual({ outcome: { outcome: "cancelled" } });
    expect(permissionOption([{ optionId: "x", name: "Always", kind: "allow_always" }], "reject"))
      .toEqual({ outcome: { outcome: "cancelled" } });
  });

  it("normalizes tool metadata and preserves inspectable output", () => {
    const call = normalizeToolCall({
      sessionUpdate: "tool_call",
      toolCallId: "call-1",
      title: "Read package",
      kind: "read",
      status: "completed",
      rawInput: { path: "package.json" },
      content: [{ type: "content", content: { type: "text", text: "package bytes" } }],
    });
    expect(call.toolCallId).toBe("call-1");
    expect(toolText(call)).toContain("Read package");
    expect(toolText(call)).toContain("package bytes");
    expect(safeJson(call.rawInput)).toContain("package.json");
  });

  it("extracts text and resource labels without trusting unknown blocks", () => {
    expect(textContent({ type: "text", text: "hello" })).toBe("hello");
    expect(textContent({ type: "resource_link", name: "package", uri: "file:///package.json" }))
      .toBe("package (file:///package.json)");
    expect(textContent({ type: "image", data: "abc", mimeType: "image/png" })).toBe("");
  });

  it("caps foreign JSON and handles unserializable values", () => {
    expect(safeJson("x".repeat(20), 10)).toContain("truncated");
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    expect(safeJson(cyclic)).toContain("[object Object]");
  });
});
