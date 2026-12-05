import type { DomainGraph } from "../domain/types";
import { planToolCall } from "./plan";
import type { ToolCall, ToolExecution, ToolIo } from "./types";

const OUTPUT_CAP = 8_000;
const READ_CAP = 16_000;

function clip(text: string, cap: number): string {
  if (text.length <= cap) return text;
  return `${text.slice(0, cap)}\n… truncated ${text.length - cap} chars`;
}

function base(
  partial: Pick<ToolExecution, "ok" | "refused" | "tool" | "label" | "message" | "output" | "activityKind"> &
    Partial<Pick<ToolExecution, "nodeIds" | "edgeIds" | "effects">>
): ToolExecution {
  return {
    nodeIds: [],
    edgeIds: [],
    effects: [],
    ...partial,
  };
}

function shortEffect(text: string): string {
  const one = text.replace(/\s+/g, " ").trim();
  return one.length > 80 ? `${one.slice(0, 77)}…` : one;
}

/**
 * Run one tool call against the graph's bindings and a host I/O port.
 * Bash is not re-filtered here: `io.runCommand` is the platform, which already
 * applies `checkCommand`. Exit 126 plus an allowlist stderr is a refusal.
 */
export async function executeToolCall(
  call: ToolCall,
  graph: DomainGraph,
  io: ToolIo,
  cwd?: string
): Promise<ToolExecution> {
  const plan = planToolCall(call, graph);
  const nodeIds = [plan.toolNodeId, "fileNodeId" in plan ? plan.fileNodeId : undefined].filter(
    (id): id is string => !!id
  );

  if (!plan.ok) {
    const message = plan.reason;
    return base({
      ok: false,
      refused: true,
      tool: plan.tool,
      label: plan.tool,
      message,
      output: message,
      activityKind: "error",
      nodeIds,
      edgeIds: plan.edgeIds,
      effects: plan.toolNodeId ? [{ nodeId: plan.toolNodeId, effect: shortEffect(message) }] : [],
    });
  }

  if (plan.tool === "read_file") {
    try {
      const text = await io.readTextFile(plan.path);
      const shown = text.length > READ_CAP ? `${text.slice(0, READ_CAP)}\n… truncated` : text;
      const message = `${plan.note} · ${text.length} bytes`;
      const output = `${message}\n${shown}`;
      return base({
        ok: true,
        refused: false,
        tool: "read_file",
        label: "read_file",
        message,
        output: clip(output, OUTPUT_CAP),
        activityKind: "read",
        nodeIds,
        edgeIds: plan.edgeIds,
        effects: [
          ...(plan.toolNodeId ? [{ nodeId: plan.toolNodeId, effect: `read ${text.length}b` }] : []),
          ...(plan.fileNodeId ? [{ nodeId: plan.fileNodeId, effect: `${text.length} bytes` }] : []),
        ],
      });
    } catch (e) {
      const message = `read_file ${plan.path} failed: ${e instanceof Error ? e.message : String(e)}`;
      return base({
        ok: false,
        refused: false,
        tool: "read_file",
        label: "read_file",
        message,
        output: message,
        activityKind: "error",
        nodeIds,
        edgeIds: plan.edgeIds,
        effects: plan.toolNodeId ? [{ nodeId: plan.toolNodeId, effect: shortEffect(message) }] : [],
      });
    }
  }

  if (plan.tool === "write_file") {
    try {
      await io.writeTextFile(plan.path, plan.content);
      const back = await io.readTextFile(plan.path);
      if (back !== plan.content) {
        const message = `write_file ${plan.path} did not round-trip (wrote ${plan.content.length} bytes, read back ${back.length}).`;
        return base({
          ok: false,
          refused: false,
          tool: "write_file",
          label: "write_file",
          message,
          output: message,
          activityKind: "error",
          nodeIds,
          edgeIds: plan.edgeIds,
          effects: plan.toolNodeId ? [{ nodeId: plan.toolNodeId, effect: "write mismatch" }] : [],
        });
      }
      const message = `${plan.note} · wrote ${plan.content.length} bytes, readback matches`;
      return base({
        ok: true,
        refused: false,
        tool: "write_file",
        label: "write_file",
        message,
        output: message,
        activityKind: "write",
        nodeIds,
        edgeIds: plan.edgeIds,
        effects: [
          ...(plan.toolNodeId
            ? [{ nodeId: plan.toolNodeId, effect: `wrote ${plan.content.length}b` }]
            : []),
          ...(plan.fileNodeId
            ? [{ nodeId: plan.fileNodeId, effect: `wrote ${plan.content.length}b` }]
            : []),
        ],
      });
    } catch (e) {
      const message = `write_file ${plan.path} failed: ${e instanceof Error ? e.message : String(e)}`;
      return base({
        ok: false,
        refused: false,
        tool: "write_file",
        label: "write_file",
        message,
        output: message,
        activityKind: "error",
        nodeIds,
        edgeIds: plan.edgeIds,
      });
    }
  }

  const result = await io.runCommand(plan.command, cwd);
  const refused = result.code === 126 && /allowlist/i.test(result.stderr);
  const stdout = result.stdout.trim();
  const stderr = result.stderr.trim();
  const message = refused
    ? `bash refused by allowlist: ${stderr || plan.command}`
    : `${plan.note} · exit ${result.code}${stdout ? ` · ${stdout.split("\n")[0]?.slice(0, 80)}` : ""}`;
  const output = [
    `command: ${plan.command}`,
    `exit: ${result.code}`,
    stdout ? `stdout:\n${stdout}` : "",
    stderr ? `stderr:\n${stderr}` : "",
  ]
    .filter(Boolean)
    .join("\n");
  return base({
    ok: result.code === 0,
    refused,
    tool: "bash",
    label: "bash",
    message,
    output: clip(output, OUTPUT_CAP),
    activityKind: refused || result.code !== 0 ? "error" : "tool",
    nodeIds,
    edgeIds: plan.edgeIds,
    effects: plan.toolNodeId
      ? [{ nodeId: plan.toolNodeId, effect: refused ? "allowlist refuse" : `exit ${result.code}` }]
      : [],
  });
}
