import { useEffect, useState } from "react";
import { useVoiceInput, readVoiceSettings, updateStoredInputMode } from "./useVoiceInput";
import type { InputMode } from "./types";

export interface VoiceBarProps {
  mode?: InputMode;
  onModeChange?: (mode: InputMode) => void;
  className?: string;
}

function statusText(phase: string): string {
  switch (phase) {
    case "requesting":
      return "Waiting for microphone permission…";
    case "listening":
      return "Listening… release when finished";
    case "processing":
      return "Finishing…";
    default:
      return "Hold to speak";
  }
}

export function VoiceBar({ mode, onModeChange, className = "" }: VoiceBarProps) {
  const [uncontrolledMode, setUncontrolledMode] = useState<InputMode>(() => readVoiceSettings());
  const currentMode = mode ?? uncontrolledMode;

  useEffect(() => {
    updateStoredInputMode(currentMode);
  }, [currentMode]);

  const voice = useVoiceInput({ mode: currentMode, onModeChange });

  const changeMode = (nextMode: InputMode) => {
    setUncontrolledMode(nextMode);
    voice.setMode(nextMode);
    onModeChange?.(nextMode);
  };

  const listening = voice.phase === "listening" || voice.phase === "requesting";

  return (
    <section
      aria-label="Voice input"
      data-input-mode={currentMode}
      className={`rounded-xl border border-gray-700 bg-[#11151c] p-3 text-gray-200 shadow-xl ${className}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Input mode" className="flex rounded-lg bg-black/25 p-1">
          {(["keyboard", "voice"] as const).map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={currentMode === option}
              onClick={() => changeMode(option)}
              className={`rounded-md px-3 py-1.5 text-xs capitalize ${
                currentMode === option ? "bg-blue-600 text-white" : "text-gray-400 hover:text-white"
              }`}
            >
              {option}
            </button>
          ))}
        </div>

        {currentMode === "voice" && (
          <>
            <button
              type="button"
              disabled={listening || voice.pendingConfirmation !== null}
              className={`rounded-lg px-3 py-2 text-sm font-medium touch-none select-none ${
                listening ? "bg-red-600 text-white" : "bg-blue-600 text-white hover:bg-blue-500"
              } disabled:opacity-50`}
              onPointerDown={(event) => {
                if (event.button !== 0) return;
                event.preventDefault();
                event.currentTarget.setPointerCapture(event.pointerId);
                voice.start();
              }}
              onPointerUp={(event) => {
                event.preventDefault();
                voice.stop();
              }}
              onPointerCancel={() => voice.cancel()}
              onLostPointerCapture={() => {
                if (voice.phase === "requesting" || voice.phase === "listening") voice.cancel();
              }}
              onKeyDown={(event) => {
                if ((event.key === " " || event.key === "Enter") && !event.repeat) {
                  event.preventDefault();
                  voice.start();
                }
              }}
              onKeyUp={(event) => {
                if (event.key === " " || event.key === "Enter") {
                  event.preventDefault();
                  voice.stop();
                }
              }}
              onBlur={() => voice.stop()}
              aria-label={listening ? "Release to stop listening" : "Hold to speak"}
            >
              {listening ? "Release to stop" : "Hold to speak"}
            </button>
            <button
              type="button"
              onClick={() => voice.cancel()}
              disabled={voice.phase === "idle" && !voice.finalTranscript}
              className="rounded-lg border border-gray-700 px-3 py-2 text-sm text-gray-300 hover:bg-white/5 disabled:opacity-40"
            >
              Stop
            </button>
          </>
        )}
      </div>

      {currentMode === "voice" && (
        <div className="mt-3 space-y-2 text-sm" aria-live="polite">
          {!voice.supported && (
            <p className="rounded-lg bg-amber-950/40 p-2 text-amber-200">
              Voice input is unavailable in this browser. Chromium with Web Speech support is recommended. Keyboard mode remains available.
            </p>
          )}

          {(voice.interim || voice.finalTranscript) && (
            <div className="rounded-lg bg-black/25 p-2">
              {voice.interim && <p className="text-gray-400">Interim: {voice.interim}</p>}
              {voice.finalTranscript && <p className="text-white">Final: {voice.finalTranscript}</p>}
            </div>
          )}

          {voice.phase !== "idle" && <p className="text-xs text-gray-400">{statusText(voice.phase)}</p>}

          {voice.error && (
            <p role="alert" className="rounded-lg bg-red-950/40 p-2 text-red-200">
              {voice.error.message}
            </p>
          )}

          {voice.insertionError && (
            <p role="alert" className="rounded-lg bg-amber-950/40 p-2 text-amber-200">
              {voice.insertionError}
            </p>
          )}

          {voice.pendingConfirmation && (
            <div role="alertdialog" aria-label="Confirm voice command" className="rounded-lg border border-amber-600/60 bg-amber-950/30 p-3">
              <p className="font-medium text-amber-100">
                {voice.pendingConfirmation.kind === "approve" ? "Approve this action?" : "Reject this action?"}
              </p>
              <p className="mt-1 text-xs text-amber-200/80">Heard: “{voice.pendingConfirmation.transcript}”</p>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => voice.confirm()}
                  className="rounded-md bg-amber-600 px-3 py-1.5 text-xs font-medium text-black hover:bg-amber-500"
                >
                  Confirm {voice.pendingConfirmation.kind}
                </button>
                <button
                  type="button"
                  onClick={() => voice.dismissConfirmation()}
                  className="rounded-md border border-amber-700 px-3 py-1.5 text-xs text-amber-100 hover:bg-white/5"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
