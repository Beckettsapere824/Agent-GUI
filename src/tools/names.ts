import type { ExecutableTool } from "./types";

/** Map a graph label or model name onto the three tools this kernel runs. */
export function canonicalToolName(raw: string): ExecutableTool | null {
  const s = raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (s === "read_file" || s === "readfile") return "read_file";
  if (s === "write_file" || s === "writefile") return "write_file";
  if (s === "bash" || s === "shell") return "bash";
  return null;
}

export function coerceArgs(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  if (typeof raw === "string" && raw.trim()) {
    try {
      const v = JSON.parse(raw) as unknown;
      if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
    } catch {
      /* not JSON */
    }
  }
  return {};
}

export function argString(args: Record<string, unknown>, key: string): string | undefined {
  const v = args[key];
  if (typeof v === "string") return v;
  return undefined;
}

/** Relative workspace path. Rejects absolute paths and `..`. */
export function safeRelativePath(input: string): string | null {
  const p = input.replace(/\\/g, "/").replace(/^\.\//, "").trim();
  if (!p) return null;
  if (p.startsWith("/") || /^[a-zA-Z]:/.test(p)) return null;
  if (p.includes("\0")) return null;
  const parts = p.split("/");
  if (parts.some((seg) => seg === "" || seg === "." || seg === "..")) return null;
  const lower = p.toLowerCase();
  const base = parts[parts.length - 1]?.toLowerCase() ?? "";
  if (base === ".env" || base.startsWith(".env.")) return null;
  if (lower.includes(".git/") || lower.endsWith(".pem") || base === "id_rsa" || base === "id_ed25519") {
    return null;
  }
  return p;
}
