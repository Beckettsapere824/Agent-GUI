import type { GrokTurnInput } from "./client";
import { useGraphStore } from "../../store/graphStore";

export interface GrokTarget {
  nodeId?: string;
  label: string;
  /** Why this node was chosen. Shown in Runtime before the turn starts. */
  detail: string;
}

/**
 * Bind a Grok turn to one agent on the current graph.
 * Selected agent wins, then a node marked runtime=grok (or labeled Grok),
 * then the first agent. No node is created — the operator applies the Grok
 * profile or selects an agent.
 */
export function resolveGrokTarget(selectedId?: string | null): GrokTarget {
  const state = useGraphStore.getState();
  const selected = selectedId === undefined ? state.selectedNodeId : selectedId;
  const agents = state.graph.nodes.filter((n) => n.kind === "agent");

  const selectedAgent = agents.find((n) => n.id === selected);
  if (selectedAgent) {
    return {
      nodeId: selectedAgent.id,
      label: selectedAgent.data.label,
      detail: "selected agent",
    };
  }

  const marked = agents.find(
    (n) =>
      n.data.runtime === "grok" ||
      /grok/i.test(n.data.label) ||
      /grok/i.test(n.data.model ?? "")
  );
  if (marked) {
    return { nodeId: marked.id, label: marked.data.label, detail: "Grok node on the graph" };
  }

  const first = agents[0];
  if (first) {
    return { nodeId: first.id, label: first.data.label, detail: "first agent" };
  }

  return { label: "Grok", detail: "no agent node on the graph" };
}

/** System text is descriptive. This runtime does not execute graph tools. */
export function grokTurnInput(prompt: string, nodeId?: string): GrokTurnInput[] {
  const graph = useGraphStore.getState().graph;
  const node = nodeId ? graph.nodes.find((n) => n.id === nodeId) : undefined;
  const siblings = graph.nodes
    .filter((n) => n.kind === "agent" && n.id !== nodeId)
    .map((n) => n.data.label);

  const system = [
    "You are one agent node in a local multi-agent graph (Agent OS).",
    node ? `Your node label is "${node.data.label}".` : "No graph node is bound to this turn.",
    siblings.length
      ? `Other agents on the graph: ${siblings.join(", ")}.`
      : "No other agents are on the graph.",
    "This runtime sends a single turn to the xAI Responses API.",
    "It does not execute tools, edit files, or run shell commands. Do not claim that you did.",
    "Answer the operator directly.",
  ].join(" ");

  return [
    { role: "system", content: system },
    { role: "user", content: prompt },
  ];
}
