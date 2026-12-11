# Graft

Graft is an open-source terminal interface for existing AI coding agents. It is
intended to make their conversations, tools, subagents, approvals, and file
changes easier to inspect and control. Codex is the first backend; Claude Code
is planned after the shared architecture is stable.

## Status

Graft is in milestone 1: research and repository foundation. There is no
installable `graft` command or interactive interface yet. The repository
currently contains a protocol experiment and project planning documents.

## Development

See [the roadmap](docs/roadmap.md), [the development checklist](docs/checklist.md),
and [development setup](docs/development.md). The planned workflow is
`graft codex` from a project directory, with Graft opening its own terminal
interface around the Codex App Server runtime.

## License

MIT. See [LICENSE](LICENSE).
