import type { SpeechFailureCode, VoiceError } from "./types";

export interface BrowserSpeechAlternative {
  readonly transcript: string;
  readonly confidence: number;
}

export interface BrowserSpeechResult {
  readonly isFinal: boolean;
  readonly length: number;
  item(index: number): BrowserSpeechAlternative;
  [index: number]: BrowserSpeechAlternative;
}

export interface BrowserSpeechResultList {
  readonly length: number;
  item(index: number): BrowserSpeechResult;
  [index: number]: BrowserSpeechResult;
}

export interface BrowserSpeechEvent extends Event {
  readonly resultIndex: number;
  readonly results: BrowserSpeechResultList;
}

export interface BrowserSpeechErrorEvent extends Event {
  readonly error: string;
  readonly message: string;
}

export interface BrowserSpeechRecognition extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: ((event: Event) => void) | null;
  onresult: ((event: BrowserSpeechEvent) => void) | null;
  onerror: ((event: BrowserSpeechErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

export interface BrowserSpeechRecognitionConstructor {
  new (): BrowserSpeechRecognition;
}

export type BrowserSpeechWindow = Window & {
  SpeechRecognition?: BrowserSpeechRecognitionConstructor;
  webkitSpeechRecognition?: BrowserSpeechRecognitionConstructor;
};

export function getSpeechRecognitionConstructor(): BrowserSpeechRecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const speechWindow = window as BrowserSpeechWindow;
  return speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition ?? null;
}

export function isSpeechRecognitionSupported(): boolean {
  return getSpeechRecognitionConstructor() !== null;
}

export function browserLanguage(): string {
  if (typeof navigator === "undefined") return "en-US";
  return navigator.language || "en-US";
}

export function mapSpeechError(error: string): VoiceError {
  const normalized = error.trim().toLowerCase().replace(/[_\s-]+/g, "-");
  let code: SpeechFailureCode;

  switch (normalized) {
    case "not-allowed":
    case "service-not-allowed":
    case "denied":
      code = "denied";
      break;
    case "network":
    case "network-timeout":
      code = "no-network";
      break;
    case "no-speech":
      code = "no-speech";
      break;
    case "audio-capture":
      code = "audio-capture";
      break;
    case "aborted":
      code = "aborted";
      break;
    case "language-not-supported":
      code = "language-not-supported";
      break;
    default:
      code = "recognition-error";
  }

  const messages: Record<SpeechFailureCode, string> = {
    unsupported: "Voice input is unavailable in this browser. Use keyboard mode.",
    denied: "Microphone access was denied. Allow microphone access or use keyboard mode.",
    "no-network": "Speech recognition needs a network connection. Check the connection or use keyboard mode.",
    "no-speech": "No speech was detected. Hold the button and try again.",
    "audio-capture": "No microphone was available. Check the input device or use keyboard mode.",
    aborted: "Voice input stopped.",
    "not-allowed": "Microphone access was blocked. Use keyboard mode.",
    network: "The speech service could not be reached. Use keyboard mode.",
    "language-not-supported": "This speech recognition language is unavailable. Use keyboard mode.",
    "recognition-error": "Speech recognition failed. Use keyboard mode.",
  };

  return { code, message: messages[code] };
}
