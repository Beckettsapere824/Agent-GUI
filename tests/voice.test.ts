import { afterEach, describe, expect, it } from "vitest";
import { parseVoiceIntent } from "../src/voice/intent";
import { mapSpeechError } from "../src/voice/speech";
import {
  getDictationTarget,
  insertDictation,
  isDictationTarget,
  migrateVoiceSettings,
  readVoiceSettings,
  updateStoredInputMode,
  VOICE_SETTINGS_KEY,
} from "../src/voice/useVoiceInput";

class TestElement extends EventTarget {
  tagName: string;
  value = "";
  type = "text";
  textContent = "";
  parentElement: TestElement | null = null;
  ownerDocument = { getSelection: () => null };
  isConnected = true;
  isContentEditable = false;
  disabled = false;
  selectionStart: number | null = 0;
  selectionEnd: number | null = 0;
  private attributes = new Map<string, string>();

  constructor(tagName: string) {
    super();
    this.tagName = tagName.toUpperCase();
  }

  setAttribute(name: string, value: string) {
    this.attributes.set(name, value);
  }

  hasAttribute(name: string) {
    return this.attributes.has(name);
  }

  getAttribute(name: string) {
    return this.attributes.get(name) ?? null;
  }

  matches(selectors: string) {
    return selectors.split(",").some((selector) => selector.trim().toLowerCase() === this.tagName.toLowerCase());
  }

  closest(selectors: string): TestElement | null {
  if (selectors === "[inert]") {
    if (this.hasAttribute("inert")) return this;
    return this.parentElement?.closest(selectors) ?? null;
  }
  let current: TestElement | null = this;
  while (current) {
    for (const selector of selectors.split(",")) {
      const trimmed = selector.trim().toLowerCase();
      if (trimmed === "[inert]" && current.hasAttribute("inert")) return current;
      const attribute = trimmed.match(/^([a-z-]+)(?:=|$)/)?.[1];
        if (attribute && current.attributes.has(attribute)) return current;
        if (current.tagName.toLowerCase() === trimmed) return current;
      }
      current = current.parentElement;
    }
    return null;
  }

  focus() {
    testDocument.activeElement = this;
  }

  setSelectionRange(start: number, end: number) {
    this.selectionStart = start;
    this.selectionEnd = end;
  }

  setRangeText(text: string, start: number, end: number) {
    this.value = this.value.slice(0, start) + text + this.value.slice(end);
    this.selectionStart = start + text.length;
    this.selectionEnd = this.selectionStart;
  }
}

const testDocument = {
  activeElement: null as TestElement | null,
  body: new TestElement("body"),
  createElement: (tagName: string) => new TestElement(tagName),
};

Object.assign(globalThis, {
  HTMLElement: TestElement,
  document: testDocument,
  InputEvent: class extends Event {
    data: string | null;
    constructor(type: string, init: InputEventInit = {}) {
      super(type, init);
      this.data = init.data ?? null;
    }
  },
});

afterEach(() => {
  testDocument.activeElement = null;
});

describe("voice intent parsing", () => {
  it.each([
    ["Open the graph window", "open_window"],
    ["show runtime panel", "open_window"],
    ["运行脚本检查测试", "run_scripted"],
    ["handoff to reviewer: check this diff", "handoff"],
    ["update progress - R4 voice input ready", "update_progress"],
    ["stop the current task", "stop"],
  ] as const)("parses %s as %s", (speech, kind) => {
    expect(parseVoiceIntent(speech).kind).toBe(kind);
  });

  it("requires explicit confirmation for spoken approval and rejection", () => {
    expect(parseVoiceIntent("approve")).toEqual({
      kind: "approve",
      transcript: "approve",
      requiresConfirmation: true,
    });
    expect(parseVoiceIntent("拒绝这个操作")).toEqual({
      kind: "reject",
      transcript: "拒绝这个操作",
      requiresConfirmation: true,
    });
  });

  it("turns ambiguous and unknown speech into dictation", () => {
    expect(parseVoiceIntent("yes please do the thing").kind).toBe("dictate");
    expect(parseVoiceIntent("I approve of this plan").kind).toBe("dictate");
    expect(parseVoiceIntent("maybe open something")).toEqual({
      kind: "dictate",
      transcript: "maybe open something",
      text: "maybe open something",
    });
  });
});

describe("voice settings migration", () => {
  it("defaults absent, malformed, and invalid settings to keyboard", () => {
    expect(migrateVoiceSettings(null)).toEqual({ inputMode: "keyboard" });
    expect(migrateVoiceSettings("{")).toEqual({ inputMode: "keyboard" });
    expect(migrateVoiceSettings("[]")).toEqual({ inputMode: "keyboard" });
    expect(migrateVoiceSettings('{"inputMode":"invalid","mode":"voice"}')).toEqual({
      inputMode: "keyboard",
      mode: "voice",
    });
  });

  it("preserves existing settings and migrates the older mode field", () => {
    expect(migrateVoiceSettings('{"mode":"voice","theme":"dark"}')).toEqual({
      mode: "voice",
      theme: "dark",
      inputMode: "voice",
    });
  });

  it("persists a changed mode under the shared settings key", () => {
    const persisted = { theme: "dark" };
    const getItem = (key: string) => key === VOICE_SETTINGS_KEY ? JSON.stringify(persisted) : null;
    const setItem = (key: string, value: string) => {
      Object.assign(persisted, JSON.parse(value));
    };
    updateStoredInputMode("voice", { getItem, setItem });
    expect(readVoiceSettings({ getItem })).toBe("voice");
    expect(JSON.parse(getItem(VOICE_SETTINGS_KEY) ?? "{}")).toEqual({
      theme: "dark",
      inputMode: "voice",
    });
  });
});

describe("dictation insertion safety", () => {
  it("inserts only into a focused textarea", () => {
    const target = testDocument.createElement("textarea");
    target.focus();
    target.value = "Hello";
    target.setSelectionRange(5, 5);

    expect(getDictationTarget()).toBe(target);
    expect(insertDictation("world")).toEqual({ ok: true, target: "textarea", insertedText: " world" });
    expect(target.value).toBe("Hello world");
  });

  it("rejects a body, button, readonly input, password input, and inert field", () => {
    const body = testDocument.body;
    const button = testDocument.createElement("button");
    const readonly = testDocument.createElement("input");
    readonly.setAttribute("readonly", "");
    const password = testDocument.createElement("input");
    password.type = "password";
    const inert = testDocument.createElement("div");
    const inertParent = testDocument.createElement("div");
    inertParent.setAttribute("inert", "");
    inert.isContentEditable = true;
    inert.parentElement = inertParent;

    expect(insertDictation("text", body as unknown as HTMLElement)).toEqual({ ok: false, reason: "unsupported-target" });
    expect(insertDictation("text", button as unknown as HTMLElement)).toEqual({ ok: false, reason: "unsupported-target" });
    expect(insertDictation("text", readonly as unknown as HTMLElement)).toEqual({ ok: false, reason: "readonly" });
    expect(insertDictation("text", password as unknown as HTMLElement)).toEqual({ ok: false, reason: "unsupported-target" });
    expect(inert.closest("[inert]")).not.toBeNull();
    expect(isDictationTarget(inert)).toBe(false);
    expect(insertDictation("text", inert as unknown as HTMLElement)).toEqual({ ok: false, reason: "readonly" });
  });
});

describe("speech errors", () => {
  it("maps permission and connectivity failures to keyboard fallback messages", () => {
    expect(mapSpeechError("not-allowed").code).toBe("denied");
    expect(mapSpeechError("network").code).toBe("no-network");
    expect(mapSpeechError("audio-capture").code).toBe("audio-capture");
  });
});
