# Development roadmap

Milestones are sequential. Each closes with a reviewed diff, relevant automated
checks, and a brief note of what was actually validated. A later milestone may
revisit earlier decisions when new evidence appears.

| Milestone                  | Reviewable outcome                                                                      | Acceptance criteria                                                                                                                                                                |
| -------------------------- | --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Research and foundation | Protocol and interface research, architecture notes, project tooling, small experiments | Local Codex handshake observed; protocol capability matrix cites sources; OpenTUI runtime choice records Windows evidence; typecheck, lint, format, and tests pass                 |
| 2. Codex adapter           | A headless adapter connected to a real runtime                                          | Initialize, create/resume, prompt, streaming, approval response, interruption, failure, and shutdown each have deterministic tests; one native Windows integration run is recorded |
| 3. Events and sessions     | Backend-independent event stream and single session reducer                             | Ordered and interleaved streams produce stable agent IDs, known relationships, and consistent history; simulator exercises concurrent workers                                      |
| 4. Interface exploration   | Polished mock TUI before live wiring                                                    | Three layouts compared; compact/wide screenshots captured; keyboard and mouse paths, focus, scrolling, resize, approvals, and large graphs reviewed                                |
| 5. Conversation            | Interactive prompt, transcript, tools, and commands                                     | Real streamed turns remain readable under rapid output, long code blocks, Unicode, and narrow sizes                                                                                |
| 6. Graph                   | Live agent graph and inspector                                                          | Only known relationships are drawn; branches can be navigated/collapsed; dozens of agents remain usable                                                                            |
| 7. Orchestration           | Manual independent workers and forks                                                    | Controls match backend capabilities; spawning, messaging, interruption, retry, and explicit result transfer are tested                                                             |
| 8. Attribution             | Patch metadata and file review                                                          | Confirmed/inferred/ambiguous/unknown attribution are distinguished; same-file multiagent history and indirect edits are tested                                                     |
| 9. Persistence             | Session browser, resume, and settings                                                   | Session history survives restart, can be deleted, and resumes only when backend supports it                                                                                        |
| 10. Release preparation    | Documented open-source prerelease                                                       | Native Windows end-to-end run, performance review, CI, install path, screenshots, and limitations are published                                                                    |

Claude Code integration begins after the Codex implementation and shared model
are stable. It receives its own capability validation and adapter tests.
