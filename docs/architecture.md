# Initial architecture

Graft is a client of coding agent runtimes. The runtime remains responsible for
reasoning, tools, permissions, and workspace edits. Graft owns presentation,
session organization, manual orchestration, and evidence-based attribution.

```text
Terminal UI (OpenTUI React)
          ↓ commands ↑ projected state
Session and orchestration layer
          ↓ operations ↑ normalized events
Backend adapter (Codex first)
          ↓ JSONL RPC ↑ JSONL RPC/events
Codex App Server process
```

## Boundaries

- **Backend adapter:** owns runtime process, protocol requests and responses,
  backend thread IDs, capability discovery, and conversion to Graft events. It
  must surface unsupported operations explicitly.
- **Session layer:** assigns stable Graft agent IDs, records known native,
  forked, and Graft-managed relationships, and reduces events into one model.
  It is the only source of truth for the graph, transcript, inspector, and files.
- **Orchestration:** records Graft-created worker edges and task assignments.
  Independent workers use separate backend threads. It must not imply that
  these are native Codex subagents.
- **Terminal UI:** dispatches user intent and renders session projections. It
  must not parse Codex protocol objects or infer relationships from text.
- **Persistence:** later stores normalized history plus relevant backend IDs.
  Raw event storage must be deliberate because tool input and output can contain
  secrets. A retention and deletion policy is required before implementation.

## Early data invariants

1. Graft agent IDs remain stable across session reloads. Backend thread IDs are
   stored separately.
2. Every graph edge has a recorded source: native parent, conversation fork, or
   Graft orchestration. No edge is inferred solely from transcript prose.
3. File change attribution includes evidence and confidence. An aggregate turn
   diff does not prove which tool or agent changed a hunk.
4. The runtime decides permissions. Graft displays and relays approval decisions
   without silently approving.
5. UI components consume one session projection. They do not maintain competing
   copies of agent status or file ownership.

These boundaries are provisional until the headless adapter and simulator are
tested. See [backend protocol](backend-protocol.md) and
[decision 0001](decisions/0001-runtime-and-interface.md).

## Live Codex session bridge

`CodexSession` owns one App Server client and one reduced `SessionState`. It
subscribes before starting the main thread so early `thread/started` events
cannot be missed. It normalizes notifications and approval requests, publishes
state changes, submits prompts, routes interruption, and marks unexpected
process exit as a backend failure. The workspace consumes its state and a
prompt callback; it does not import Codex protocol types. Deterministic tests
cover the bridge. Real terminal wiring and approval controls follow.
