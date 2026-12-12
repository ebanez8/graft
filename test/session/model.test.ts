import { describe, expect, it } from "vitest";
import type { GraftEvent } from "../../src/session/events.js";
import {
  agentParent,
  agentEdges,
  createSession,
  reduceSession,
} from "../../src/session/model.js";

const base = {
  sessionId: "session",
  backend: "codex",
  at: "2026-12-11T12:00:00Z",
};

function replay(events: GraftEvent[]) {
  return events.reduce(reduceSession, createSession("session"));
}

describe("session reduction", () => {
  it("keeps stable IDs and resolves an observed child before its parent", () => {
    const events: GraftEvent[] = [
      {
        ...base,
        kind: "message.delta",
        threadId: "child",
        turnId: "t1",
        itemId: "m1",
        delta: "Hello",
      },
      {
        ...base,
        kind: "agent.observed",
        threadId: "child",
        name: "Review",
        relationship: { kind: "native", parentThreadId: "root" },
      },
      { ...base, kind: "agent.observed", threadId: "root", name: "Main" },
    ];
    const state = replay(events);
    expect(state.agents.A001?.name).toBe("Review");
    expect(state.agents.A002?.name).toBe("Main");
    expect(agentParent(state, state.agents.A001!)?.id).toBe("A002");
    expect(Object.values(state.messages)[0]?.text).toBe("Hello");
    expect(replay(events)).toEqual(state);
    expect(createSession("session").agents).toEqual({});
  });

  it("keeps independent workers distinct across interleaved streams", () => {
    const state = replay([
      { ...base, kind: "agent.observed", threadId: "main", name: "Main" },
      {
        ...base,
        kind: "agent.observed",
        threadId: "worker",
        name: "Tests",
        relationship: {
          kind: "worker",
          parentThreadId: "main",
          task: "Add tests",
        },
      },
      { ...base, kind: "turn.started", threadId: "main", turnId: "t1" },
      { ...base, kind: "turn.started", threadId: "worker", turnId: "t2" },
      {
        ...base,
        kind: "message.delta",
        threadId: "worker",
        turnId: "t2",
        itemId: "m2",
        delta: "B",
      },
      {
        ...base,
        kind: "message.delta",
        threadId: "main",
        turnId: "t1",
        itemId: "m1",
        delta: "A",
      },
      {
        ...base,
        kind: "message.delta",
        threadId: "worker",
        turnId: "t2",
        itemId: "m2",
        delta: "C",
      },
      {
        ...base,
        kind: "turn.completed",
        threadId: "main",
        turnId: "t1",
        status: "completed",
      },
    ]);
    expect(state.agents.A001?.status).toBe("completed");
    expect(state.agents.A002?.status).toBe("running");
    expect(agentParent(state, state.agents.A002!)?.id).toBe("A001");
    expect(
      Object.values(state.messages)
        .map((message) => message.text)
        .sort(),
    ).toEqual(["A", "BC"]);
  });

  it("preserves raw events and does not invent a parent for an independent thread", () => {
    const raw = { item: { type: "agentMessage", text: "Done" } };
    const state = replay([
      { ...base, kind: "agent.observed", threadId: "root" },
      { ...base, kind: "agent.observed", threadId: "other", raw },
    ]);
    expect(agentParent(state, state.agents.A002!)).toBeNull();
    expect(state.events[1]?.raw).toBe(raw);
  });

  it("rejects events for another session", () => {
    expect(() =>
      reduceSession(createSession("session"), {
        ...base,
        sessionId: "other",
        kind: "backend.failed",
        message: "offline",
      }),
    ).toThrow("belongs to session");
  });

  it("keeps a completed message authoritative when a late delta arrives", () => {
    const state = replay([
      {
        ...base,
        kind: "message.completed",
        threadId: "main",
        turnId: "t",
        itemId: "m",
        text: "Final",
      },
      {
        ...base,
        kind: "message.delta",
        threadId: "main",
        turnId: "t",
        itemId: "m",
        delta: " stale",
      },
    ]);
    expect(Object.values(state.messages)[0]).toMatchObject({
      text: "Final",
      completed: true,
    });
  });

  it("keeps tool and approval status until all concurrent activity resolves", () => {
    const state = replay([
      {
        ...base,
        kind: "tool.started",
        threadId: "main",
        turnId: "t",
        itemId: "a",
        tool: "command",
        summary: "A",
      },
      {
        ...base,
        kind: "tool.started",
        threadId: "main",
        turnId: "t",
        itemId: "b",
        tool: "command",
        summary: "B",
      },
      {
        ...base,
        kind: "tool.completed",
        threadId: "main",
        turnId: "t",
        itemId: "a",
        tool: "command",
        summary: "A",
      },
      {
        ...base,
        kind: "approval.requested",
        threadId: "main",
        turnId: "t",
        requestId: 1,
        approvalKind: "command",
        summary: "A",
      },
      {
        ...base,
        kind: "approval.requested",
        threadId: "main",
        turnId: "t",
        requestId: 2,
        approvalKind: "command",
        summary: "B",
      },
      { ...base, kind: "approval.resolved", threadId: "main", requestId: 1 },
    ]);
    expect(state.agents.A001?.status).toBe("approval");
    const afterSecond = reduceSession(state, {
      ...base,
      kind: "approval.resolved",
      threadId: "main",
      requestId: 2,
    });
    expect(afterSecond.agents.A001?.status).toBe("tool");
    expect(
      Object.values(afterSecond.tools).filter(
        (tool) => tool.state === "running",
      ),
    ).toHaveLength(1);
  });

  it("does not draw an edge when a backend reports conflicting parents", () => {
    const state = replay([
      {
        ...base,
        kind: "agent.observed",
        threadId: "child",
        relationship: { kind: "native", parentThreadId: "p1" },
      },
      {
        ...base,
        kind: "agent.observed",
        threadId: "child",
        relationship: { kind: "native", parentThreadId: "p2" },
      },
      { ...base, kind: "agent.observed", threadId: "p1" },
    ]);
    expect(state.agents.A001?.ambiguousRelationshipKinds).toEqual(["native"]);
    expect(agentParent(state, state.agents.A001!)).toBeNull();
    expect(state.errors).toContain("Conflicting native relationship for A001");
  });

  it("keeps independently evidenced native and fork edges", () => {
    const state = replay([
      {
        ...base,
        kind: "agent.observed",
        threadId: "child",
        relationship: { kind: "native", parentThreadId: "main" },
      },
      {
        ...base,
        kind: "agent.observed",
        threadId: "child",
        relationship: { kind: "fork", parentThreadId: "source" },
      },
      { ...base, kind: "agent.observed", threadId: "main" },
      { ...base, kind: "agent.observed", threadId: "source" },
    ]);
    expect(agentEdges(state, state.agents.A001!)).toEqual([
      { parentId: "A002", kind: "native" },
      { parentId: "A003", kind: "fork" },
    ]);
  });
});
