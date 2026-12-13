# Development checklist

Update this file as work is completed. A checked item means evidence is linked
in the repository, not simply that implementation has begun.

## Milestone 1 — Research and foundation

- [x] Inspect the empty repository and local Windows toolchain.
- [x] Map documented Codex App Server capabilities and unsupported operations.
- [x] Validate a local app-server handshake, thread creation, and harmless streamed turn.
- [x] Research OpenTUI runtime requirements and validate fixed-size native Windows rendering.
- [x] Record interface observations and three layout sketches.
- [x] Establish TypeScript, lint, formatting, and test configuration.
- [x] Add MIT license and initial README.
- [x] Document architecture, uncertainties, and decisions.
- [x] Run all foundation checks and review the diff.

## Milestone 2 — Codex adapter

- [x] Add a stream-only JSONL RPC peer with deterministic framing and ID tests.
- [x] Manage native Codex child process startup, shutdown, and unexpected exit.
- [x] Parse supported approval requests and validate explicit response choices.
- [x] Verify start-event-aware interruption against a real Windows Codex turn.
- [x] Decline a real command approval and verify matching resolution and no write.
- [x] Process lifecycle and JSONL request/response handling.
- [x] Initialize, create/resume/fork threads, start turns, and stream notifications.
- [x] Handle server approval requests, interruption, failure, and shutdown.
- [x] Verify with deterministic tests and a real local Codex session.

## Milestone 3 — Events and sessions

- [x] Define backend-independent event types with original payload retention.
- [x] Reduce interleaved events into one session model with stable agent IDs.
- [x] Map supported Codex notifications and approval requests into normalized events.
- [x] Validate concurrent status and relationships with a simulated backend.
- [x] Build a deterministic simulated backend and graph relationship tests.

## Milestone 4 — Interface exploration

- [x] Compare three distinct OpenTUI mock layouts at 52×20 and 110×30.
- [x] Render a parent-ordered tree and selection window with 56 agents.
- [x] Test Tab focus, arrow selection, renderer resize, and live PTY teardown.
- [x] Test independent scrolling, mock mouse input, 120-message output, and two simulated approvals.
- [x] Extract recorded graph relationships into tested tree rows and check branch collapse with 56 agents.
- [x] Move renderer prototypes to root dependencies and extract typed visual tokens and panel styling.
- [x] Compare full-pane and centered approval variants with mouse and keyboard selection at both sizes.
- [x] Extract a bounded agent tree component with stable ID selection.
- [x] Render a session-driven workspace shell at 52×20 and 110×30 with shared focus and graph selection.
- [x] Refine operations mode with recent conversation and visible active-work summaries.
- [x] Preserve a 120-message transcript viewport across narrow panel switches.
- [x] Compare tree and paged branch-lane graph renders with six and 56 agents.
- [x] Exercise the integrated workspace in a native Windows PTY and verify clean teardown.
- [x] Review 40, 52, 96, 110, and 160-column workspace renders and resize a 56-agent session.
- [ ] Refine reusable tokens/components and capture real terminal screenshots.

## Milestones 5–10

- [ ] Interactive conversation and command palette.
  - [x] Validate a multiline prompt editor with explicit submit and draft recovery.
  - [x] Integrate editor focus and submit shortcuts into the responsive workspace.
  - [x] Add a tested Codex-to-session bridge for prompts, events, interruption, and unexpected exit.
  - [x] Run a harmless real Windows Codex turn through the normalized session controller.
  - [x] Normalize approval details and supported actions, with explicit Codex response mapping.
  - [x] Integrate a responsive approval queue with keyboard and mouse selection and explicit actions.
  - [x] Connect a development shell to real Codex submission and streamed transcript output in a Windows PTY.
  - [ ] Add commands, rich transcript rendering, and broader live interaction checks.
- [ ] Live, navigable agent graph and inspector.
- [ ] Manual worker orchestration with capability-aware controls.
- [ ] Patch attribution and integrated file review.
- [ ] Session persistence and configuration.
- [ ] Polish, Windows validation, documentation, CI, and release preparation.

See [the roadmap](roadmap.md) for acceptance criteria and sequencing.
