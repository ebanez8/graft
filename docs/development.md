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

## Milestone 2 integration checks (2026-12-11)

Run these against the installed Codex CLI after `npm.cmd install`:

```powershell
npm.cmd run integration:codex
npm.cmd run integration:codex -- --interrupt
npm.cmd run integration:approval
```

The conversation and interruption checks use ignored
`.local/codex-client-integration` as the workspace and
decline any unexpected approval. On native Windows with Codex 0.177.1, the
first check observed a streamed agent message, a completed turn, thread resume
and fork, and app-server exit code 0. The second observed `turn/started`, an
accepted interrupt request, `turn/completed` with `interrupted` status, and exit
code 0. The approval check starts a thread with `on-request`, manual `user`
review, and a read-only sandbox. It verifies those effective settings before
prompting. On the same Windows environment, Codex requested command approval
for a write to an ignored disposable directory. Graft declined; Codex emitted
`serverRequest/resolved` for request ID 0, the turn completed, and the marker
file was absent. This validates one command approval path. File-change and
granular permission approvals remain covered by deterministic protocol tests.

## Milestone 3 simulation

`createDemoEvents()` supplies a fixed event sequence for interface prototypes.
`SimulatedBackend` advances it one event at a time, so tests and mock screens
can pause at the same concurrent state. The fixture includes Graft workers,
a native child, a fork, active tools, two approvals, and streamed messages. Its
`extraWorkers` option exercises denser graphs. These events are explicitly
simulated and do not establish Codex feature support.
