import { useState } from "react";
import type { ActivityEvent } from "../store/activityStore";
import { formatStepClipboard, resolveStep } from "./stepDetail";

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through */
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "true");
    area.style.position = "fixed";
    area.style.left = "-9999px";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

function Field({
  label,
  value,
  copied,
  onCopy,
}: {
  label: string;
  value: string;
  copied: boolean;
  onCopy: () => void;
}) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] uppercase tracking-wide text-gray-500">{label}</span>
        <button
          type="button"
          className="h-5 px-1.5 rounded text-[10px] border border-border text-gray-400 hover:text-gray-200"
          onClick={onCopy}
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="max-h-28 overflow-auto whitespace-pre-wrap break-all font-mono text-[10px] text-gray-300 bg-[#0c0e14] border border-border rounded p-1.5">
        {value || "(nothing recorded)"}
      </pre>
    </div>
  );
}

/** Input, output, target node, and session id for one event or graph step. */
export function StepDetailView({ event }: { event: ActivityEvent }) {
  const step = resolveStep(event);
  const [copied, setCopied] = useState<string | null>(null);

  const mark = (key: string) => {
    setCopied(key);
    window.setTimeout(() => setCopied((cur) => (cur === key ? null : cur)), 1200);
  };

  const copy = (key: string, value: string) => {
    void copyText(value).then((ok) => {
      if (ok) mark(key);
    });
  };

  const fields: { key: string; label: string; value: string }[] = [
    { key: "input", label: "Input", value: step.input },
    { key: "output", label: "Output", value: step.output },
    { key: "target", label: "Target node", value: step.targetNodeId ?? "" },
    { key: "session", label: "Session id", value: step.sessionId ?? "" },
  ];

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[10px] uppercase tracking-wide text-gray-500">
            {event.kind} · {event.label}
          </div>
        </div>
        <button
          type="button"
          className="h-5 px-1.5 rounded text-[10px] border border-border text-gray-300 hover:bg-white/5 shrink-0"
          onClick={() => copy("all", formatStepClipboard(event))}
        >
          {copied === "all" ? "Copied" : "Copy all"}
        </button>
      </div>
      {fields.map((field) => (
        <Field
          key={field.key}
          label={field.label}
          value={field.value}
          copied={copied === field.key}
          onCopy={() => copy(field.key, field.value)}
        />
      ))}
    </div>
  );
}
