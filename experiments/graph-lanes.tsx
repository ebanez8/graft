/** @jsxImportSource @opentui/react */
import { act, useState } from "react";
import { useKeyboard, useTerminalDimensions } from "@opentui/react";
import { testRender } from "@opentui/react/test-utils";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createDemoEvents } from "../src/backend/simulated.ts";
import { buildAgentGraph } from "../src/session/graph.ts";
import { createSession, reduceSession } from "../src/session/model.ts";
import { Panel } from "../src/ui/components/panel.tsx";
import { palette, statusAppearance } from "../src/ui/tokens.ts";

function BranchLanes({ workers }: { workers: number }) {
  const { width } = useTerminalDimensions();
  const state = createDemoEvents("branch-lanes", workers).reduce(
    reduceSession,
    createSession("branch-lanes"),
  );
  const graph = buildAgentGraph(state);
  const rootId = graph.roots[0]!;
  const root = state.agents[rootId]!;
  const branches = graph.edges.filter((edge) => edge.from === rootId);
  const laneCount = width < 96 ? 2 : 3;
  const [offset, setOffset] = useState(0);
  const visible = branches.slice(offset, offset + laneCount);
  useKeyboard((event) => {
    if (event.name === "right")
      setOffset((current) =>
        Math.min(current + 1, branches.length - laneCount),
      );
    if (event.name === "left") setOffset((current) => Math.max(0, current - 1));
  });
  return (
    <box
      style={{
        width: "100%",
        height: "100%",
        flexDirection: "column",
        backgroundColor: palette.background,
      }}
    >
      <box style={{ height: 1, paddingLeft: 1 }}>
        <text fg={palette.accent}>
          GRAFT / BRANCH LANES · {graph.nodes.length} agents
        </text>
      </box>
      <Panel title="ROOT" height={4}>
        <text fg={palette.accent}>
          ◆ {statusAppearance[root.status].marker} {root.id} {root.name}
        </text>
        <text fg={palette.muted}>{branches.length} concurrent branches</text>
      </Panel>
      <box style={{ height: 1, paddingLeft: 1 }}>
        <text fg={palette.muted}>└─ BRANCHES FROM {root.id}</text>
      </box>
      <box style={{ flexGrow: 1, flexDirection: "row", columnGap: 1 }}>
        {visible.map((edge, index) => {
          const agent = state.agents[edge.to]!;
          const children = graph.edges
            .filter((item) => item.from === agent.id)
            .map((item) => ({
              agent: state.agents[item.to]!,
              kind: item.kind,
            }));
          const task = agent.relationships.find((item) => item.task)?.task;
          return (
            <Panel
              key={agent.id}
              title={`BRANCH ${offset + index + 1}`}
              focused={index === 0}
              width={`${Math.floor(99 / laneCount)}%`}
              height="100%"
            >
              <text fg={palette.accent}>
                {statusAppearance[agent.status].marker} {agent.id} {agent.name}
              </text>
              <text fg={palette.muted}>{agent.status}</text>
              {task && <text fg={palette.text}>{task}</text>}
              {children.map((child) => (
                <text key={child.agent.id} fg={palette.text}>
                  {child.kind === "fork" ? "↗" : "└"}{" "}
                  {statusAppearance[child.agent.status].marker} {child.agent.id}{" "}
                  {child.agent.name}
                </text>
              ))}
            </Panel>
          );
        })}
      </box>
      <box style={{ height: 1, paddingLeft: 1 }}>
        <text fg={palette.muted}>
          ←→ browse branches · {offset + 1}–
          {Math.min(offset + laneCount, branches.length)} / {branches.length}
        </text>
      </box>
    </box>
  );
}

const outputDir = resolve(".local/interface-renders");
await mkdir(outputDir, { recursive: true });
for (const workers of [0, 50]) {
  for (const [width, height] of [
    [52, 20],
    [110, 30],
  ]) {
    const setup = await testRender(<BranchLanes workers={workers} />, {
      width,
      height,
    });
    try {
      await setup.renderOnce();
      const frame = setup.captureCharFrame();
      await writeFile(
        resolve(outputDir, `lanes-${workers + 6}-${width}x${height}.txt`),
        frame,
      );
      if (!frame.includes("A001") || !frame.includes("BRANCH 1"))
        throw new Error("Lane overview lost the root or first branch");
      await act(async () => setup.mockInput.pressArrow("right"));
      await setup.flush();
      if (!setup.captureCharFrame().includes("BRANCH 2"))
        throw new Error("Lane navigation did not advance");
    } finally {
      await act(async () => setup.dispose());
    }
  }
}
console.log(`Branch lane frames: ${outputDir}`);
