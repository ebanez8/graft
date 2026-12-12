import { describe, expect, it } from "vitest";
import {
  createDemoEvents,
  SimulatedBackend,
} from "../../src/backend/simulated.js";
import { buildAgentGraph } from "../../src/session/graph.js";
import { createSession, reduceSession } from "../../src/session/model.js";

describe("simulated backend", () => {
  it("steps through the same concurrent session deterministically", () => {
    const events = createDemoEvents("demo");
    const backend = new SimulatedBackend(events);
    let state = createSession("demo");
    const unsubscribe = backend.subscribe((event) => {
      state = reduceSession(state, event);
    });
    expect(backend.position).toBe(0);
    expect(backend.step()?.kind).toBe("agent.observed");
    expect(state.agents.A001?.name).toBe("Main");
    backend.runToEnd();
    expect(backend.step()).toBeNull();
    expect(backend.position).toBe(events.length);
    expect(Object.values(state.agents)).toHaveLength(6);
    expect(
      Object.values(state.approvals).filter(
        (approval) => approval.state === "pending",
      ),
    ).toHaveLength(1);
    expect(state.agents.A003?.status).toBe("completed");
    expect(buildAgentGraph(state).edges).toHaveLength(5);
    unsubscribe();
  });

  it("projects dozens of agents without fabricating relationships", () => {
    const events = createDemoEvents("demo", 50);
    const state = events.reduce(reduceSession, createSession("demo"));
    const graph = buildAgentGraph(state);
    expect(graph.nodes).toHaveLength(56);
    expect(graph.edges).toHaveLength(55);
    expect(graph.roots).toEqual(["A001"]);
    expect(graph.issues).toEqual([]);
  });

  it("excludes a relationship cycle from the graph projection", () => {
    const base = {
      sessionId: "cycle",
      backend: "simulated",
      at: "2026-01-01T12:00:00Z",
    };
    const state = [
      {
        ...base,
        kind: "agent.observed" as const,
        threadId: "a",
        relationship: { kind: "native" as const, parentThreadId: "b" },
      },
      {
        ...base,
        kind: "agent.observed" as const,
        threadId: "b",
        relationship: { kind: "native" as const, parentThreadId: "a" },
      },
    ].reduce(reduceSession, createSession("cycle"));
    const graph = buildAgentGraph(state);
    expect(graph.edges).toHaveLength(1);
    expect(graph.issues).toHaveLength(1);
    expect(graph.roots).toHaveLength(1);
  });
});
