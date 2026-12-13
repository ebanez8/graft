import type { KeyBinding, TextareaRenderable } from "@opentui/core";
import { useRef, useState } from "react";
import { palette } from "../tokens.js";

const keyBindings = [
  { name: "return", ctrl: true, action: "submit" },
  { name: "d", ctrl: true, action: "submit" },
] satisfies KeyBinding[];

export interface PromptEditorProps {
  focused: boolean;
  onSubmit: (text: string) => Promise<void> | void;
  onError?: (error: Error) => void;
}

/** A multiline draft; it restores the submitted text if dispatch fails. */
export function PromptEditor({
  focused,
  onSubmit,
  onError,
}: PromptEditorProps) {
  const editor = useRef<TextareaRenderable | null>(null);
  const pending = useRef(false);
  const [submitting, setSubmitting] = useState(false);

  function submit() {
    const text = editor.current?.plainText ?? "";
    if (pending.current || text.trim().length === 0) return;
    pending.current = true;
    setSubmitting(true);
    editor.current?.setText("");
    void (async () => {
      try {
        await onSubmit(text);
      } catch (cause) {
        if (editor.current?.plainText === "") editor.current.setText(text);
        onError?.(cause instanceof Error ? cause : new Error(String(cause)));
      } finally {
        pending.current = false;
        setSubmitting(false);
      }
    })();
  }

  return (
    <textarea
      ref={editor}
      focused={focused}
      placeholder={submitting ? "Sending…" : "Write a message…"}
      placeholderColor={palette.muted}
      textColor={palette.text}
      focusedTextColor={palette.text}
      backgroundColor={palette.panel}
      focusedBackgroundColor={palette.panel}
      cursorColor={palette.accent}
      wrapMode="word"
      keyBindings={keyBindings}
      onSubmit={submit}
      style={{ width: "100%", height: "100%" }}
    />
  );
}
