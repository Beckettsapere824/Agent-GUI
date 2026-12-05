/** progress.md Current section. The rest of the file (Recent, older notes) is preserved. */

export interface ProgressCurrent {
  activeFeature: string;
  state: string;
  nextExact: string;
  blockers: string;
}

const FIELDS: { key: keyof ProgressCurrent; label: string }[] = [
  { key: "activeFeature", label: "Active feature" },
  { key: "state", label: "State" },
  { key: "nextExact", label: "Next exact" },
  { key: "blockers", label: "Blockers" },
];

function sectionRange(lines: string[], heading: string): { start: number; end: number } | null {
  const start = lines.findIndex((l) => l.trim() === `## ${heading}`);
  if (start < 0) return null;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i].startsWith("## ")) {
      end = i;
      break;
    }
  }
  return { start, end };
}

function fieldValue(sectionLines: string[], label: string): string {
  const prefix = `- **${label}:**`;
  const line = sectionLines.find((l) => l.startsWith(prefix));
  return line ? line.slice(prefix.length).trim() : "";
}

export function parseProgress(markdown: string): ProgressCurrent {
  const lines = markdown.split(/\r?\n/);
  const range = sectionRange(lines, "Current");
  const body = range ? lines.slice(range.start + 1, range.end) : [];
  return {
    activeFeature: fieldValue(body, "Active feature"),
    state: fieldValue(body, "State"),
    nextExact: fieldValue(body, "Next exact"),
    blockers: fieldValue(body, "Blockers"),
  };
}

function currentBody(current: ProgressCurrent): string[] {
  return ["", ...FIELDS.map((f) => `- **${f.label}:** ${current[f.key]}`), ""];
}

export function patchProgress(markdown: string, current: ProgressCurrent, recentNote?: string): string {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const range = sectionRange(lines, "Current");
  const body = currentBody(current);
  let nextLines: string[];
  if (!range) {
    nextLines = [`## Current`, ...body, "", ...lines];
  } else {
    nextLines = [...lines.slice(0, range.start), `## Current`, ...body, ...lines.slice(range.end)];
  }

  if (recentNote && recentNote.trim()) {
    const stamp = new Date().toISOString().slice(0, 10);
    const block = ["", `### ${stamp}`, "", `- ${recentNote.trim()}`, ""];
    const recent = sectionRange(nextLines, "Recent");
    if (!recent) {
      nextLines = [...nextLines, "", "## Recent", ...block];
    } else {
      nextLines = [...nextLines.slice(0, recent.start + 1), ...block, ...nextLines.slice(recent.start + 1)];
    }
  }

  const text = nextLines.join("\n").replace(/\n{3,}/g, "\n\n");
  return text.endsWith("\n") ? text : `${text}\n`;
}
