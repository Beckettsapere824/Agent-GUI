export type InputMode = "keyboard" | "voice";

export interface OpenWindowIntent {
  kind: "open_window";
  target: string;
}

export interface RunScriptedIntent {
  kind: "run_scripted";
  task: string;
}

export interface HandoffIntent {
  kind: "handoff";
  target: string;
  task?: string;
}

export interface ApproveIntent {
  kind: "approve";
  requiresConfirmation: true;
  transcript: string;
}

export interface RejectIntent {
  kind: "reject";
  requiresConfirmation: true;
  transcript: string;
}

export interface StopIntent {
  kind: "stop";
  transcript: string;
}

export interface UpdateProgressIntent {
  kind: "update_progress";
  note: string;
}

export interface DictateIntent {
  kind: "dictate";
  text: string;
}

export type VoiceIntent =
  | OpenWindowIntent
  | RunScriptedIntent
  | HandoffIntent
  | ApproveIntent
  | RejectIntent
  | StopIntent
  | UpdateProgressIntent
  | DictateIntent;

export type IntentBase = {
  transcript: string;
  confidence?: number;
};

export type ConfirmationIntent = ApproveIntent | RejectIntent;

export interface VoiceSettings {
  inputMode: InputMode;
  [key: string]: unknown;
}

export type InsertionFailure =
  | "no-target"
  | "unsupported-target"
  | "readonly"
  | "inert";

export type InsertionResult =
  | {
      ok: true;
      target: "input" | "textarea" | "contenteditable";
      insertedText: string;
    }
  | { ok: false; reason: InsertionFailure };

export type SpeechFailureCode =
  | "unsupported"
  | "denied"
  | "no-network"
  | "no-speech"
  | "audio-capture"
  | "aborted"
  | "not-allowed"
  | "network"
  | "language-not-supported"
  | "recognition-error";

export interface VoiceError {
  code: SpeechFailureCode;
  message: string;
}

export type VoicePhase = "idle" | "requesting" | "listening" | "processing" | "error";

export const VOICE_INTENT_EVENT = "agent-gui:voice-intent";

export function isConfirmationIntent(intent: VoiceIntent): intent is ConfirmationIntent {
  return intent.kind === "approve" || intent.kind === "reject";
}
