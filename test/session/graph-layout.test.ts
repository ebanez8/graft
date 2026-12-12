import { describe, expect, it } from "vitest";
import { createDemoEvents } from "../../src/backend/simulated.js";
import { buildAgentGraph } from "../../src/session/graph.js";
import { graphTreeRows } from "../../src/session/graph-layout.js";
import { createSession, reduceSession } from "../../src/session/model.js";

function demoGraph() {
  const state = createDemoEvents("graph-layout").reduce(
    reduceSession,
    createSession("graph-layout"),
  );
  return buildAgentGraph(state);
}

describe("graph tree projection", () => {
  it("keeps parent, native child, and fork together", () => {
    const rows = graphTreeRows(demoGraph());
    expect(rows.map((row) => row.agent.id)).toEqual([
      "A001",
      "A002",
      "A005",
      "A006",
      "A003",
      "A004",
    ]);
    expect(rows[2]?.parentEdge?.kind).toBe("native");
    expect(rows[3]?.parentEdge?.kind).toBe("fork");
    expect(rows[3]?.prefix).toBe("│ └─");
  });

  it("collapses a branch while retaining the node and its child count", () => {
    const rows = graphTreeRows(demoGraph(), new Set(["A002"]));
    expect(rows.map((row) => row.agent.id)).toEqual([
      "A001",
      "A002",
      "A003",
      "A004",
    ]);
    expect(rows[1]).toMatchObject({ childCount: 2, collapsed: true });
  });

  it("shows an agent once and exposes additional recorded parents", () => {
    const graph = demoGraph();
    graph.edges.push({ from: "A003", to: "A005", kind: "worker" });
    const rows = graphTreeRows(graph);
    expect(rows.filter((row) => row.agent.id === "A005")).toHaveLength(1);
    expect(
      rows.find((row) => row.agent.id === "A005")?.alternateParents,
    ).toEqual([{ from: "A003", to: "A005", kind: "worker" }]);
  });
});
