import { useEffect, useState } from "react";
import { MCP_PRESETS, loadMcpSettings, saveMcpSettings, type McpServerConfig } from "./config";
import { getPlatform } from "../platform";
import type { McpToolInfo } from "../platform/types";
import { requestApproval } from "../agent/approval";
import { useActivityStore } from "../store/activityStore";

interface LogLine {
  at: number;
  text: string;
}

export function McpPanel() {
  const [servers, setServers] = useState<McpServerConfig[]>(() => loadMcpSettings().servers);
  const [selected, setSelected] = useState(MCP_PRESETS[0].id);
  const [tools, setTools] = useState<McpToolInfo[]>([]);
  const [toolName, setToolName] = useState("");
  const [argumentsText, setArgumentsText] = useState("{}");
  const [log, setLog] = useState<LogLine[]>([]);
  const [busy, setBusy] = useState(false);
  const [desktop, setDesktop] = useState(false);
  const server = servers.find((item) => item.id === selected) ?? servers[0];

  useEffect(() => {
    void getPlatform().then((platform) => setDesktop(platform.kind === "tauri"));
  }, []);

  const note = (text: string) => setLog((lines) => [{ at: Date.now(), text }, ...lines].slice(0, 80));
  const persist = (next: McpServerConfig[]) => {
    setServers(next);
    try {
      saveMcpSettings({ servers: next });
    } catch (error) {
      note(error instanceof Error ? error.message : String(error));
    }
  };
  const update = (patch: Partial<McpServerConfig>) => {
    if (!server) return;
    persist(servers.map((item) => item.id === server.id ? { ...item, ...patch } : item));
  };

  const discover = async () => {
    if (!server) return;
    setBusy(true);
    try {
      const platform = await getPlatform();
      if (!platform.mcpListTools) throw new Error("MCP requires the desktop host.");
      const found = await platform.mcpListTools(server.executable, server.args, server.cwd);
      setTools(found);
      setToolName(found[0]?.name ?? "");
      note(`${server.name}: ${found.length} tools`);
      for (const tool of found.slice(0, 4)) note(`${tool.name}: ${tool.description ?? ""}`);
    } catch (error) {
      note(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  const call = async () => {
    if (!server || !toolName) return;
    let args: Record<string, unknown>;
    try {
      const parsed = JSON.parse(argumentsText) as unknown;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("arguments must be a JSON object");
      args = parsed as Record<string, unknown>;
    } catch (error) {
      note(error instanceof Error ? error.message : String(error));
      return;
    }
    const decision = await requestApproval({
      sessionId: `mcp-${Date.now().toString(36)}`,
      source: "mcp",
      summary: `${server.name} / ${toolName}\n${JSON.stringify(args, null, 2)}`,
      allowNote: `Starts ${server.executable} ${server.args.join(" ")} and calls ${toolName}. Approve runs the MCP tool; reject runs nothing.`,
    });
    if (decision !== "approve") {
      note(`MCP call ${decision}`);
      return;
    }
    setBusy(true);
    try {
      const platform = await getPlatform();
      if (!platform.mcpCallTool) throw new Error("MCP requires the desktop host.");
      const result = await platform.mcpCallTool(server.executable, server.args, server.cwd, toolName, args);
      const output = JSON.stringify(result, null, 2);
      note(output.slice(0, 12000));
      useActivityStore.getState().push({
        kind: "tool",
        label: `MCP ${toolName}`,
        detail: server.name,
        step: {
          input: JSON.stringify(args, null, 2),
          output,
          targetNodeId: undefined,
          sessionId: "mcp",
        },
      });
    } catch (error) {
      note(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  const addPreset = (preset: McpServerConfig) => {
    if (servers.some((item) => item.id === preset.id)) {
      setSelected(preset.id);
      return;
    }
    persist([...servers, { ...preset, args: [...preset.args] }]);
    setSelected(preset.id);
  };

  return (
    <section className="w-full h-full flex flex-col text-xs" aria-label="MCP servers">
      <div className="shrink-0 px-3 py-2 border-b border-border bg-[#12151c] space-y-2">
        <div className="flex items-center gap-2">
          <span className="text-teal-300 font-medium">MCP stdio</span>
          <span className={desktop ? "text-emerald-400" : "text-amber-400"}>{desktop ? "desktop host" : "desktop required"}</span>
          <button type="button" className="ml-auto h-6 px-2 rounded border border-border text-gray-400" onClick={() => void discover()} disabled={!server || busy || !desktop}>
            {busy ? "Working…" : "Connect + list tools"}
          </button>
        </div>
        <div className="flex flex-wrap gap-1">
          {MCP_PRESETS.map((preset) => (
            <button key={preset.id} type="button" className="h-6 px-2 rounded border border-border text-gray-400" onClick={() => addPreset(preset)}>
              Add {preset.name}
            </button>
          ))}
        </div>
      </div>
      <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[180px_1fr]">
        <div className="border-b md:border-b-0 md:border-r border-border overflow-y-auto">
          {servers.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`w-full text-left px-3 py-2 border-b border-border/50 ${item.id === selected ? "bg-white/5" : ""}`}
              onClick={() => { setSelected(item.id); setTools([]); setToolName(""); setLog([]); }}
            >
              <div className="text-gray-200">{item.name}</div>
              <div className="text-[10px] text-gray-600 font-mono truncate">{item.executable}</div>
            </button>
          ))}
        </div>
        <div className="min-h-0 overflow-y-auto p-3 space-y-2">
          {server ? (
            <>
              <div className="flex gap-1">
                <input className="flex-1 h-7 bg-[#0c0e14] border border-border rounded px-2 text-[11px]" value={server.name} onChange={(event) => update({ name: event.target.value })} aria-label="MCP server name" />
                <label className="flex items-center gap-1 text-[10px] text-gray-500"><input type="checkbox" checked={server.enabled} onChange={(event) => update({ enabled: event.target.checked })} /> enabled</label>
              </div>
              <input className="w-full h-7 bg-[#0c0e14] border border-border rounded px-2 font-mono text-[11px]" value={server.executable} onChange={(event) => update({ executable: event.target.value })} aria-label="MCP executable" />
              <input className="w-full h-7 bg-[#0c0e14] border border-border rounded px-2 font-mono text-[11px]" value={server.args.join(" ")} onChange={(event) => update({ args: event.target.value.split(" ").filter(Boolean) })} aria-label="MCP arguments" />
              <input className="w-full h-7 bg-[#0c0e14] border border-border rounded px-2 font-mono text-[11px]" value={server.cwd ?? ""} onChange={(event) => update({ cwd: event.target.value || undefined })} placeholder="working directory" aria-label="MCP working directory" />
              <select className="w-full h-7 bg-[#0c0e14] border border-border rounded px-2 text-[11px]" value={toolName} onChange={(event) => setToolName(event.target.value)} aria-label="MCP tool">
                <option value="">Select a tool</option>
                {tools.map((tool) => <option key={tool.name} value={tool.name}>{tool.name}</option>)}
              </select>
              <textarea className="w-full h-20 bg-[#0c0e14] border border-border rounded p-2 font-mono text-[11px]" value={argumentsText} onChange={(event) => setArgumentsText(event.target.value)} aria-label="MCP tool arguments" />
              <button type="button" className="h-7 px-3 rounded bg-teal-500/15 text-teal-200 border border-teal-500/30 disabled:opacity-40" disabled={!toolName || busy || !desktop} onClick={() => void call()}>
                Approve + call tool
              </button>
            </>
          ) : <div className="text-gray-600">Add an MCP server to begin.</div>}
          <div className="space-y-1" aria-live="polite">
            {log.map((line, index) => <pre key={`${line.at}-${index}`} className="whitespace-pre-wrap text-[10px] text-gray-500 border-b border-border/40 pb-1">{line.text}</pre>)}
          </div>
        </div>
      </div>
    </section>
  );
}
