import type { DomainGraph, HarnessModel } from "./types";

/**
 * Multi-agent sketch: Grok is one runtime beside a local observe agent.
 * Applying this profile replaces the graph and harness. It does not call the API.
 */
export const grokProfileGraph: DomainGraph = {
  nodes: [
    {
      id: "grok-1",
      kind: "agent",
      x: 80,
      y: 70,
      data: {
        label: "Grok",
        status: "idle",
        model: "console.x.ai",
        runtime: "grok",
      },
    },
    {
      id: "agent-1",
      kind: "agent",
      x: 80,
      y: 280,
      data: {
        label: "Local Agent",
        status: "idle",
        model: "observe",
        runtime: "observe",
      },
    },
    {
      id: "skill-1",
      kind: "skill",
      x: 460,
      y: 70,
      data: {
        label: "grok-turn",
        description: "One xAI Responses API turn. Does not run graph tools.",
      },
    },
    {
      id: "skill-2",
      kind: "skill",
      x: 460,
      y: 280,
      data: {
        label: "session-attach",
        description: "Demo, file-tail, or stdio. No Grok API call.",
      },
    },
  ],
  edges: [
    { id: "e-grok-skill", source: "grok-1", target: "skill-1", kind: "uses" },
    { id: "e-local-skill", source: "agent-1", target: "skill-2", kind: "uses" },
  ],
};

export const grokProfileHarness: HarnessModel = {
  rootId: "root",
  nodes: {
    root: {
      id: "root",
      kind: "root",
      name: "agent-os",
      path: "/",
      file: "HARNESS.md",
      summary:
        "Two agents share this project.\n\nGrok is one named runtime (xAI Responses API, optional key).\nLocal Agent is observed through demo, file-tail, or stdio.\nNeither runtime executes the other's tools.",
      children: ["r-grok", "r-local"],
    },
    "r-grok": {
      id: "r-grok",
      kind: "route",
      name: "grok/",
      path: "grok/",
      file: "HARNESS.md",
      summary:
        "Grok node. The model id comes from the Grok console. A missing XAI_API_KEY skips the network call.",
      children: ["g-turn"],
    },
    "r-local": {
      id: "r-local",
      kind: "route",
      name: "local/",
      path: "local/",
      file: "HARNESS.md",
      summary: "Observe an external process or the built-in demo. No API key.",
      children: ["g-local"],
    },
    "g-turn": {
      id: "g-turn",
      kind: "skill",
      name: "grok-turn",
      path: "grok/turn/",
      file: "SKILL.md",
      summary:
        "---\nname: grok-turn\ndescription: Single Responses API turn bound to the Grok graph node\n---\n\n# Grok turn\n\n- Endpoint: POST https://api.x.ai/v1/responses\n- Auth: XAI_API_KEY, optional at launch\n- Does not edit files or run shell\n- Model id is entered by the operator. This profile does not pin one.",
    },
    "g-local": {
      id: "g-local",
      kind: "leaf",
      name: "session-attach",
      path: "local/attach/",
      file: "HARNESS.md",
      summary: "demo, file-tail, and stdio transports. Events light graph nodes. No xAI traffic.",
    },
  },
};
