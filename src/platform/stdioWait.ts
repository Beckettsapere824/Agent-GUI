import { parseToolCallLine } from "../tools/parseCall";

/**
 * Demo command: print one tool_call, block on one stdin line, print that line.
 * It starts with `echo`, which is already on the shell allowlist.
 * `read -r AGENT_OS_TOOL_RESULT` is the marker the web host uses to hold the
 * synthetic session open until writeStreamStdin.
 */
export const STDIO_TOOL_WAIT_COMMAND =
  `echo '{"type":"tool_call","name":"read_file","arguments":{"path":"Cargo.toml"}}' && read -r AGENT_OS_TOOL_RESULT && printf '%s\\n' "$AGENT_OS_TOOL_RESULT"`;

/** Pull the tool_call JSON out of the wait command. Null when this is not that command. */
export function extractBlockingToolCall(cmd: string): string | null {
  const match = cmd.trim().match(/^echo\s+'(\{.*\})'\s+&&\s+read -r AGENT_OS_TOOL_RESULT\b/);
  if (!match) return null;
  return parseToolCallLine(match[1]) ? match[1] : null;
}

export function stdoutProposesToolCall(lines: string[]): boolean {
  return lines.some((line) => parseToolCallLine(line) != null);
}
