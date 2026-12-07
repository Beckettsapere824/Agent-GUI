import { useState } from "react";
import { getPlatform } from "../platform";
import type { McpServerConfig, McpToolInfo } from "../platform/types";
import { MCP_PRESETS, loadMcpServers, saveMcpServers } from "./config";
import { requestApproval } from "../agent/approval";
import { useActivityStore } from "../store/activityStore";

export function McpPanel() {
  const [servers, setServers] = useState<McpServerConfig[]>(loadMcpServers);
  const [selected, setSelected] = useState(0);
  const [tools, setTools] = useState<McpToolInfo[]>([]);
  const [toolName, setToolName] = useState("");
  const [argumentsText, setArgumentsText] = useState("{}");
  const [log, setLog] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const server = servers[selected];

  const update = (next: McpServerConfig[]) => {
    setServers(next);
    saveMcpServers(next);
  };

  const discover = async () => {
    if (!server) return;
    setBusy(true);
    try {
      const platform = await getPlatform();
      if (!platform.mcpListTools) throw new Error("MCP requires the desktop host.");
      const found = await platform.mcpListTools(server);
      setTools(found);
      setToolName(found[0]?.name ?? "");
      setLog([`${found.length} tools discovered.`]);
    } catch (error) {
      setLog([error instanceof Error ? error.message : String(error)]);
    } finally {
      setBusy(false);
    }
  };

  const call = async () => {
    if (!server || !toolName) return;
    let args: Record<string, unknown>;
    try {
      const value = JSON.parse(argumentsText) as unknown;
      if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Tool arguments must be a JSON object.");
      args = value as Record<string, unknown>;
    } catch (error) {
      setLog([error instanceof Error ? error.message : String(error)]);
      return;
    }
    const decision = await requestApproval({
      sessionId: `mcp-${Date.now().toString(36)}`,
      source: "mcp",
      summary: `${server.command} / ${toolName}`,
      allowNote: "Approve starts the configured MCP server and calls this tool. Reject runs nothing.",
    });
    if (decision !== "approve") return;
    setBusy(true);
    try {
      const platform = await getPlatform();
      if (!platform.mcpCallTool) throw new Error("MCP requires the desktop host.");
      const result = await platform.mcpCallTool(server, toolName, args);
      const output = JSON.stringify(result, null, 2);
      setLog([output]);
      useActivityStore.getState().push({
        kind: "tool",
        label: `MCP ${toolName}`,
        detail: server.command,
        step: { input: JSON.stringify(args, null, 2), output, sessionId: "mcp" },
      });
    } catch (error) {
      setLog([error instanceof Error ? error.message : String(error)]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="flex h-full min-w-0 flex-col text-xs" aria-label="MCP servers">
      <header className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2">
        <span className="font-medium text-teal-300">MCP stdio</span>
        <span className="text-gray-500">desktop required</span>
        <button type="button" className="ml-auto h-6 rounded border border-border px-2 text-gray-400" disabled={!server || busy} onClick={() => void discover()}>
          {busy ? "Working…" : "Connect + list tools"}
        </button>
      </header>
      <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto md:grid-cols-[180px_1fr]">
        <div className="border-b border-border md:border-b-0 md:border-r">
          {servers.map((item, index) => (
            <button key={`${item.command}-${index}`} type="button" className={`w-full px-3 py-2 text-left ${index === selected ? "bg-white/5" : ""}`} onClick={() => { setSelected(index); setTools([]); setToolName(""); setLog([]); }}>
              <div className="text-gray-200">{item.command}</div>
              <div className="truncate font-mono text-[10px] text-gray-600">{item.args.join(" ")}</div>
            </button>
          ))}
          <button type="button" className="w-full px-3 py-2 text-left text-teal-300" onClick={() => { update([...servers, { command: "", args: [] }]); setSelected(servers.length); }}>
            Add server
          </button>
        </div>
        <div className="min-w-0 space-y-2 p-3">
          {server ? (
            <>
              <input className="h-7 w-full rounded border border-border bg-[#0c0e14] px-2 font-mono text-[11px]" value={server.command} aria-label="MCP command" onChange={(event) => update(servers.map((item, index) => index === selected ? { ...item, command: event.target.value } : item))} />
              <input className="h-7 w-full rounded border border-border bg-[#0c0e14] px-2 font-mono text-[11px]" value={server.args.join(" ")} aria-label="MCP arguments" onChange={(event) => update(servers.map((item, index) => index === selected ? { ...item, args: event.target.value.split(" ").filter(Boolean) } : item))} />
              <select className="h-7 w-full rounded border border-border bg-[#0c0e14] px-2 text-[11px]" value={toolName} aria-label="MCP tool" onChange={(event) => setToolName(event.target.value)}>
                <option value="">Select a tool</option>
                {tools.map((tool) => <option key={tool.name} value={tool.name}>{tool.name}</option>)}
              </select>
              <textarea className="h-20 w-full rounded border border-border bg-[#0c0e14] p-2 font-mono text-[11px]" value={argumentsText} aria-label="MCP tool arguments" onChange={(event) => setArgumentsText(event.target.value)} />
              <button type="button" className="h-7 rounded border border-teal-500/40 bg-teal-500/15 px-3 text-teal-200 disabled:opacity-40" disabled={!toolName || busy} onClick={() => void call()}>
                Approve + call tool
              </button>
              <button type="button" className="h-7 rounded border border-border px-3 text-gray-400" onClick={() => update(servers.filter((_, index) => index !== selected))}>
                Remove server
              </button>
            </>
          ) : <div className="text-gray-600">Add an MCP server to begin.</div>}
          <div aria-live="polite" className="space-y-1">
            {log.map((line, index) => <pre key={index} className="whitespace-pre-wrap break-words text-[10px] text-gray-500">{line}</pre>)}
          </div>
        </div>
      </div>
    </section>
  );
}
