# Graft

Graft is an open-source terminal interface for existing AI coding agents. It is
intended to make their conversations, tools, subagents, approvals, and file
changes easier to inspect and control. Codex is the first backend; Claude Code
is planned after the shared architecture is stable.

## Status

Milestones 1–3 are complete. Interface exploration has produced a responsive
session-driven workspace, and the interactive conversation milestone is in
progress. A native Windows PTY run sent a real prompt through the Graft editor,
displayed the streamed Codex reply, and exited cleanly. Manual orchestration,
file attribution, persistence, packaging, and release testing are still planned.

## Development

After `npm.cmd install`, run the development CLI from this repository:

```powershell
npm.cmd run graft -- codex
```

It opens Graft's terminal interface in the current directory and starts the
installed Codex App Server. To work in another directory during development,
run `bun C:\path\to\graft\src\cli.tsx codex` from that directory. Press Enter
to focus the editor, Ctrl+D or Ctrl+Enter to send, and Ctrl+C to interrupt a
running turn or exit when idle. See [development setup](docs/development.md),
[the roadmap](docs/roadmap.md), and [the checklist](docs/checklist.md).

## License

MIT. See [LICENSE](LICENSE).
