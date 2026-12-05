import type { DomainGraph, DomainNode } from "../domain/types";
import { canonicalToolName } from "./names";
import type { ExecutableTool } from "./types";

export interface FileBinding {
  edgeId: string;
  edgeKind: "reads" | "writes";
  nodeId: string;
  path: string;
}

export function filePathOf(node: DomainNode): string {
  return node.data.path || node.data.label;
}

export function findToolNode(graph: DomainGraph, toolName: string): DomainNode | undefined {
  const want = canonicalToolName(toolName) ?? toolName.trim().toLowerCase();
  return graph.nodes.find((n) => {
    if (n.kind !== "tool") return false;
    const label = canonicalToolName(n.data.label) ?? n.data.label.trim().toLowerCase();
    return label === want;
  });
}

export function fileBindings(
  graph: DomainGraph,
  toolNodeId: string,
  kind: "reads" | "writes"
): FileBinding[] {
  const out: FileBinding[] = [];
  for (const e of graph.edges) {
    if (e.source !== toolNodeId || e.kind !== kind) continue;
    const node = graph.nodes.find((n) => n.id === e.target && n.kind === "file");
    if (!node) continue;
    out.push({ edgeId: e.id, edgeKind: kind, nodeId: node.id, path: filePathOf(node) });
  }
  return out;
}

/** Agent → tool edges. Lighting these is the runtime effect of "uses". */
export function usesEdgeIds(graph: DomainGraph, toolNodeId: string): string[] {
  return graph.edges
    .filter((e) => e.target === toolNodeId && (e.kind === "uses" || e.kind === undefined))
    .map((e) => e.id);
}

export function toolNodeFor(graph: DomainGraph, tool: ExecutableTool | string): DomainNode | undefined {
  return findToolNode(graph, tool);
}
