import type { IntentBase, VoiceIntent } from "./types";

const OPEN_WINDOW = [
  /^(?:open|show|display|switch to|go to|bring up)\s+(?:the\s+)?([\w .-]+?)(?:\s+window|\s+panel)?[.!?]*$/i,
  /^(?:打开|开启|显示|切换到|打开一下)\s*([^，。！？,.!?]+?)(?:窗口|面板)?[。！？]*$/,
];

const RUN_SCRIPTED = [
  /\b(?:run|start|execute)\s+(?:the\s+)?(?:scripted|script|demo)(?:\s+(?:loop|task))?\s*(?:[:,-]\s*)?([\s\S]*)$/i,
  /\b(?:run|start|execute)\s+(?:a\s+)?scripted\s+task\s*(?:[:,-]\s*)?([\s\S]*)$/i,
  /(?:运行|执行|启动|开始)(?:脚本|演示)(?:任务|循环)?\s*[:：,，-]?\s*(.*)$/,
];

const HANDOFF = [
  /\b(?:handoff|hand off|delegate)(?:\s+(?:this|it|the task))?\s+to\s+([\w .-]+?)(?:\s*[:,-]\s*([\s\S]*))?[.!?]*$/i,
  /\b(?:handoff|hand off|delegate)\s+(?:the\s+)?(?:task|work)\s+to\s+([\w .-]+?)(?:\s*[:,-]\s*([\s\S]*))?[.!?]*$/i,
  /(?:交接|交给|移交给|转交|委托给)\s*([^\s，。！？,:：]+)(?:\s*[:：,，-]\s*([\s\S]*))?[。！？]*$/,
];

const UPDATE_PROGRESS = [
  /\b(?:update|write|add to|record in)\s+(?:the\s+)?(?:progress|progress doc|progress file)\s*(?:[:,-]\s*|\s+)([\s\S]*)$/i,
  /(?:更新|写入|记录到|添加到)(?:进度|进度文档|进展)(?:文件)?\s*[:：,，-]?\s*(.*)$/,
];

const APPROVE = [
  /^(?:please\s+)?approve(?:\s+(?:this|it|the\s+(?:change|action|tool call|handoff)))?[.!?]*$/i,
  /^(?:yes\s*,?\s*)?(?:approve|accept|confirm)(?:\s+(?:this|it))?[.!?]*$/i,
  /^(?:批准|同意|确认|通过)(?:这个|此项|这次|操作|更改|工具调用|交接)?[。！？]*$/,
];

const REJECT = [
  /^(?:please\s+)?reject(?:\s+(?:this|it|the\s+(?:change|action|tool call|handoff)))?[.!?]*$/i,
  /^(?:no\s*,?\s*)?(?:reject|decline|deny)(?:\s+(?:this|it))?[.!?]*$/i,
  /^(?:拒绝|否决|不同意|不通过)(?:这个|此项|这次|操作|更改|工具调用|交接)?[。！？]*$/,
  /^(?:请)?(?:拒绝|否决)(?:这个|此项|这次|该)?(?:操作|更改|工具调用|交接|批准)?[。！？]*$/,
];

const STOP = [
  /^(?:please\s+)?stop(?:\s+(?:the\s+)?(?:current\s+)?(?:task|loop|run|session|handoff|action))?[.!?]*$/i,
  /^(?:cancel|abort)(?:\s+(?:the\s+)?(?:current\s+)?(?:task|loop|run|session|handoff|action))?[.!?]*$/i,
  /^(?:停止|中止|终止|取消)(?:当前)?(?:任务|循环|运行|会话|交接|操作)?[。！？]*$/,
];

function match(patterns: RegExp[], text: string): RegExpMatchArray | null {
  for (const pattern of patterns) {
    const result = text.match(pattern);
    if (result) return result;
  }
  return null;
}

function cleanPayload(value: string | undefined): string {
  return (value ?? "")
    .replace(/^[\s:：,，-]+|[\s:：,，-]+$/g, "")
    .trim();
}

function optionalPayload(base: IntentBase, value: string | undefined): IntentBase {
  const payload = cleanPayload(value);
  return payload ? { ...base, confidence: base.confidence } : base;
}

export function parseVoiceIntent(input: string): VoiceIntent {
  const transcript = input.trim();
  const base: IntentBase = { transcript };

  if (!transcript) return { kind: "dictate", text: "" };

  const approve = match(APPROVE, transcript);
  if (approve) return { kind: "approve", ...base, requiresConfirmation: true };

  const reject = match(REJECT, transcript);
  if (reject) return { kind: "reject", ...base, requiresConfirmation: true };

  const stop = match(STOP, transcript);
  if (stop) return { kind: "stop", ...base };

  const open = match(OPEN_WINDOW, transcript);
  if (open) {
    const target = cleanPayload(open[1]);
    if (target) return { kind: "open_window", ...base, target };
  }

  const run = match(RUN_SCRIPTED, transcript);
  if (run) {
    const task = cleanPayload(run[1]);
    if (task) return { kind: "run_scripted", ...base, task };
  }

  const handoff = match(HANDOFF, transcript);
  if (handoff) {
    const target = cleanPayload(handoff[1]);
    if (target) {
      return {
        kind: "handoff",
        ...base,
        ...optionalPayload(base, handoff[2]),
        target,
      };
    }
  }

  const progress = match(UPDATE_PROGRESS, transcript);
  if (progress) {
    const note = cleanPayload(progress[1]);
    if (note) return { kind: "update_progress", ...base, note };
  }

  return { kind: "dictate", ...base, text: transcript };
}
