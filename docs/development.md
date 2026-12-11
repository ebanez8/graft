# Development setup

The first development target is native Windows with PowerShell and Windows
Terminal. The repository currently uses Node.js for research scripts, TypeScript
checks, linting, formatting, and tests. OpenTUI runtime selection is still under
evaluation; its current release requires Bun 1.3.14+ or Node 26.4+ with ESM and
`--experimental-ffi`.

```powershell
npm.cmd install
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run format:check
npm.cmd test
```

PowerShell installations that block `.ps1` shims can call `.cmd` shims, such as
`npm.cmd` and `codex.cmd`. The Codex handshake experiment is documented in
`experiments/README.md`.

Do not claim an integration is validated based on documentation alone. Record
the local runtime version, command, and observed result in the relevant research
note or decision record.

## Milestone 1 verification (2026-12-11)

On native Windows with Node 25.2.1, npm 11.6.2, and Codex 0.177.1:

- `npm.cmd run typecheck`: passed.
- `npm.cmd run lint`: passed.
- `npm.cmd run format:check`: passed.
- `npm.cmd test`: runner passed with no tests yet; deterministic adapter tests
  begin in milestone 2.
- `git diff --cached --check`: passed before the foundation commit.

The Codex handshake and OpenTUI native rendering results are recorded in
[backend protocol](backend-protocol.md) and
[ADR 0001](decisions/0001-runtime-and-interface.md).
