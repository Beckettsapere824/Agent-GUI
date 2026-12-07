import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { parseVoiceIntent } from "./intent";
import {
  browserLanguage,
  getSpeechRecognitionConstructor,
  isSpeechRecognitionSupported,
  mapSpeechError,
  type BrowserSpeechEvent,
  type BrowserSpeechRecognition,
} from "./speech";
import {
  VOICE_INTENT_EVENT,
  type ConfirmationIntent,
  type InputMode,
  type InsertionResult,
  type VoiceError,
  type VoiceIntent,
  type VoicePhase,
  type VoiceSettings,
} from "./types";

export const VOICE_SETTINGS_KEY = "agent-gui.settings.v1";

export interface VoiceInputOptions {
  mode: InputMode;
  onModeChange?: (mode: InputMode) => void;
  onIntent?: (intent: VoiceIntent) => void;
  getInsertionTarget?: () => HTMLElement | null;
  getConfirmationTarget?: () => EventTarget | null;
  eventTarget?: EventTarget | null;
  storage?: Pick<Storage, "getItem" | "setItem"> | null;
  createRecognizer?: () => BrowserSpeechRecognition | null;
}

export interface VoiceInput {
  mode: InputMode;
  setMode: (mode: InputMode) => void;
  phase: VoicePhase;
  supported: boolean;
  error: VoiceError | null;
  insertionError: string | null;
  interim: string;
  finalTranscript: string;
  pendingConfirmation: ConfirmationIntent | null;
  start: () => void;
  stop: () => void;
  cancel: () => void;
  confirm: () => void;
  dismissConfirmation: () => void;
}

function parseMode(value: unknown): InputMode | null {
  if (value === "keyboard" || value === "voice") return value;
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const mode = (value as { mode?: unknown }).mode;
    if (mode === "keyboard" || mode === "voice") return mode;
  }
  return null;
}

export function migrateVoiceSettings(raw: string | null): VoiceSettings {
  if (!raw) return { inputMode: "keyboard" };

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { inputMode: "keyboard" };
    }
    const settings = parsed as Record<string, unknown>;
    const migratedMode =
      parseMode(settings.inputMode) ?? ("inputMode" in settings ? null : parseMode(settings.mode));
    return { ...settings, inputMode: migratedMode ?? "keyboard" };
  } catch {
    return { inputMode: "keyboard" };
  }
}

export function readVoiceSettings(
  storage: Pick<Storage, "getItem"> | null | undefined = typeof window === "undefined"
    ? null
    : window.localStorage
): InputMode {
  try {
    return migrateVoiceSettings(storage?.getItem(VOICE_SETTINGS_KEY) ?? null).inputMode;
  } catch {
    return "keyboard";
  }
}

export function saveVoiceSettings(
  settings: VoiceSettings,
  storage: Pick<Storage, "setItem"> | null | undefined = typeof window === "undefined"
    ? null
    : window.localStorage
): boolean {
  try {
    storage?.setItem(VOICE_SETTINGS_KEY, JSON.stringify(settings));
    return storage != null;
  } catch {
    return false;
  }
}

export function updateStoredInputMode(
  mode: InputMode,
  storage: Pick<Storage, "getItem" | "setItem"> | null | undefined = typeof window === "undefined"
    ? null
    : window.localStorage
): boolean {
  const current = migrateVoiceSettings(readVoiceSettings(storage));
  return saveVoiceSettings({ ...current, inputMode: mode }, storage);
}

export function getDictationTarget(
  root: Document | HTMLElement | null = typeof document === "undefined" ? null : document
): HTMLElement | null {
  if (!root) return null;
  const active = "activeElement" in root
    ? root.activeElement
    : root instanceof HTMLElement
      ? root.ownerDocument.activeElement
      : null;
  return isDictationTarget(active) ? active : null;
}

export function isDictationTarget(target: EventTarget | null): target is HTMLElement {
  if (!(target instanceof HTMLElement)) return false;
  if (target.matches("input, textarea")) {
    const input = target as HTMLInputElement;
    return !target.hasAttribute("readonly") && !target.hasAttribute("disabled") && input.type !== "password";
  }
  if (!target.isContentEditable) return false;
  if (target.closest("[aria-disabled='true'],[inert],[contenteditable='false']")) return false;
  return target.getAttribute("aria-readonly") !== "true";
}

function isReadonlyTarget(target: HTMLElement): boolean {
  if (target.matches("input, textarea")) {
    return target.hasAttribute("readonly") || target.hasAttribute("disabled") || (target as HTMLInputElement).type === "password";
  }
  if (target.closest("[aria-disabled='true'],[inert],[contenteditable='false']")) return true;
  return target.getAttribute("aria-readonly") === "true";
}

function contentEditableRoot(target: Node): HTMLElement | null {
  let current: Node | null = target;
  while (current) {
    if (current instanceof HTMLElement && current.isContentEditable) return current;
    current = current.parentNode;
  }
  return null;
}

function spacingPrefix(text: string): string {
  if (!text || /^\s/.test(text)) return "";
  return /^[\p{L}\p{N}]/u.test(text) ? " " : "";
}

function insertContentEditable(target: HTMLElement, text: string): string {
  const selection = target.ownerDocument.getSelection();
  const range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
  const withinRoot = range && contentEditableRoot(range.commonAncestorContainer) === target;
  const insertionRange = withinRoot && range ? range : null;
  insertionRange?.deleteContents();

  const node = target.ownerDocument.createTextNode(spacingPrefix(target.textContent ?? "") + text);
  if (insertionRange) {
    insertionRange.insertNode(node);
    insertionRange.setStartAfter(node);
    insertionRange.collapse(true);
    selection?.removeAllRanges();
    selection?.addRange(insertionRange);
  } else {
    target.append(node);
  }

  target.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
  return text;
}

function insertTextControl(target: HTMLInputElement | HTMLTextAreaElement, text: string): string {
  const start = target.selectionStart ?? target.value.length;
  const end = target.selectionEnd ?? start;
  const insertionText = spacingPrefix(target.value.slice(0, start)) + text;
  target.setRangeText(insertionText, start, end, "end");
  target.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: insertionText }));
  return insertionText;
}

export function insertDictation(
  text: string,
  target: HTMLElement | null = getDictationTarget()
): InsertionResult {
  if (!target) return { ok: false, reason: "no-target" };
  if (isReadonlyTarget(target)) return { ok: false, reason: "readonly" };
  if (target.matches("input") && (target as HTMLInputElement).type === "password") {
    return { ok: false, reason: "unsupported-target" };
  }
  if (isReadonlyTarget(target)) return { ok: false, reason: "readonly" };
  if (target.closest("[inert]")) return { ok: false, reason: "inert" };

  if (target.matches("input, textarea")) {
    const control = target as HTMLInputElement | HTMLTextAreaElement;
    if (["email", "number", "password", "search", "tel", "url"].includes(control.type)) {
      return { ok: false, reason: "unsupported-target" };
    }
    return {
      ok: true,
      target: control.tagName === "INPUT" ? "input" : "textarea",
      insertedText: insertTextControl(control, text),
    };
  }

  if (target.isContentEditable) {
    return { ok: true, target: "contenteditable", insertedText: insertContentEditable(target, text) };
  }

  return { ok: false, reason: "unsupported-target" };
}

function customEventTarget(): EventTarget | null {
  if (typeof window === "undefined") return null;
  return window;
}

export function useVoiceInput(options: VoiceInputOptions): VoiceInput {
  const {
    mode,
    onModeChange,
    onIntent,
    getInsertionTarget = getDictationTarget,
    getConfirmationTarget = customEventTarget,
    eventTarget = customEventTarget(),
    storage = typeof window === "undefined" ? null : window.localStorage,
    createRecognizer = () => {
      const Recognition = getSpeechRecognitionConstructor();
      return Recognition ? new Recognition() : null;
    },
  } = options;

  const [phase, setPhase] = useState<VoicePhase>("idle");
  const [error, setError] = useState<VoiceError | null>(null);
  const [interim, setInterim] = useState("");
  const [finalTranscript, setFinalTranscript] = useState("");
  const [pendingConfirmation, setPendingConfirmation] = useState<ConfirmationIntent | null>(null);
  const recognizerRef = useRef<BrowserSpeechRecognition | null>(null);
  const activeRef = useRef(false);
  const targetRef = useRef<HTMLElement | null>(null);
  const finalTextRef = useRef("");
  const [insertionError, setInsertionError] = useState<string | null>(null);

  const supported = useMemo(() => isSpeechRecognitionSupported(), []);

  const detachRecognizer = useCallback(() => {
    const recognizer = recognizerRef.current;
    recognizerRef.current = null;
    if (!recognizer) return;
    recognizer.onstart = null;
    recognizer.onresult = null;
    recognizer.onerror = null;
    recognizer.onend = null;
    try {
      recognizer.abort();
    } catch {
      // A recognizer that never started may reject abort().
    }
  }, []);

  const resetTranscript = useCallback(() => {
    setInterim("");
    setFinalTranscript("");
    finalTextRef.current = "";
    setInsertionError(null);
  }, []);

  const dispatch = useCallback((intent: VoiceIntent) => {
    if (intent.kind === "dictate") {
      const target = getInsertionTarget() ?? targetRef.current;
      if (target && target.isConnected) {
        const result = insertDictation(intent.text, target);
        if (!result.ok) {
          setInsertionError(
            result.reason === "no-target"
              ? "Focus a text field to insert dictation."
              : "Dictation was not inserted because the focused field is read-only, inert, or unsupported."
          );
        }
      } else {
        setInsertionError("Dictation was not inserted because no text field was focused.");
      }
      onIntent?.(intent);
      return;
    }
    const target = getConfirmationTarget() ?? eventTarget;
    target?.dispatchEvent(new CustomEvent<VoiceIntent>(VOICE_INTENT_EVENT, { detail: intent }));
    onIntent?.(intent);
  }, [eventTarget, getConfirmationTarget, getInsertionTarget, onIntent]);

  const handleResult = useCallback((event: BrowserSpeechEvent) => {
    let interimText = "";
    let finalText = "";
    for (let index = event.resultIndex; index < event.results.length; index += 1) {
      const result = event.results[index];
      const spoken = result?.[0]?.transcript ?? "";
      if (!spoken) continue;
      if (result.isFinal) finalText += spoken;
      else interimText += spoken;
    }
    if (finalText) finalTextRef.current += finalText;
    setFinalTranscript(finalTextRef.current);
    setInterim(interimText);
  }, []);

  const stop = useCallback(() => {
    const recognizer = recognizerRef.current;
    if (!recognizer || !activeRef.current) return;
    setPhase("processing");
    try {
      recognizer.stop();
    } catch {
      activeRef.current = false;
      setPhase("idle");
    }
  }, []);

  const cancel = useCallback(() => {
    activeRef.current = false;
    detachRecognizer();
    setPhase("idle");
    setError(null);
    resetTranscript();
  }, [detachRecognizer, resetTranscript]);

  const start = useCallback(() => {
    if (mode !== "voice" || activeRef.current || pendingConfirmation) return;
    if (!supported) {
      setError({ code: "unsupported", message: "Voice input is unavailable in this browser. Use keyboard mode." });
      return;
    }

    resetTranscript();
    setError(null);
    targetRef.current = getInsertionTarget();
    const recognizer = createRecognizer();
    if (!recognizer) {
      setError({ code: "unsupported", message: "Voice input is unavailable in this browser. Use keyboard mode." });
      return;
    }

    recognizerRef.current = recognizer;
    recognizer.lang = browserLanguage();
    recognizer.continuous = false;
    recognizer.interimResults = true;
    recognizer.maxAlternatives = 1;
    recognizer.onstart = () => {
      if (!activeRef.current) return;
      setPhase("listening");
    };
    recognizer.onresult = handleResult;
    recognizer.onerror = (event) => {
      if (!activeRef.current) return;
      activeRef.current = false;
      setError(mapSpeechError(event.error));
      setPhase("error");
      detachRecognizer();
    };
    recognizer.onend = () => {
      if (!activeRef.current) return;
      activeRef.current = false;
      recognizerRef.current = null;
      const transcript = (finalTextRef.current || "").trim();
      setInterim("");
      if (!transcript) {
        setPhase("idle");
        return;
      }
      const intent = parseVoiceIntent(transcript);
      setFinalTranscript(transcript);
      if (intent.kind === "approve" || intent.kind === "reject") {
        setPendingConfirmation(intent);
        setPhase("idle");
        return;
      }
      setPhase("processing");
      dispatch(intent);
      setPhase("idle");
    };

    activeRef.current = true;
    setPhase("requesting");
    try {
      recognizer.start();
    } catch {
      activeRef.current = false;
      detachRecognizer();
      setPhase("error");
      setError({ code: "recognition-error", message: "Speech recognition could not start. Try again or use keyboard mode." });
    }
  }, [createRecognizer, detachRecognizer, dispatch, getInsertionTarget, handleResult, mode, pendingConfirmation, resetTranscript, supported]);

  const setMode = useCallback((nextMode: InputMode) => {
    if (nextMode === "keyboard") cancel();
    updateStoredInputMode(nextMode, storage);
    onModeChange?.(nextMode);
  }, [cancel, onModeChange, storage]);

  const confirm = useCallback(() => {
    if (!pendingConfirmation) return;
    const intent = pendingConfirmation;
    setPendingConfirmation(null);
    dispatch(intent);
  }, [dispatch, pendingConfirmation]);

  const dismissConfirmation = useCallback(() => setPendingConfirmation(null), []);

  useEffect(() => () => {
    activeRef.current = false;
    detachRecognizer();
  }, [detachRecognizer]);

  return {
    mode,
    setMode,
    phase,
    supported,
    error,
    insertionError,
    interim,
    finalTranscript,
    pendingConfirmation,
    start,
    stop,
    cancel,
    confirm,
    dismissConfirmation,
  };
}
