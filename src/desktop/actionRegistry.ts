import { decideApproval } from "../agent/approval";
import { useHarnessTaskStore } from "../store/harnessTaskStore";
import { useSessionStore } from "../store/sessionStore";
import { openAppById } from "./shortcuts";

const loadCursorAttach = () => import("../runtime/CursorAttach");

async function openCursorAttach(): Promise<void> {
  openAppById("runtime");
  const { focusCursorAttach: focusAttach } = await loadCursorAttach();
  window.setTimeout(() => focusAttach(), 0);
}

export interface RegisteredAction {
  id: string;
  group: string;
  label: string;
  hint?: string;
  keywords?: string[];
  /** Returns whether a listener accepted the event, when the action dispatches one. */
  run: (detail?: unknown) => void | boolean | Promise<void | boolean>;
}

export interface HandoffActionDetail {
  target?: string;
  task?: string;
  summary?: string;
  toNodeId?: string;
}

function handoffDetail(detail: unknown): HandoffActionDetail {
  if (!detail || typeof detail !== "object") return {};
  const value = detail as Record<string, unknown>;
  return {
    target: typeof value.target === "string" ? value.target : undefined,
    task: typeof value.task === "string" ? value.task : undefined,
    summary: typeof value.summary === "string" ? value.summary : undefined,
    toNodeId: typeof value.toNodeId === "string" ? value.toNodeId : undefined,
  };
}

const actions: RegisteredAction[] = [];

export function registerAction(action: RegisteredAction): () => void {
  const index = actions.findIndex((item) => item.id === action.id);
  if (index >= 0) actions[index] = action;
  else actions.push(action);
  return () => {
    const current = actions.findIndex((item) => item.id === action.id);
    if (current >= 0) actions.splice(current, 1);
  };
}

export function unregisterAction(id: string): void {
  const index = actions.findIndex((item) => item.id === id);
  if (index >= 0) actions.splice(index, 1);
}

export function getRegisteredActions(): readonly RegisteredAction[] {
  return [...actions];
}

export function dispatchActionEvent(name: string, detail?: unknown): boolean {
  if (typeof window === "undefined") return false;
  return window.dispatchEvent(new CustomEvent(name, { detail }));
}

export function dispatchHarnessCommand(command: "init" | "audit", cwd?: string): boolean {
  return dispatchActionEvent("agent-gui:run-command", { command, cwd });
}

export function dispatchApprovalDecision(decision: "approve" | "reject"): boolean {
  const accepted = dispatchActionEvent("agent-gui:approval", { decision });
  decideApproval(decision);
  return accepted;
}

export function dispatchCursorAttach(): boolean {
  const accepted = dispatchActionEvent("agent-gui:cursor-attach");
  void openCursorAttach().catch(() => undefined);
  return accepted;
}

export function dispatchHandoff(detail?: HandoffActionDetail): void {
  openAppById("runtime");
  useSessionStore.getState().startHandoff({
    summary: detail?.summary ?? detail?.task,
    toNodeId: detail?.toNodeId ?? detail?.target,
  });
}

export function runRegisteredAction(id: string, detail?: unknown): boolean {
  const action = actions.find((item) => item.id === id);
  if (!action) return false;
  void action.run(detail);
  return true;
}

function newHarnessFeature(): void {
  openAppById("harness");
  window.setTimeout(() => dispatchActionEvent("agent-gui:new-feature"), 0);
}

let harnessActionsRegistered = false;

/** Idempotent registration for palette startup and voice integrations. */
export function ensureHarnessActions(): void {
  if (harnessActionsRegistered) return;
  harnessActionsRegistered = true;
  registerAction({
    id: "harness-new-feature",
    group: "Harness",
    label: "New harness feature",
    hint: "Open the feature editor",
    keywords: ["harness", "feature", "add", "new"],
    run: newHarnessFeature,
  });
  registerAction({
    id: "harness-reload",
    group: "Harness",
    label: "Reload harness files",
    hint: "Check for external changes",
    keywords: ["harness", "reload", "disk", "external"],
    run: () => {
      openAppById("harness");
      return useHarnessTaskStore.getState().checkExternalChange();
    },
  });
  registerAction({
    id: "harness-init",
    group: "Harness",
    label: "Initialize harness",
    hint: "Runs init through the host",
    keywords: ["harness", "init", "initialize"],
    run: () => dispatchHarnessCommand("init"),
  });
  registerAction({
    id: "harness-audit",
    group: "Harness",
    label: "Audit harness",
    hint: "Runs audit through the host",
    keywords: ["harness", "audit", "check"],
    run: () => dispatchHarnessCommand("audit"),
  });
  registerAction({
    id: "harness-handoff",
    group: "Agents",
    label: "Start handoff",
    hint: "Pass the active task to another agent",
    keywords: ["handoff", "agent", "delegate", "task"],
    run: (detail) => dispatchHandoff(handoffDetail(detail)),
  });
  registerAction({
    id: "approval-approve",
    group: "Approvals",
    label: "Approve pending action",
    keywords: ["approve", "approval", "allow"],
    run: () => dispatchApprovalDecision("approve"),
  });
  registerAction({
    id: "approval-reject",
    group: "Approvals",
    label: "Reject pending action",
    keywords: ["reject", "approval", "deny"],
    run: () => dispatchApprovalDecision("reject"),
  });
  registerAction({
    id: "cursor-attach",
    group: "Attach",
    label: "Attach Cursor",
    hint: "Connect through the desktop host",
    keywords: ["cursor", "attach", "agent"],
    run: () => dispatchCursorAttach(),
  });
  registerAction({
    id: "session-stop",
    group: "Runtime",
    label: "Stop active session",
    keywords: ["stop", "session", "runtime", "cancel"],
    run: () => useSessionStore.getState().stopActive(),
  });
}
