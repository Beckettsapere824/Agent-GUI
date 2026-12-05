/** Domain types independent of React Flow rendering. */

export type NodeKind = "agent" | "tool" | "skill" | "file";

export interface GraphNodeData {
  label: string;
  model?: string;
  category?: string;
  description?: string;
  path?: string;
  status?: "idle" | "busy" | "running";
  active?: boolean;
  /** Last real tool effect on this node (survives the highlight flash). */
  effect?: string;
  /**
   * Ownership line after an accepted handoff. Restored from session-handoff.md.
   * A second line, when present, is the task summary.
   */
  attribution?: string;
  /**
   * Preferred session transport for an agent node.
   * `grok` marks the xAI Responses runtime. `observe` is demo / file-tail / stdio.
   */
  runtime?: "grok" | "observe";
}

export interface DomainNode {
  id: string;
  kind: NodeKind;
  x: number;
  y: number;
  data: GraphNodeData;
}

export interface DomainEdge {
  id: string;
  source: string;
  target: string;
  kind?: "uses" | "writes" | "reads" | "manages" | "handoff";
}

export interface DomainGraph {
  nodes: DomainNode[];
  edges: DomainEdge[];
}

export type HarnessNodeKind = "root" | "route" | "leaf" | "skill";

export interface HarnessNode {
  id: string;
  kind: HarnessNodeKind;
  name: string;
  path?: string;
  file?: string;
  summary?: string;
  children?: string[];
}

export interface HarnessModel {
  rootId: string;
  nodes: Record<string, HarnessNode>;
}
