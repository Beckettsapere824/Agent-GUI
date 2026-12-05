import { isHarnessFileName } from "../harness/repoFiles";

/** Where a harness write landed. `repo` is the dev server writing the working tree. */
export type HarnessPersist = "repo" | "cwd" | "memory";

function looksLikeHtml(text: string): boolean {
  const head = text.trimStart().slice(0, 24).toLowerCase();
  return head.startsWith("<!doctype") || head.startsWith("<html");
}

/** Read feature_list.json / progress.md from the Vite dev server, if it is up. */
export async function readRepoHarnessFile(name: string): Promise<string | null> {
  if (!isHarnessFileName(name) || typeof fetch !== "function") return null;
  try {
    const res = await fetch(`/__agent-os/harness/${name}`, { cache: "no-store" });
    if (!res.ok) return null;
    const text = await res.text();
    if (looksLikeHtml(text)) return null;
    return text;
  } catch {
    return null;
  }
}

/** PUT the same file back. False when this page has no dev server (static preview). */
export async function writeRepoHarnessFile(name: string, content: string): Promise<boolean> {
  if (!isHarnessFileName(name) || typeof fetch !== "function") return false;
  try {
    const res = await fetch(`/__agent-os/harness/${name}`, {
      method: "PUT",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: content,
    });
    if (!res.ok) return false;
    const text = await res.text();
    return !looksLikeHtml(text);
  } catch {
    return false;
  }
}
