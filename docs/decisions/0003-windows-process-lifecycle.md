# ADR 0003: Launch and stop Codex through its Windows shim

Status: accepted for milestone 2, 2026-12-11.

## Context

The local npm installation exposes `codex.cmd` on Windows. Node cannot spawn a
`.cmd` shim directly as an ordinary executable. The shim launches a Node
wrapper, which launches the native Codex binary, so a single-process kill can
leave descendants running.

## Decision

Launch a fixed `codex.cmd app-server --stdio` command through `cmd.exe` with
the workspace passed as the process `cwd`, not interpolated into the command.
Close stdin for normal shutdown. If the process does not exit within the grace
period, run `taskkill /PID <owned root PID> /T /F`, then wait a bounded second
period. Tests use an injected executable and arguments to exercise lifecycle
behavior without a Codex network connection.

The process exposes a separate exit result with code, signal, and whether Graft
requested shutdown. The RPC stream can close before the child `close` event, so
an in-flight request may first fail with a generic stream-close error; the
process exit result supplies the eventual exit details.

## Revisit trigger

Revisit launch when a reliable native binary discovery method is available for
all supported installation paths, or when live Windows testing reveals a shim
termination problem. macOS and Linux use direct `codex app-server --stdio`.
