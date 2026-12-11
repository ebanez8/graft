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
