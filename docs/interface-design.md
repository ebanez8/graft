# Interface research and sketches

Research date: 2026-12-11. These are directions for mock interfaces, not a
chosen final layout.

## Observations

| Application                                                                                        | Useful pattern for Graft                                                                              |
| -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| [OpenCode](https://opencode.ai/docs/cli/tui/)                                                      | Prompt-first workflow, session tabs, palette, and inline commands make frequent actions discoverable. |
| [Claude Code](https://code.claude.com/docs/en/interactive-mode)                                    | Compact activity with optional full transcript; width-aware side information.                         |
| [Codex CLI](https://learn.chatgpt.com/docs/codex/cli)                                              | Restrained prompt surface and shortcut help keep basic interaction simple.                            |
| [Lazygit](https://github.com/jesseduffield/lazygit/blob/master/docs/keybindings/Keybindings_en.md) | Contextual list/detail panels and panel-specific navigation.                                          |
| [Neovim](https://neovim.io/doc/user/windows.html)                                                  | Explicit focus, split resizing, and single-window focus modes.                                        |
| [Zellij](https://zellij.dev/features/)                                                             | Pane switching, temporary fullscreen, and mouse resizing.                                             |
| [k9s](https://k9scli.io/topics/commands/)                                                          | Fast view/filter commands and contextual shortcut help for dense state.                               |
| [btop](https://github.com/aristocratos/btop/blob/main/README.md)                                   | Compact live status and tree/detail views that remain scannable.                                      |

OpenTUI React documents [streaming Markdown](https://opentui.com/docs/components/markdown/),
[scroll boxes](https://opentui.com/docs/components/scrollbox/),
[per-file diff rendering](https://opentui.com/docs/components/diff/),
[responsive dimensions and frame testing](https://opentui.com/docs/bindings/react/),
and [mouse/focus behavior](https://opentui.com/docs/core-concepts/interaction/).
Its Diff component handles one file patch per instance. ScrollBox viewport
culling does not remove layout cost for all children, so long transcripts need
performance tests. Terminal capability detection is asynchronous; initial
capability values should not be treated as final.

## Three mock layout candidates

### A. Conversation-led workspace

```text
┌ Graft · project · Codex ───────────────────────┐
│ Conversation                 │ Agent tree       │
│ messages and activity        │ A001             │
│                              │ ├ A002           │
│                              │ └ A003           │
├ Selected agent · tools / changes / history ───┤
│ Prompt                                        │
└ status / contextual shortcuts ────────────────┘
```

Strong for everyday prompting and monitoring. The lower inspector can compete
with transcript height. Test its collapsed and fullscreen states.

### B. Graph-led operations workspace

```text
┌ Graft · project · Codex ───────────────────────┐
│ Agent graph / task tree   │ Selected agent     │
│ A001                     │ transcript         │
│ ├ A002                   │ tools / changes    │
│ └ A003                   │                    │
├ Main conversation / prompt ───────────────────┤
└ status / contextual shortcuts ────────────────┘
```

Strong for many workers and delegated tasks. Main conversation becomes small;
test whether switching from operations back to prompting feels costly.

### C. Single-canvas focused view

```text
┌ Graft · project · Codex ───────────────────────┐
│ Conversation  Graph  Files  Agents  [tabs]     │
│                                               │
│ one full-width selected view                  │
│                                               │
├ Prompt / command input ───────────────────────┤
└ status / active shortcuts ─────────────────────┘
```

Strong in narrow terminals and focused review. It hides concurrent activity;
test a persistent compact agent counter and notifications.

## Prototype questions

- Which graph information is worth permanent space when only one agent runs?
- At what measured widths should a side panel become a tab? Avoid a breakpoint
  chosen without real renders.
- Does the agent tree communicate parallel work better than a branching graph
  when there are dozens of nodes?
- Can users reach an approval, agent detail, diff, and main prompt with a short,
  predictable keyboard path?
- Do long streaming output, Unicode, resizing, and multiple pending approvals
  preserve focus and scroll position in Windows Terminal?

Prototype all three with simulated event streams before committing to a layout.
