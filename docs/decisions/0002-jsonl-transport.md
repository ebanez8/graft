# ADR 0002: Isolate JSONL RPC from the Codex process

Status: accepted for the first adapter slice, 2026-12-11.

## Context

Codex App Server uses bidirectional JSON-RPC-shaped messages over stdio JSONL.
It omits the `jsonrpc` field on the wire. The server may initiate approval
requests while client requests are pending, and request IDs are scoped to each
sender. The terminal interface needs normalized events, never raw protocol
objects.

## Decision

`JsonlRpcPeer` owns only stream framing, client request correlation, server
request replies, notifications, and connection failure. It has no process
spawning, approval policy, thread state, or UI dependencies. Its caller must
install a server request handler before turns are allowed to request approvals.
Without a handler, the peer returns an RPC error; it never approves an action.
An undefined handler result is also an error. Each client request has a deadline;
a timeout fails the peer and all pending requests because a late response cannot
be safely correlated after its request is abandoned.

The future Codex adapter will own the process and translate selected messages.
It will close the peer on process exit and expose capability-aware operations to
the session layer.

## Consequences

The protocol peer can be tested with deterministic streams, including partial
lines and client/server ID collisions. Process tree termination, approval
decision mapping, and real notification ordering remain separate adapter work.
The peer does not buffer events for replay or persist raw messages.
