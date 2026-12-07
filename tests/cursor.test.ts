import { describe, expect, it } from "vitest";
import {
  contentBlockText,
  mapSessionUpdate,
  permissionApproval,
  permissionResponse,
  promptResponseEvent,
} from "../src/agent/cursorProtocol";
import { ATTACH_PRESETS } from "../src/domain/attachPresets";

const options = { nodeId: "agent-1" };

describe("Cursor ACP protocol mapping", () => {
  it("maps text, thought, user, plan, tool calls, and tool updates into inspectable events", () => {
    expect(mapSessionUpdate({
      sessionId: "s1",
      update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Fixed the build" } },
    }, options)).toMatchObject({
      kind: "think",
      label: "Fixed the build",
      step: { output: "Fixed the build", targetNodeId: "agent-1" },
    });

    expect(mapSessionUpdate({
      sessionId: "s1",
      update: { sessionUpdate: "agent_thought_chunk", content: { type: "text", text: "Inspecting" } },
    }, options)).toMatchObject({ kind: "think", step: { output: "Inspecting" } });

    expect(mapSessionUpdate({
      sessionId: "s1",
      update: { sessionUpdate: "user_message_chunk", content: { type: "text", text: "Hello" } },
    }, options)).toMatchObject({ label: "User message" });

    expect(mapSessionUpdate({
      sessionId: "s1",
      update: {
        sessionUpdate: "plan",
        entries: [{ content: "Read files", priority: "high", status: "in_progress" }],
      },
    }, options)).toMatchObject({
      label: "Plan",
      step: { input: "high: Read files", output: "[in_progress] Read files" },
    });

    expect(mapSessionUpdate({
      sessionId: "s1",
      update: {
        sessionUpdate: "tool_call",
        toolCallId: "t1",
        title: "Read Cargo.toml",
        kind: "read",
        status: "completed",
        rawInput: { path: "Cargo.toml" },
        rawOutput: { text: "ok" },
        locations: [{ path: "Cargo.toml" }],
      },
    }, options)).toMatchObject({
      kind: "read",
      label: "Read Cargo.toml",
      step: { input: '{\n  "path": "Cargo.toml"\n}', output: '{\n  "text": "ok"\n}' },
    });

    expect(mapSessionUpdate({
      sessionId: "s1",
      update: {
        sessionUpdate: "tool_call_update",
        toolCallId: "t1",
        title: "Edit main.rs",
        kind: "edit",
        status: "failed",
        content: [{ type: "diff", path: "main.rs", oldText: "old", newText: "new" }],
      },
    }, options)).toMatchObject({
      kind: "error",
      label: "Edit main.rs",
      step: { output: "main.rs\nold\n→\nnew" },
    });
  });

  it("maps resource blocks without dropping inspectable content", () => {
    expect(contentBlockText({
      type: "resource",
      resource: { uri: "file:///main.rs", text: "fn main() {}" },
    })).toContain("fn main() {}");
    expect(contentBlockText({ type: "image", data: "AA==", mimeType: "image/png" })).toContain("image/png");
  });

  it("turns ACP permission requests into the existing approval gate shape", () => {
    const approval = permissionApproval({
      sessionId: "acp-session",
      options: [{ optionId: "allow-1", name: "Allow", kind: "allow_once" }],
      toolCall: {
        toolCallId: "tool-1",
        title: "Run command",
        rawInput: { command: "cargo test" },
      },
    }, "gui-session", options);

    expect(approval.request).toMatchObject({
      sessionId: "gui-session",
      source: "cursor-acp",
      call: { name: "Run command", arguments: { command: "cargo test" }, callId: "tool-1" },
    });
    expect(approval.event.step.input).toContain("cargo test");
    expect(approval.event.step.output).toContain("allow_once");
  });

  it("maps approve and reject to ACP allow_once and reject_once", () => {
    const all = [
      { optionId: "reject-always", name: "Never", kind: "reject_always" as const },
      { optionId: "reject-once", name: "Reject", kind: "reject_once" as const },
      { optionId: "allow-once", name: "Allow", kind: "allow_once" as const },
      { optionId: "allow-always", name: "Always", kind: "allow_always" as const },
    ];
    expect(permissionResponse("approve", all)).toEqual({ outcome: { outcome: "selected", optionId: "allow-once" } });
    expect(permissionResponse("reject", all)).toEqual({ outcome: { outcome: "selected", optionId: "reject-once" } });
    expect(permissionResponse("cancel", all)).toEqual({ outcome: { outcome: "cancelled" } });
    expect(permissionResponse("approve", [])).toEqual({ outcome: { outcome: "cancelled" } });
  });

  it("records the prompt stop reason and exposes a Cursor attach preset", () => {
    expect(promptResponseEvent({ stopReason: "cancelled" }, options)).toMatchObject({
      label: "Cursor turn cancelled",
      step: { output: expect.stringContaining('"stopReason": "cancelled"') },
    });
    expect(ATTACH_PRESETS.find((preset) => preset.id === "cursor-acp")?.kind).toBe("cursor");
  });
});
