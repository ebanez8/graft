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

After installing the ignored OpenTUI probe dependencies above:

```powershell
Copy-Item experiments/interface-prototypes.tsx .local/opentui-probe/prototypes.tsx
.\.local\opentui-probe\node_modules\bun\bin\bun.exe .\.local\opentui-probe\prototypes.tsx
```

This runs three OpenTUI React layouts against the deterministic simulated
session at 52×20 and 110×30. It writes actual character frames from OpenTUI's
native test renderer to ignored `.local/interface-renders`. It also checks that
ArrowDown selects a different agent, Tab changes focus, and a mouse click
selects a graph row in the operations layout. Additional fixtures exercise a
56-agent graph, 120-message ScrollBox, independent keyboard and wheel scrolling,
branch collapse and expansion, and two simulated approvals. The frames are render artifacts, not screenshots
of a live terminal window.

For a live native Windows PTY probe:

```powershell
Copy-Item experiments/interface-live.tsx .local/opentui-probe/live.tsx
.\.local\opentui-probe\node_modules\bun\bin\bun.exe .\.local\opentui-probe\live.tsx --operations
```

The live probe imports the same prototype component. Ctrl+C exits. A native
PowerShell PTY run displayed the operations layout, reacted to ArrowDown and
Tab with localized redraws, then restored the terminal and exited with code 0.
This validates process startup, keyboard input, and teardown in that PTY; a
Windows Terminal window screenshot and mouse behavior remain untested.
