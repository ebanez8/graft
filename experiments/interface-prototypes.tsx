/** @jsxImportSource @opentui/react */
import { act, useState, type ReactNode } from "react";
import { useKeyboard, useTerminalDimensions } from "@opentui/react";
import { testRender } from "@opentui/react/test-utils";
import { writeFile, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { createDemoEvents } from "../../src/backend/simulated.ts";
import { buildAgentGraph } from "../../src/session/graph.ts";
import { createSession, reduceSession } from "../../src/session/model.ts";

// Copy into .local/opentui-probe before running so JSX resolves the local
// OpenTUI installation. This is a layout experiment, not the shipping UI.
const state = createDemoEvents("interface-demo").reduce(
  reduceSession,
  createSession("interface-demo"),
);
const graph = buildAgentGraph(state);
function orderedGraphRows(sourceGraph: typeof graph) {
  const byId = new Map(sourceGraph.nodes.map((agent) => [agent.id, agent]));
  const parent = new Map<string, string>();
  const children = new Map<string, string[]>();
  for (const edge of sourceGraph.edges) {
    if (parent.has(edge.to)) continue;
    parent.set(edge.to, edge.from);
    children.set(edge.from, [...(children.get(edge.from) ?? []), edge.to]);
  }
  const rows: Array<{ agent: (typeof graph.nodes)[number]; prefix: string }> =
    [];
  function visit(id: string, indent: string, last: boolean, root: boolean) {
    const agent = byId.get(id);
    if (!agent) return;
    rows.push({ agent, prefix: root ? "◆" : `${indent}${last ? "└" : "├"}─` });
    const nextIndent = root ? "" : indent + (last ? "  " : "│ ");
    const descendants = children.get(id) ?? [];
    descendants.forEach((child, index) =>
      visit(child, nextIndent, index === descendants.length - 1, false),
    );
  }
  sourceGraph.nodes
    .filter((agent) => !parent.has(agent.id))
    .forEach((agent) => visit(agent.id, "", true, true));
  return rows;
}
const graphRows = orderedGraphRows(graph);
const agents = graphRows.map((row) => row.agent);
const pendingApprovals = Object.values(state.approvals).filter(
  (item) => item.state === "pending",
).length;
const activeAgents = agents.filter((agent) =>
  ["running", "tool", "approval", "thinking"].includes(agent.status),
).length;
type Variant = "conversation" | "operations" | "focus";

const palette = {
  background: "#101319",
  panel: "#171c25",
  border: "#38414d",
  accent: "#83d4bd",
  text: "#dce3e8",
  muted: "#86939f",
  warning: "#e0ba78",
};

function Panel({
  title,
  focused,
  children,
  width,
  height,
}: {
  title: string;
  focused?: boolean;
  children: ReactNode;
  width?: number | string;
  height?: number | string;
}) {
  return (
    <box
      title={title}
      style={{
        border: true,
        borderColor: focused ? palette.accent : palette.border,
        backgroundColor: palette.panel,
        flexDirection: "column",
        width,
        height,
        paddingLeft: 1,
        paddingRight: 1,
      }}
    >
      {children}
    </box>
  );
}

function AgentRows({
  selected,
  compact = false,
  limit = 10,
  rows = graphRows,
  sourceGraph = graph,
}: {
  selected: number;
  compact?: boolean;
  limit?: number;
  rows?: typeof graphRows;
  sourceGraph?: typeof graph;
}) {
  const start = Math.max(
    0,
    Math.min(selected - Math.floor(limit / 2), rows.length - limit),
  );
  return (
    <>
      {start > 0 && <text fg={palette.muted}>↑ {start} earlier agents</text>}
      {rows.slice(start, start + limit).map(({ agent, prefix }, index) => {
        const marker =
          agent.status === "completed"
            ? "✓"
            : agent.status === "approval"
              ? "!"
              : agent.status === "unknown"
                ? "?"
                : "●";
        const relation = sourceGraph.edges.find((edge) => edge.to === agent.id);
        const kind =
          relation?.kind === "fork"
            ? " ↗"
            : relation?.kind === "native"
              ? " ◇"
              : "";
        const line = `${index + start === selected ? "›" : " "} ${prefix} ${marker} ${agent.id} ${agent.name}${kind}${compact ? "" : `  ${agent.status}`}`;
        return (
          <text
            key={agent.id}
            fg={index + start === selected ? palette.accent : palette.text}
          >
            {line}
          </text>
        );
      })}
      {start + limit < rows.length && (
        <text fg={palette.muted}>
          ↓ {rows.length - start - limit} later agents
        </text>
      )}
    </>
  );
}

function Transcript({ compact = false }: { compact?: boolean }) {
  const messages = Object.values(state.messages).slice(0, compact ? 3 : 5);
  const approvals = Object.values(state.approvals).filter(
    (item) => item.state === "pending",
  );
  return (
    <>
      {messages.map((message) => {
        const agent = state.agents[message.agentId];
        const label =
          message.role === "user" ? "YOU" : `${agent?.id} · ${agent?.name}`;
        return (
          <box key={message.itemId} style={{ flexDirection: "column" }}>
            <text fg={message.role === "user" ? palette.muted : palette.accent}>
              {label}
            </text>
            <text fg={palette.text}>
              {message.text}
              {message.completed ? "" : "…"}
            </text>
          </box>
        );
      })}
      {!compact &&
        approvals.map((approval) => (
          <box key={approval.requestId} style={{ flexDirection: "column" }}>
            <text fg={palette.warning}>
              {approval.agentId} · approval needed
            </text>
            <text fg={palette.text}>{approval.summary}</text>
          </box>
        ))}
    </>
  );
}

function Inspector({ selected }: { selected: number }) {
  const agent = agents[selected]!;
  const relation = graph.edges.find((edge) => edge.to === agent.id);
  const task = agent.relationships.find((item) => item.task)?.task;
  const tools = Object.values(state.tools).filter(
    (tool) => tool.agentId === agent.id,
  );
  const approvals = Object.values(state.approvals).filter(
    (approval) => approval.agentId === agent.id && approval.state === "pending",
  );
  const messages = Object.values(state.messages).filter(
    (message) => message.agentId === agent.id && message.role === "assistant",
  );
  const children = graph.edges.filter((edge) => edge.from === agent.id).length;
  return (
    <>
      <text fg={palette.accent}>
        {agent.id} {agent.name} · {agent.status}
      </text>
      <text fg={palette.muted}>
        {relation ? `${relation.kind} from ${relation.from}` : "Primary thread"}{" "}
        · {children} children
      </text>
      {task && <text fg={palette.text}>{task}</text>}
      {approvals.map((approval) => (
        <text key={approval.requestId} fg={palette.warning}>
          ! {approval.summary}
        </text>
      ))}
      {tools.map((tool) => (
        <text
          key={tool.itemId}
          fg={tool.state === "running" ? palette.accent : palette.muted}
        >
          {tool.state === "completed"
            ? "✓"
            : tool.state === "running"
              ? "●"
              : "×"}{" "}
          {tool.summary}
        </text>
      ))}
      {messages.map((message) => (
        <text key={message.itemId} fg={palette.text}>
          {message.text}
        </text>
      ))}
    </>
  );
}

function ActivityOverview() {
  const active = agents
    .filter((agent) => ["running", "tool", "approval"].includes(agent.status))
    .sort(
      (left, right) =>
        Number(right.status === "approval") -
        Number(left.status === "approval"),
    )
    .slice(0, 3);
  return (
    <>
      {active.map((agent) => {
        const approval = Object.values(state.approvals).find(
          (item) => item.agentId === agent.id && item.state === "pending",
        );
        const tool = Object.values(state.tools).find(
          (item) => item.agentId === agent.id && item.state === "running",
        );
        const message = Object.values(state.messages).find(
          (item) => item.agentId === agent.id && item.role === "assistant",
        );
        const summary =
          approval?.summary ??
          tool?.summary ??
          message?.text ??
          agent.relationships[0]?.task ??
          "Working";
        return (
          <box key={agent.id} style={{ flexDirection: "column" }}>
            <text
              fg={
                agent.status === "approval" ? palette.warning : palette.accent
              }
            >
              {agent.status === "approval" ? "!" : "●"} {agent.id} {agent.name}
            </text>
            <text fg={palette.muted}> {summary}</text>
          </box>
        );
      })}
    </>
  );
}

export function Prototype({ variant }: { variant: Variant }) {
  const { width } = useTerminalDimensions();
  const [focus, setFocus] = useState(
    variant === "operations" ? "graph" : "conversation",
  );
  const [selected, setSelected] = useState(0);
  useKeyboard((event) => {
    if (event.name === "tab" || event.name === "Tab")
      setFocus((current) => (current === "graph" ? "conversation" : "graph"));
    if (event.name === "down" || event.name === "ArrowDown")
      setSelected((current) => Math.min(current + 1, agents.length - 1));
    if (event.name === "up" || event.name === "ArrowUp")
      setSelected((current) => Math.max(current - 1, 0));
  });

  const narrow = width < 70;
  const header = (
    <box
      style={{
        height: 1,
        width: "100%",
        backgroundColor: palette.background,
        paddingLeft: 1,
      }}
    >
      <text fg={palette.accent}>
        {narrow
          ? `GRAFT / my-project  ·  ${agents.length} agents  !${pendingApprovals}`
          : `GRAFT  /  my-project                 CODEX        ${agents.length} agents  ·  ${pendingApprovals} approval`}
      </text>
    </box>
  );
  const prompt = (
    <Panel title="PROMPT" height={3} focused={focus === "prompt"}>
      <text fg={palette.muted}>❯ Send a message or type / for commands</text>
    </Panel>
  );
  const footer = (
    <box style={{ height: 1, paddingLeft: 1 }}>
      <text fg={palette.muted}>
        {`FOCUS ${variant === "operations" && focus === "conversation" ? "DETAIL" : focus.toUpperCase()}   Tab switch focus   ↑↓ select agent`}
      </text>
    </box>
  );

  return (
    <box
      style={{
        width: "100%",
        height: "100%",
        flexDirection: "column",
        backgroundColor: palette.background,
      }}
    >
      {header}
      {variant === "conversation" &&
        (narrow ? (
          <>
            <Panel
              title={focus === "conversation" ? "CONVERSATION" : "AGENTS"}
              focused
              height="100%"
            >
              {focus === "conversation" ? (
                <Transcript />
              ) : (
                <AgentRows selected={selected} limit={agents.length} />
              )}
            </Panel>
            <box style={{ height: 1, paddingLeft: 1 }}>
              <text fg={palette.warning}>
                {agents.length} agents · ! {pendingApprovals} approval
              </text>
            </box>
          </>
        ) : (
          <>
            <box style={{ flexGrow: 1, flexDirection: "row", columnGap: 1 }}>
              <Panel
                title="CONVERSATION"
                focused={focus === "conversation"}
                width="64%"
                height="100%"
              >
                <Transcript />
              </Panel>
              <Panel
                title="AGENTS"
                focused={focus === "graph"}
                width="35%"
                height="100%"
              >
                <AgentRows selected={selected} compact limit={8} />
              </Panel>
            </box>
            <Panel title="INSPECT" height={6}>
              <Inspector selected={selected} />
            </Panel>
          </>
        ))}
      {variant === "operations" && (
        <>
          <box
            style={{
              flexGrow: 1,
              flexDirection: narrow ? "column" : "row",
              columnGap: narrow ? 0 : 1,
            }}
          >
            <Panel
              title="AGENT GRAPH"
              focused={focus === "graph"}
              width={narrow ? "100%" : "44%"}
              height={narrow ? "60%" : "100%"}
            >
              <AgentRows selected={selected} limit={12} />
            </Panel>
            {narrow ? (
              <Panel
                title="AGENT DETAIL"
                focused={focus === "conversation"}
                width="100%"
                height="40%"
              >
                <Inspector selected={selected} />
              </Panel>
            ) : (
              <box
                style={{
                  width: "55%",
                  height: "100%",
                  flexDirection: "column",
                }}
              >
                <Panel
                  title="AGENT DETAIL"
                  focused={focus === "conversation"}
                  height="50%"
                >
                  <Inspector selected={selected} />
                </Panel>
                <Panel title="ACTIVE NOW" height="50%">
                  <ActivityOverview />
                </Panel>
              </box>
            )}
          </box>
          {!narrow && (
            <Panel title="MAIN CONVERSATION" height={6}>
              <Transcript compact />
            </Panel>
          )}
        </>
      )}
      {variant === "focus" && (
        <>
          <box style={{ height: 1, paddingLeft: 1 }}>
            <text fg={palette.accent}>
              {focus === "conversation"
                ? "[Conversation]  Agents"
                : "Conversation  [Agents]"}
            </text>
          </box>
          {focus === "conversation" ? (
            <Panel title="CONVERSATION" focused height="100%">
              <Transcript />
            </Panel>
          ) : (
            <Panel title="AGENTS" focused height="100%">
              <AgentRows selected={selected} limit={agents.length} />
            </Panel>
          )}
          <box style={{ height: 1, paddingLeft: 1 }}>
            <text fg={palette.warning}>
              ! {pendingApprovals} approval ● {activeAgents} active agents
            </text>
          </box>
        </>
      )}
      {prompt}
      {footer}
    </box>
  );
}

const stressState = createDemoEvents("graph-stress", 50).reduce(
  reduceSession,
  createSession("graph-stress"),
);
const stressGraph = buildAgentGraph(stressState);
const stressRows = orderedGraphRows(stressGraph);

function StressGraph() {
  const { width, height } = useTerminalDimensions();
  const [selected, setSelected] = useState(40);
  useKeyboard((event) => {
    if (event.name === "down")
      setSelected((current) => Math.min(current + 1, stressRows.length - 1));
    if (event.name === "up") setSelected((current) => Math.max(current - 1, 0));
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
          GRAFT / 56 AGENTS selected {stressRows[selected]?.agent.id}
        </text>
      </box>
      <Panel title="AGENT GRAPH" height="100%" focused>
        <AgentRows
          rows={stressRows}
          sourceGraph={stressGraph}
          selected={selected}
          limit={Math.max(3, height - 7)}
          compact={width < 70}
        />
      </Panel>
      <box style={{ height: 1, paddingLeft: 1 }}>
        <text fg={palette.muted}>
          ↑↓ navigate · viewport follows selection · {width}×{height}
        </text>
      </box>
    </box>
  );
}

if (import.meta.main) {
  const outputDir = resolve(".local/interface-renders");
  await mkdir(outputDir, { recursive: true });
  for (const variant of ["conversation", "operations", "focus"] as Variant[]) {
    for (const [width, height] of [
      [52, 20],
      [110, 30],
    ]) {
      const setup = await testRender(<Prototype variant={variant} />, {
        width,
        height,
      });
      try {
        await setup.renderOnce();
        const frame = setup.captureCharFrame();
        const target = resolve(outputDir, `${variant}-${width}x${height}.txt`);
        await writeFile(target, frame);
        console.log(`${variant} ${width}x${height}: ${target}\n${frame}`);
        if (variant === "operations" && width === 110) {
          const samples = setup
            .captureSpans()
            .lines.slice(0, 8)
            .map((line) =>
              line.spans
                .filter((span) => span.text.trim())
                .map((span) => ({
                  text: span.text.trim(),
                  fg: span.fg.toString(),
                  bg: span.bg.toString(),
                })),
            );
          await writeFile(
            resolve(outputDir, "operations-colors.json"),
            JSON.stringify(samples, null, 2),
          );
          await act(async () => {
            setup.mockInput.pressArrow("down");
          });
          await setup.flush();
          const selectedFrame = setup.captureCharFrame();
          await writeFile(
            resolve(outputDir, "operations-selected.txt"),
            selectedFrame,
          );
          if (
            !selectedFrame
              .split("\n")
              .some((line) => line.includes("›") && line.includes("A002"))
          ) {
            throw new Error(
              `ArrowDown did not select the next agent: ${selectedFrame.split("\n").find((line) => line.includes("A002"))}`,
            );
          }
          await act(async () => {
            setup.mockInput.pressTab();
          });
          await setup.flush();
          if (!setup.captureCharFrame().includes("FOCUS DETAIL")) {
            throw new Error("Tab did not move focus to agent detail");
          }
          setup.resize(52, 20);
          await setup.flush();
          const resizedFrame = setup.captureCharFrame();
          if (
            !resizedFrame.includes("GRAFT / my-project") ||
            !resizedFrame.includes("AGENT DETAIL")
          ) {
            throw new Error("Operations layout did not adapt after resize");
          }
          await writeFile(
            resolve(outputDir, "operations-resized.txt"),
            resizedFrame,
          );
        }
        if (variant === "focus" && width === 52) {
          await act(async () => {
            setup.mockInput.pressTab();
          });
          await setup.flush();
          const agentsFrame = setup.captureCharFrame();
          if (
            !agentsFrame.includes("[Agents]") ||
            !agentsFrame.includes("A005 Security")
          ) {
            throw new Error("Focused layout did not switch to the agent graph");
          }
          await writeFile(resolve(outputDir, "focus-agents.txt"), agentsFrame);
        }
      } finally {
        await setup.dispose();
      }
    }
  }

  const stress = await testRender(<StressGraph />, { width: 110, height: 30 });
  try {
    await stress.renderOnce();
    const wide = stress.captureCharFrame();
    await writeFile(resolve(outputDir, "graph-56-wide.txt"), wide);
    if (!wide.includes("›") || !wide.includes("A0"))
      throw new Error("Stress graph selection is not visible");
    stress.resize(52, 20);
    await stress.flush();
    const narrow = stress.captureCharFrame();
    await writeFile(resolve(outputDir, "graph-56-narrow.txt"), narrow);
    if (!narrow.includes("selected") || !narrow.includes("›"))
      throw new Error("Stress graph lost selection on resize");
    console.log(
      `graph stress 56 agents: ${resolve(outputDir, "graph-56-narrow.txt")}\n${narrow}`,
    );
  } finally {
    await stress.dispose();
  }
}
