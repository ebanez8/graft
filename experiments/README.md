# Codex protocol probes

These scripts validate uncertain App Server behavior before it enters the
production adapter. They use the installed Codex CLI and the current directory.

```powershell
codex.cmd --version
npm.cmd run experiment:codex
npm.cmd run experiment:codex -- --thread
npm.cmd run experiment:codex -- --turn
```

The default probe initializes a stdio JSONL connection and lists models. The
`--thread` option also creates a Codex thread in the current directory; it does
not start a turn. `--turn` starts a harmless prompt in the ignored
`.local/codex-turn-probe` directory and prints notification method counts. A
thread may appear in Codex's own session history. The default and `--thread`
probes send no prompt. No probe prints model details or authentication data.

Generate the installed binary's exact protocol bindings in ignored local space:

```powershell
codex.cmd app-server generate-ts --out .local/codex-schema
```

The generated files are research material; production types should reflect only
the events and methods Graft actually consumes.

## OpenTUI native render probe

This probe keeps runtime and UI dependencies in ignored local space until the
shipping runtime decision is made:

```powershell
npm.cmd install --prefix .local/opentui-probe bun @opentui/core @opentui/react react
Copy-Item experiments/opentui-smoke.tsx .local/opentui-probe/probe.tsx
.\.local\opentui-probe\node_modules\bun\bin\bun.exe .\.local\opentui-probe\probe.tsx
```

It captures character frames at 40 and 100 columns through OpenTUI's native
test renderer. It is not a live Windows Terminal interaction test.

## Interface layout prototypes

After installing the project dependencies:

```powershell
npm.cmd run prototype:render
```

This runs three OpenTUI React layouts against the deterministic simulated
session at 52×20 and 110×30. It writes actual character frames from OpenTUI's
native test renderer to ignored `.local/interface-renders`. It also checks that
ArrowDown selects a different agent, Tab changes focus, and a mouse click
selects a graph row in the operations layout. Additional fixtures exercise a
56-agent graph, 120-message ScrollBox, independent keyboard and wheel scrolling,
branch collapse and expansion, and two simulated approvals. The frames are render artifacts, not screenshots
of a live terminal window.

The approval experiment captures both a full-pane split queue and a centered
overlay over the same simulated session. Both receive mock mouse and keyboard
input; decisions are simulated and never reach a Codex runtime.

The session-driven workspace shell has a separate renderer run:

```powershell
npm.cmd run prototype:workspace
```

It captures narrow and wide frames after panel navigation, opening the
inspector, switching to operations mode, and entering full-screen inspection.
Boundary captures cover 40, 52, 96, 110, and 160 columns. A 56-agent run
resizes from 160×40 to 40×12 while preserving the selected worker.
An interactive fixture also checks mouse and Enter focus, shortcut-safe draft
typing, multiline submission, and Escape from the prompt.

Run the same session in a live terminal, with `--many` for 56 agents:

```powershell
npm.cmd run prototype:workspace-live
npm.cmd run prototype:workspace-live -- --many
```

Ctrl+C exits. The integrated shell was also exercised in a native Windows
PowerShell PTY at 80×24 with Tab, ArrowDown, I, F, and Ctrl+C. This is a live
input and teardown check, not a Windows Terminal GUI screenshot.

Compare the default tree with a paged branch-lane layout:

```powershell
npm.cmd run prototype:lanes
```

This captures six-agent and 56-agent lanes at 52×20 and 110×30 and checks
keyboard paging. The lane prototype is retained as design evidence, not as a
selected default.

## Prompt editor probe

```powershell
npm.cmd run prototype:prompt
```

This renders the multiline OpenTUI textarea with Kitty modifier input. It
checks Enter for a newline, Ctrl+Enter for submission, typed wide Unicode,
pasted emoji, empty-submit blocking, and draft restoration after a failed
dispatch. It does not connect to a Codex thread.

For a live native Windows PTY probe:

```powershell
npm.cmd run prototype:live -- --operations
```

The live probe imports the same prototype component. Ctrl+C exits. A native
PowerShell PTY run displayed the operations layout, reacted to ArrowDown and
Tab with localized redraws, then restored the terminal and exited with code 0.
This validates process startup, keyboard input, and teardown in that PTY; a
Windows Terminal window screenshot and mouse behavior remain untested.
