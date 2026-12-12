# ADR 0004: One ordered event log and session reducer

Status: accepted for Milestone 3, 2026-12-11.

The backend adapter emits Graft events with session, backend, timestamp, and
thread context. The UI will read a single reduced session state. Agent IDs are
allocated on first observation in event order and reconstructed by replay.
They are not derived from Codex thread IDs or agent names.

Relationships retain backend parent thread references and explicit kinds:
native subagent, conversation fork, or Graft worker. A thread may carry more
than one kind of edge. A parent can be observed after its child. The graph
resolves a reference only when that parent is known. Conflicting parents of
the same kind mark that kind ambiguous and leave its edge undrawn. An
unrelated thread receives no inferred edge.

The reducer is pure and uses copy-on-write records so a rendered snapshot does
not change beneath consumers. The event log is a persistent linked chain:
appending a streamed delta shares the previous tail instead of copying the
whole history. Completed message items replace streamed text; later deltas are
ignored. Concurrent approvals take display precedence over running tools.
Late start events do not reopen terminal activity. Turn completion aborts any
unresolved activity from that turn, and unexpected runtime failure fails active
agents. Original backend payloads remain on in-memory events for debugging.
Persistence must make an explicit redaction decision because those payloads
can contain tool output and secrets.

The alternative of each panel maintaining its own event interpretation was
rejected: it could produce contradictory agent status and graph edges. Sorting
events by timestamps was also rejected because an event's timestamp is useful
metadata but does not establish causal order across independent threads.
