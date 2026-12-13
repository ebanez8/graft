# ADR 0005: Multiline prompt editor input

Status: selected for the first interactive conversation pass, 2026-12-12.

## Context

Graft needs multiline prompts and reliable submission without confusing a
newline with a send action. OpenTUI's
[Textarea](https://opentui.com/docs/components/textarea/) provides native
editing, selection, wrapping, paste, and a configurable submit action. Its
default submission is Meta+Return. The
[keyboard documentation](https://opentui.com/docs/core-concepts/keyboard/)
notes that modifiers depend on terminal input support and can be exercised in
the test renderer's Kitty mode.

## Decision

Use OpenTUI Textarea. Enter inserts a newline; Ctrl+Enter or Ctrl+D submits.
Ctrl+D is a fallback for terminals that cannot distinguish Ctrl+Enter from
Enter. The interface shows Ctrl+D near the editor. Empty drafts do nothing.
Clear a draft on dispatch and restore it if dispatch rejects while the editor
is still empty. Keep the editor out of app-wide letter shortcuts while focused.

The native renderer probe passed multiline submission, typed wide Unicode,
pasted emoji, empty-submit blocking, and rejected-dispatch recovery. A typed
emoji through the non-Kitty mock input produced replacement characters, while
bracketed paste preserved it. This is a test-input finding, not a claim about
Windows Terminal's IME behavior. The shortcut and Unicode path need live
Windows Terminal validation before release.

A native Windows PTY run on 2026-12-12 sent a real Codex prompt with Ctrl+D and
displayed the streamed reply. This validates that control-key path in the PTY;
it does not establish actual Windows Terminal keyboard behavior.
