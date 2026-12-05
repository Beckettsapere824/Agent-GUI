/**
 * File watch modes.
 *
 * Web (`npm run dev` and `vite preview`) polls file metadata on a timer.
 * The desktop shell asks the OS via the `notify` crate (`watch_path_native`)
 * and emits `agent-os://fs-event`. If that command fails, or a later event
 * kind starts with `error`, the desktop shell drops the native watch and
 * uses the same poll. File-tail reads the file once before watching, so the
 * native path does not have to emit a synthetic first event.
 */

export type NativeWatchDecision = "event" | "fallback" | "ignore";

export function classifyNativeWatchKind(kind: string): NativeWatchDecision {
  if (kind.startsWith("error")) return "fallback";
  if (kind === "create" || kind === "modify" || kind === "remove" || kind === "unknown") {
    return "event";
  }
  return "ignore";
}

export function nativeWatchEventKind(
  kind: string
): "create" | "modify" | "remove" | "unknown" | null {
  if (classifyNativeWatchKind(kind) !== "event") return null;
  if (kind === "create" || kind === "modify" || kind === "remove") return kind;
  return "unknown";
}
