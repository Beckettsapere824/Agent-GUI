import type { DomainGraph } from "../domain/types";
import { fileBindings, findToolNode, usesEdgeIds } from "./bindings";
import { argString, canonicalToolName, safeRelativePath } from "./names";
import type { ToolCall } from "./types";

const WRITE_CAP = 100_000;

export type ToolPlan =
  | {
      ok: true;
      tool: "read_file";
      path: string;
      toolNodeId?: string;
      fileNodeId?: string;
      edgeIds: string[];
      note: string;
    }
  | {
      ok: true;
      tool: "write_file";
      path: string;
      content: string;
      toolNodeId?: string;
      fileNodeId?: string;
      edgeIds: string[];
      note: string;
    }
  | {
      ok: true;
      tool: "bash";
      command: string;
      toolNodeId?: string;
      edgeIds: string[];
      note: string;
    }
  | {
      ok: false;
      tool: string;
      reason: string;
      toolNodeId?: string;
      edgeIds: string[];
    };

function boundPath(
  graph: DomainGraph,
  tool: "read_file" | "write_file",
  toolNodeId: string | undefined,
  argPath: string | undefined
):
  | { ok: true; path: string; fileNodeId?: string; edgeIds: string[]; note: string }
  | { ok: false; reason: string } {
  const kind = tool === "read_file" ? "reads" : "writes";
  const bindings = toolNodeId ? fileBindings(graph, toolNodeId, kind) : [];
  const listed = bindings.map((b) => b.path).join(", ");

  if (!argPath) {
    if (bindings.length === 1) {
      const b = bindings[0];
      return {
        ok: true,
        path: b.path,
        fileNodeId: b.nodeId,
        edgeIds: [b.edgeId],
        note: `${kind} ${b.edgeId} → ${b.path}`,
      };
    }
    if (bindings.length === 0) {
      return {
        ok: false,
        reason: `${tool} needs a path argument, or one ${kind} edge from its tool node to a file.`,
      };
    }
    return {
      ok: false,
      reason: `${tool} has ${bindings.length} ${kind} edges (${listed}). Pass path to choose one.`,
    };
  }

  const safe = safeRelativePath(argPath);
  if (!safe) {
    return {
      ok: false,
      reason: `Refusing path "${argPath}". Use a relative path without "..", and not a secret or .git path.`,
    };
  }

  if (bindings.length === 0) {
    return {
      ok: true,
      path: safe,
      edgeIds: [],
      note: `no ${kind} edge on this tool; path argument ${safe}`,
    };
  }

  const match = bindings.find((b) => b.path === safe);
  if (!match) {
    return {
      ok: false,
      reason: `${tool} is bound by ${kind} edges to ${listed}. Refusing unbound path "${safe}".`,
    };
  }
  return {
    ok: true,
    path: safe,
    fileNodeId: match.nodeId,
    edgeIds: [match.edgeId],
    note: `${kind} ${match.edgeId} → ${safe}`,
  };
}

/** Decide what a call would do. No I/O. Edges are load-bearing when they exist. */
export function planToolCall(call: ToolCall, graph: DomainGraph): ToolPlan {
  const tool = canonicalToolName(call.name);
  const toolNode = findToolNode(graph, call.name);
  const toolNodeId = toolNode?.id;
  const uses = toolNodeId ? usesEdgeIds(graph, toolNodeId) : [];

  if (!tool) {
    return {
      ok: false,
      tool: call.name || "(unnamed)",
      toolNodeId,
      edgeIds: uses,
      reason: `No executor for "${call.name}". This kernel runs read_file, write_file, and bash. Anything else is refused.`,
    };
  }

  if (tool === "bash") {
    const command = (argString(call.arguments, "command") ?? argString(call.arguments, "cmd") ?? "").trim();
    if (!command) {
      return {
        ok: false,
        tool,
        toolNodeId,
        edgeIds: uses,
        reason: "bash needs a command argument. The platform allowlist still applies after that.",
      };
    }
    return {
      ok: true,
      tool,
      command,
      toolNodeId,
      edgeIds: uses,
      note: uses.length ? `uses ${uses.join(", ")}` : "no uses edge",
    };
  }

  const argPath = argString(call.arguments, "path");
  const resolved = boundPath(graph, tool, toolNodeId, argPath);
  if (!resolved.ok) {
    return { ok: false, tool, toolNodeId, edgeIds: uses, reason: resolved.reason };
  }

  if (tool === "write_file") {
    const content = argString(call.arguments, "content");
    if (content === undefined) {
      return {
        ok: false,
        tool,
        toolNodeId,
        edgeIds: [...uses, ...resolved.edgeIds],
        reason: "write_file needs a string content argument.",
      };
    }
    if (content.length > WRITE_CAP) {
      return {
        ok: false,
        tool,
        toolNodeId,
        edgeIds: [...uses, ...resolved.edgeIds],
        reason: `write_file content is ${content.length} chars; cap is ${WRITE_CAP}.`,
      };
    }
    return {
      ok: true,
      tool,
      path: resolved.path,
      content,
      toolNodeId,
      fileNodeId: resolved.fileNodeId,
      edgeIds: [...uses, ...resolved.edgeIds],
      note: resolved.note,
    };
  }

  return {
    ok: true,
    tool,
    path: resolved.path,
    toolNodeId,
    fileNodeId: resolved.fileNodeId,
    edgeIds: [...uses, ...resolved.edgeIds],
    note: resolved.note,
  };
}
