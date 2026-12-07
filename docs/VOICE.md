# R4 voice input

R4 adds a browser speech layer without changing the desktop shell, runtime, or palette registry. `src/voice/VoiceBar.tsx` owns the visible controls; `intent.ts`, `speech.ts`, and `useVoiceInput.ts` remain independently testable.

## Integrate

Render `<VoiceBar />` once inside the desktop shell. It owns the input mode and defaults to `keyboard`. The mode is persisted at `agent-gui.settings.v1` as `inputMode`, with existing JSON settings preserved. A legacy `mode: "voice"` value is migrated.

A parent can control the mode and mirror it into its own state:

```tsx
<VoiceBar mode={inputMode} onModeChange={setInputMode} />
```

Listen for commands on the desktop window:

```ts
window.addEventListener("agent-gui:voice-intent", (event) => {
  const intent = (event as CustomEvent<VoiceIntent>).detail;
  // Map intent to the parent-owned actionRegistry here.
});
```

`dictate` is delivered to the hook callback and inserted into the focused editable control. It is not dispatched as a desktop command.

## Intent grammar

Parsing is conservative and supports English and Chinese:

| Intent | Example |
| --- | --- |
| `open_window` | “Open the graph window” / “打开图表面板” |
| `run_scripted` | “Run scripted: test the build” / “运行脚本：检查构建” |
| `handoff` | “Handoff to reviewer: check this diff” |
| `approve` | “Approve” / “批准” |
| `reject` | “Reject” / “拒绝” |
| `stop` | “Stop the current task” / “停止当前任务” |
| `update_progress` | “Update progress: R4 complete” / “更新进度：R4 完成” |
| `dictate` | Any unmatched speech, verbatim |

`approve` and `reject` always carry `requiresConfirmation: true`. Recognition only opens a confirmation panel. The command is emitted after the user selects the explicit confirmation button. Ambiguous speech becomes `dictate` and is never treated as consent.

Dictation inserts only into a focused `input`, `textarea`, or `contenteditable` element. Readonly, disabled, inert, password, and other unsafe text controls are rejected. Inputs receive an `input` event so framework-controlled fields can observe the change.

## Chromium and fallback

The component uses the browser Web Speech API (`SpeechRecognition`, with `webkitSpeechRecognition` as the Chromium fallback). Chromium is the recommended target. Browser recognition commonly sends audio to the browser vendor's speech service and can require network access. Permission is requested by `recognition.start()` only after a pointer-down or keyboard press on **Hold to speak**.

- Release the button or select **Stop** to finish recognition.
- **Stop** cancels the current capture.
- Denied permission, missing microphones, network failures, and unsupported browsers display an inline message.
- Keyboard mode remains available when speech is unavailable.
- The component does not record or persist audio or transcripts.

No speech package or Web Speech type dependency is added; the browser declarations live in `src/voice/speech.ts`.

## Verification

```sh
npx vitest run tests/voice.test.ts
npx tsc --noEmit
```

The focused tests use the Node environment with a small DOM harness for insertion safety. Browser microphone recognition still requires an interactive Chromium check with a real or simulated microphone.
