import type { McpServerConfig } from "../platform/types";

export type { McpServerConfig };

const STORAGE_KEY = "agent-gui.mcp.v1";

export const MCP_PRESETS: McpServerConfig[] = [
  { command: "npx", args: ["-y", "@modelcontextprotocol/server-filesystem", "."] },
  { command: "uvx", args: ["mcp-server-git"] },
  { command: "uvx", args: ["mcp-server-fetch"] },
];

export function loadMcpServers(): McpServerConfig[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return MCP_PRESETS.map((server) => ({ ...server, args: [...server.args] }));
    const value = JSON.parse(raw) as unknown;
    if (!Array.isArray(value)) return MCP_PRESETS.map((server) => ({ ...server, args: [...server.args] }));
    return value.filter((server): server is McpServerConfig =>
      !!server && typeof server === "object"
      && typeof (server as McpServerConfig).command === "string"
      && Array.isArray((server as McpServerConfig).args)
      && (server as McpServerConfig).args.every((arg) => typeof arg === "string")
    );
  } catch {
    return MCP_PRESETS.map((server) => ({ ...server, args: [...server.args] }));
  }
}

export function saveMcpServers(servers: McpServerConfig[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(servers));
}
