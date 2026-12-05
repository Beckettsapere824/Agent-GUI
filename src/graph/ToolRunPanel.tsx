import { useEffect, useMemo, useState } from "react";
import { getPlatform } from "../platform";
import { fileBindings } from "../tools/bindings";
import { describeCall } from "../tools/describe";
import { executeToolCall } from "../tools/execute";
import { canonicalToolName } from "../tools/names";
import { publishExecution } from "../tools/publish";
import type { ToolExecution } from "../tools/types";
import { useGraphStore } from "../store/graphStore";
import { useWorkspaceStore } from "../store/workspaceStore";

export function ToolRunPanel({ nodeId }: { nodeId: string }) {
  const graph = useGraphStore((s) => s.graph);
  const node = graph.nodes.find((n) => n.id === nodeId);
  const root = useWorkspaceStore((s) => s.root);
  const [path, setPath] = useState("");
  const [content, setContent] = useState("");
  const [command, setCommand] = useState("cargo check");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ToolExecution | null>(null);

  const tool = node ? canonicalToolName(node.data.label) : null;
  const reads = useMemo(
    () => (node ? fileBindings(graph, node.id, "reads") : []),
    [graph, node]
  );
  const writes = useMemo(
    () => (node ? fileBindings(graph, node.id, "writes") : []),
    [graph, node]
  );

  useEffect(() => {
    const current = useGraphStore.getState().graph.nodes.find((n) => n.id === nodeId);
    if (!current) return;
    const name = canonicalToolName(current.data.label);
    const g = useGraphStore.getState().graph;
    if (name === "read_file") setPath(fileBindings(g, current.id, "reads")[0]?.path ?? "");
    else if (name === "write_file") setPath(fileBindings(g, current.id, "writes")[0]?.path ?? "");
    else setPath("");
    if (name === "bash") setCommand("cargo check");
    if (name === "write_file") {
      setContent('fn main() {\n    println!("hello agent os");\n    // inspector write\n}\n');
    }
    setResult(null);
  }, [nodeId]);

  if (!node) return null;

  const args: Record<string, unknown> =
    tool === "bash"
      ? { command }
      : tool === "write_file"
        ? { path, content }
        : tool === "read_file"
          ? path
            ? { path }
            : {}
          : { path, content, command };

  const preview = describeCall({ name: node.data.label, arguments: args }, graph);

  const run = async () => {
    setBusy(true);
    try {
      const platform = await getPlatform();
      const exec = await executeToolCall(
        { name: node.data.label, arguments: args },
        useGraphStore.getState().graph,
        {
          readTextFile: (p) => platform.readTextFile(p),
          writeTextFile: (p, c) => platform.writeTextFile(p, c),
          runCommand: (cmd, cwd) => platform.runCommand(cmd, cwd),
        },
        root || undefined
      );
      publishExecution(exec, undefined, { name: node.data.label, arguments: args });
      setResult(exec);
    } catch (e) {
      setResult({
        ok: false,
        refused: false,
        tool: node.data.label,
        label: node.data.label,
        message: e instanceof Error ? e.message : String(e),
        output: "",
        activityKind: "error",
        nodeIds: [node.id],
        edgeIds: [],
        effects: [],
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pt-2 border-t border-border space-y-2">
      <div className="text-[10px] uppercase tracking-wide text-gray-500">Run tool</div>
      {!tool && (
        <p className="text-[11px] text-amber-200/90">
          Label "{node.data.label}" is not an executable tool. This kernel runs read_file, write_file, and bash.
        </p>
      )}
      {tool === "read_file" && (
        <>
          <p className="text-[10px] text-gray-500">
            reads edges: {reads.length ? reads.map((b) => `${b.edgeId} ${b.path}`).join(", ") : "none"}
          </p>
          <input
            className="w-full bg-[#0f1115] border border-border rounded px-2 py-1.5 font-mono text-gray-100 outline-none focus:border-accent"
            value={path}
            onChange={(e) => setPath(e.target.value)}
            placeholder="path (blank uses the only reads edge)"
          />
        </>
      )}
      {tool === "write_file" && (
        <>
          <p className="text-[10px] text-gray-500">
            writes edges: {writes.length ? writes.map((b) => `${b.edgeId} ${b.path}`).join(", ") : "none"}
          </p>
          <input
            className="w-full bg-[#0f1115] border border-border rounded px-2 py-1.5 font-mono text-gray-100 outline-none focus:border-accent"
            value={path}
            onChange={(e) => setPath(e.target.value)}
            placeholder="path"
          />
          <textarea
            className="w-full min-h-[72px] bg-[#0f1115] border border-border rounded px-2 py-1.5 font-mono text-gray-100 outline-none focus:border-accent"
            value={content}
            onChange={(e) => setContent(e.target.value)}
          />
        </>
      )}
      {tool === "bash" && (
        <input
          className="w-full bg-[#0f1115] border border-border rounded px-2 py-1.5 font-mono text-gray-100 outline-none focus:border-accent"
          value={command}
          onChange={(e) => setCommand(e.target.value)}
          placeholder="allowlisted command"
        />
      )}
      <p className="text-[11px] text-gray-400">{preview.summary}</p>
      <p className="text-[10px] text-gray-600">{preview.allowNote}</p>
      <button
        className="w-full h-8 rounded bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-40"
        disabled={busy}
        onClick={() => void run()}
      >
        {busy ? "Running…" : "Run tool"}
      </button>
      {result && (
        <pre
          className={`whitespace-pre-wrap font-mono text-[10px] rounded border p-2 max-h-36 overflow-y-auto ${
            result.ok ? "border-emerald-500/30 text-emerald-100/90" : "border-red-500/30 text-red-200/90"
          }`}
        >
          {result.message}
          {result.edgeIds.length ? `\nedges: ${result.edgeIds.join(", ")}` : ""}
        </pre>
      )}
    </div>
  );
}
