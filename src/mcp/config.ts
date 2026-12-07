export interface McpServerConfig {
  id: string;
  name: string;
  executable: string;
  args: string[];
  cwd?: string;
  enabled: boolean;
}

export interface McpSettings {
  servers: McpServerConfig[];
}

const KEY = "agent-gui.mcp.v1";

export const MCP_PRESETS: McpServerConfig[] = [
  {
    id: "filesystem",
    name: "Filesystem",
    executable: "npx",
    args: ["-y", "@modelcontextprotocol/server-filesystem", "."],
    enabled: false,
  },
  {
    id: "git",
    name: "Git",
    executable: "uvx",
    args: ["mcp-server-git"],
    enabled: false,
  },
  {
    id: "fetch",
    name: "Fetch",
    executable: "uvx",
    args: ["mcp-server-fetch"],
    enabled: false,
  },
];

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export function parseMcpSettings(raw: string): { ok: true; value: McpSettings } | { ok: false; reason: string } {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return { ok: false, reason: "MCP settings are not JSON" };
  }
  if (!record(value) || !Array.isArray(value.servers)) {
    return { ok: false, reason: "MCP settings need a servers array" };
  }
  const seen = new Set<string>();
  for (const item of value.servers) {
    if (!record(item) || typeof item.id !== "string" || !item.id || seen.has(item.id)) {
      return { ok: false, reason: "Each MCP server needs a unique id" };
    }
    seen.add(item.id);
    if (typeof item.name !== "string" || typeof item.executable !== "string" || !item.executable) {
      return { ok: false, reason: `MCP server ${item.id} needs a name and executable` };
    }
    if (!Array.isArray(item.args) || item.args.some((arg) => typeof arg !== "string")) {
      return { ok: false, reason: `MCP server ${item.id} args must be strings` };
    }
    if (item.cwd !== undefined && typeof item.cwd !== "string") {
      return { ok: false, reason: `MCP server ${item.id} cwd must be a string` };
    }
  }
  return { ok: true, value: value as unknown as McpSettings };
}

export function loadMcpSettings(): McpSettings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = parseMcpSettings(raw);
      if (parsed.ok) return parsed.value;
    }
  } catch {
    // Storage is optional; the built-in presets remain available.
  }
  return { servers: MCP_PRESETS.map((server) => ({ ...server, args: [...server.args] })) };
}

export function saveMcpSettings(settings: McpSettings): void {
  const parsed = parseMcpSettings(JSON.stringify(settings));
  if (!parsed.ok) throw new Error(parsed.reason);
  localStorage.setItem(KEY, JSON.stringify(parsed.value));
}
