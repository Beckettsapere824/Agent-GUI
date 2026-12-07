/**
 * Shell allowlist for this desktop app.
 *
 * The app runs as the logged-in user. This is not a VM quota and not a
 * grok.com dialog limit. The web host checks here. The Tauri host checks the
 * same rules again in `src-tauri/src/allowlist.rs` before it spawns a process.
 * Keep the two copies in sync.
 */

import { STDIO_TOOL_WAIT_COMMAND } from "./stdioWait";

const ALLOWED_PREFIXES = [
  "pwd",
  "echo ",
  "echo",
  "ls",
  "ls ",
  "dir",
  "dir ",
  "cat ",
  "type ",
  "head ",
  "wc ",
  "which ",
  "where ",
  "git status",
  "git log",
  "git diff",
  "git branch",
  "cargo check",
  "cargo test",
  "cargo build",
  "cargo --version",
  "node --version",
  "npm --version",
  "rustc --version",
];

const DENIED: { label: string; re: RegExp }[] = [
  { label: "rm -rf", re: /rm\s+-rf/i },
  { label: "sudo", re: /sudo\b/i },
  { label: "curl piped to a shell", re: /curl\s+.*\|\s*(sh|bash)\b/i },
  { label: "wget piped to a shell", re: /wget\s+.*\|\s*(sh|bash)\b/i },
  { label: "mkfs", re: /mkfs/i },
  { label: "dd if=", re: /dd\s+if=/i },
  { label: "write to /dev", re: />\s*\/dev\//i },
  { label: "chmod 777", re: /chmod\s+777/i },
  { label: "shutdown", re: /shutdown/i },
  { label: "reboot", re: /reboot/i },
];

/** `;`, pipes, backgrounding, substitution, and redirection. */
const SHELL_META = /[\r\n;&|`<>]|\$\(/;
const EXACT_COMMANDS = new Set(["./init.sh", "./audit-harness.sh"]);

export function checkCommand(cmd: string): { ok: true } | { ok: false; reason: string } {
  const c = cmd.trim();
  if (!c) return { ok: false, reason: "empty command" };
  if (c.length > 4000) return { ok: false, reason: "command is too long" };
  for (const rule of DENIED) {
    if (rule.re.test(c)) return { ok: false, reason: `blocked pattern: ${rule.label}` };
  }
  // The stdio tool-call preset chains echo, read, and printf. It is one known command.
  if (c === STDIO_TOOL_WAIT_COMMAND || EXACT_COMMANDS.has(c)) return { ok: true };
  if (SHELL_META.test(c)) {
    return { ok: false, reason: "shell metacharacters are not allowed" };
  }
  if (c === "echo" || c.startsWith("echo ")) return { ok: true };
  const allowed = ALLOWED_PREFIXES.some((p) => c === p.trim() || c.startsWith(p));
  if (!allowed) {
    return {
      ok: false,
      reason: "not on allowlist (pwd, ls, echo, git status/log/diff/branch, cargo check/test/build, ./init.sh, ./audit-harness.sh, version checks)",
    };
  }
  return { ok: true };
}
