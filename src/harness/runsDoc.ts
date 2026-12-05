/** Prepend one runs.md entry. Same bullet labels this repo already uses. */

export interface RunEntry {
  date: string;
  title: string;
  feature: string;
  outcome: string;
  advanced: string;
  quality: string;
  notes: string;
}

function oneLine(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

export function prependRunEntry(markdown: string, entry: RunEntry): string {
  const newline = markdown.includes("\r\n") ? "\r\n" : "\n";
  const block = [
    `### ${entry.date} — ${oneLine(entry.title)}`,
    `- **Feature:** ${oneLine(entry.feature)}`,
    `- **Outcome:** ${oneLine(entry.outcome)}`,
    `- **What advanced:** ${oneLine(entry.advanced)}`,
    `- **Handoff quality:** ${oneLine(entry.quality)}`,
    `- **Notes:** ${oneLine(entry.notes)}`,
    "",
  ].join(newline);
  const marker = `${newline}---${newline}`;
  const at = markdown.indexOf(marker);
  if (at < 0) {
    return `${markdown.replace(/\s*$/, "")}${newline}${newline}---${newline}${newline}${block}`;
  }
  const insertAt = at + marker.length;
  const rest = markdown.slice(insertAt).replace(/^(?:\r?\n)+/, "");
  return `${markdown.slice(0, insertAt)}${newline}${block}${rest}`;
}
