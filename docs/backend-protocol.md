# Codex App Server research

Research date: 2026-12-11. Local CLI: `codex-cli 0.177.1` on native Windows.
The [official App Server documentation](https://developers.openai.com/codex/app-server/)
describes JSON-RPC messages without a `jsonrpc` field over stdio JSONL. The
installed CLI also offers version-specific TypeScript schema generation.

## Capability map

| Graft operation                | Documented Codex mechanism                                                                   | Status and caveat                                                                       |
| ------------------------------ | -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Start/stop runtime             | Launch `codex app-server`; close stdin / observe process exit                                | Native Windows startup and graceful exit observed; forced tree kill tested with fixture |
| Initialize                     | `initialize` request, then `initialized` notification                                        | Documented and locally observed                                                         |
| New/resumed conversation       | `thread/start`, `thread/resume`                                                              | Both observed against native Windows Codex                                              |
| Fork conversation              | `thread/fork`                                                                                | Observed against native Windows Codex                                                   |
| Send prompt                    | `turn/start`                                                                                 | Documented and locally observed with streamed message events                            |
| Add input during active turn   | `turn/steer`                                                                                 | Documented; semantics need experiment                                                   |
| Interrupt                      | `turn/interrupt`; inspect `turn/completed` status                                            | Native Windows interruption observed after `turn/started`                               |
| Message and tool activity      | `item/started`, `item/completed`, `item/agentMessage/delta`, command output deltas           | Documented; normalize item IDs and ordering carefully                                   |
| Native subagents               | `Thread.parentThreadId`, `collabToolCall` thread IDs                                         | Structured relationship data; completeness under real delegation needs test             |
| Manual workers                 | New `thread/start` plus Graft-owned task/edge metadata                                       | Independent threads, not native subagents                                               |
| Native subagent direct control | Experimental nullable `canAcceptDirectInput`                                                 | Do not enable controls without observed support                                         |
| Naming                         | `thread/name/set`                                                                            | Documented; local behavior untested                                                     |
| Approvals                      | Server requests for command execution, file changes, permissions; client response on same ID | Live command decline and resolution observed; other variants fixture tested             |
| File changes                   | `fileChange` items with per-file diffs; aggregate `turn/diff/updated`                        | Direct reported patches may be attributable; shell side effects are uncertain           |
| Errors/exit                    | `error` notification, failed turn, RPC errors, child process exit                            | Treat each separately; test unexpected exit                                             |

The [protocol `Thread` type](https://github.com/openai/codex/blob/main/codex-rs/app-server-protocol/src/protocol/v2/thread_data.rs)
distinguishes `parentThreadId` (native subagent), `forkedFromId` (fork), and
`sessionId` (tree grouping). A `collabToolCall` item carries sender and
receiver/new-thread IDs. No documented client method was found for creating a
native subagent beneath an arbitrary parent. Graft's manual workers therefore
need their own relationship record. Experimental `thread/list` relationship
filters and `canAcceptDirectInput` are not baseline capabilities.

The locally generated Codex 0.177.1 schema names that item
`collabAgentToolCall` and gives it `receiverThreadIds[]`. Graft treats only a
completed `spawnAgent` call with those IDs as spawn evidence; `sendInput` and
other agent interactions do not create edges. The generated notification
envelope also has optional `emittedAtMs`; Graft retains it for normalized
timestamps and falls back to receipt time when absent.

The [App Server documentation](https://developers.openai.com/codex/app-server/)
describes approval requests initiated by the server. Graft must answer them
using the request ID and clear a pending request when resolved. Graft should
leave approval policy to the user's Codex configuration.

The installed 0.177.1 schema distinguishes command/file replies of
`{decision}` from permission replies of `{permissions,scope}`. Graft's approval
mapper accepts only explicit choices. It can grant the entire requested network
or file-system permission profile for a turn or session, or grant nothing.
Partial grants and command policy amendment variants are not exposed yet.
The normalized approval model now carries the reason, command or requested
permissions, and the actions Graft can actually answer. Its `allow-once`,
`allow-session`, `deny`, and (where available) `cancel` intents map to Codex
responses in the controller. No response is sent until the user picks an action.
The `thread/start` response exposes effective approval policy, reviewer, and
sandbox; Graft checks these before its live approval probe because managed
configuration may override requested settings.

## Local probe

`npm.cmd run experiment:codex -- --thread` succeeded on 2026-12-11 with Codex
0.177.1 and Node 25.2.1. It returned an initialization result, 11 models from
`model/list`, and a thread ID. It sent no turn. The CLI emitted a trust warning
about project-local Codex configuration; this did not prevent the handshake.

`npm.cmd run experiment:codex -- --turn` also succeeded with network access in
an ignored disposable directory. It observed `thread/started`, `turn/started`,
`item/started`, one `item/agentMessage/delta`, `item/completed`, and a
`turn/completed` with status `completed`. The same run inside the sandbox timed
out after repeated Responses WebSocket connection failures. This is a network
access difference, not a protocol failure. The experiment is in
[experiments](../experiments/README.md). Version-specific TypeScript bindings
were generated locally into ignored `.local/codex-schema` and confirm the
documented request and notification names for this installed CLI.

A native Windows interruption run found that `turn/start` can return its turn
ID before `turn/started` is emitted. Sending `turn/interrupt` immediately after
the response returned `-32600` ("no active turn to interrupt"). Graft now waits
for `turn/started` before sending the interrupt. A repeat run received the
interrupt response and `turn/completed` with status `interrupted`, then the
server exited with code 0. The rejected immediate-interrupt sequence is not a
reliable cancellation path.

The native Windows approval probe requested `on-request` approval, `user`
review, and `read-only` sandbox. The effective `thread/start` response matched
all three. A prompt to create a harmless marker through a shell command
produced `item/commandExecution/requestApproval` (request ID 0). Graft replied
`decline`; a matching `serverRequest/resolved` arrived, the turn completed,
and the file was not created. This does not validate every approval kind or
the behavior of accepting a request.

On 2026-12-12, a repeated harmless real turn confirmed one completed
`userMessage` item and one completed `agentMessage` item, plus one streamed
agent-message delta. The session controller should derive the visible user
message from the native item event instead of appending a second local copy.
Two default-sandbox repeats timed out after error notifications and no message
deltas; the same probe completed when run with network access. This matches the
earlier sandbox/network distinction. The probe now logs method and item-type
counts on success, and non-sensitive counts on failure.

`npm.cmd run integration:session` then exercised the production `CodexSession`
controller on native Windows Codex 0.177.1. One harmless turn completed with one
normalized user message, one completed assistant message, nine session events,
and a clean app-server exit (code 0). This confirms that the controller's
subscription and reduction path handles the real event sequence without
duplicating the submitted prompt. It does not yet exercise approval responses
or a live terminal renderer through that controller.

The development CLI subsequently ran in a native Windows PTY from an ignored
disposable directory. Enter focused Graft's editor, Ctrl+D submitted a harmless
prompt, and the transcript displayed the native user item followed by a
streamed `READY` assistant response. Ctrl+C restored the terminal and exited
with code 0. This exercised the controller and OpenTUI together; it did not
test a visible Windows Terminal window or the live approval panel.

## Next protocol experiments

1. Terminate the app-server process mid-turn and verify owned-tree cleanup.
2. Exercise file-change and granular permission approval variants against a
   real runtime when safe and available.
3. Compare native subagent events against thread relationship fields.
4. Compare reported file patches with edits made indirectly by a shell tool.
