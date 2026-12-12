/** @jsxImportSource @opentui/react */
import { act, useState, type ReactNode } from "react";
import { useKeyboard } from "@opentui/react";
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
const agents = graph.nodes;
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
}: {
  selected: number;
  compact?: boolean;
  limit?: number;
}) {
  return (
    <>
      {agents.slice(0, limit).map((agent, index) => {
        const edge = graph.edges.find((item) => item.to === agent.id);
        const marker =
          agent.status === "completed"
            ? "✓"
            : agent.status === "approval"
              ? "!"
              : agent.status === "unknown"
                ? "?"
                : "●";
        const prefix = edge
          ? edge.kind === "native"
            ? "  ├"
            : edge.kind === "fork"
              ? "  ╰"
              : " ├"
          : "◆";
        const line = `${index === selected ? "›" : " "} ${prefix} ${marker} ${agent.id} ${agent.name}${compact ? "" : `  ${agent.status}`}`;
        return (
          <text
            key={agent.id}
            fg={index === selected ? palette.accent : palette.text}
          >
            {line}
          </text>
        );
      })}
      {agents.length > limit && (
        <text fg={palette.muted}> +{agents.length - limit} more agents</text>
      )}
    </>
  );
}

function Transcript({ compact = false }: { compact?: boolean }) {
  return (
    <>
      <text fg={palette.muted}>YOU · main</text>
      <text fg={palette.text}>
        Implement authentication across the service.
      </text>
      <text fg={palette.muted}>A001 · Main</text>
      <text fg={palette.text}>
        I split the work into authentication, data, and tests.
      </text>
      <text fg={palette.accent}>A003 · Database ✓</text>
      <text fg={palette.text}>Mapping the existing schema before changes.</text>
      {!compact && (
        <>
          <text fg={palette.warning}>A002 · Authentication ! approval</text>
          <text fg={palette.text}>Modify src/auth.ts</text>
          <text fg={palette.muted}>A005 · Security ●</text>
          <text fg={palette.text}>Checking authorization paths…</text>
        </>
      )}
    </>
  );
}

function Inspector({ selected }: { selected: number }) {
  const agent = agents[selected]!;
  const relation = graph.edges.find((edge) => edge.to === agent.id);
  const runningTools = Object.values(state.tools).filter(
    (tool) => tool.agentId === agent.id && tool.state === "running",
  ).length;
  const approvals = Object.values(state.approvals).filter(
    (approval) => approval.agentId === agent.id && approval.state === "pending",
  ).length;
  return (
    <>
      <text fg={palette.accent}>
        {agent.id} {agent.name} · {agent.status}
      </text>
      <text fg={palette.muted}>
        {relation ? `${relation.kind} from ${relation.from}` : "Primary thread"}
      </text>
      <text fg={palette.text}>Overview Output Tools Changes</text>
      <text fg={palette.muted}>
        {runningTools} tools running {approvals} approvals pending
      </text>
    </>
  );
}

function Prototype({ variant, width }: { variant: Variant; width: number }) {
  const [focus, setFocus] = useState(
    variant === "conversation" ? "conversation" : "graph",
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
        {`FOCUS ${variant === "operations" && focus === "conversation" ? "DETAIL" : focus.toUpperCase()}   Tab switch focus   ↑↓ select agent   Enter inspect   Ctrl+P commands`}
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
      {variant === "conversation" && (
        <>
          <box
            style={{ flexGrow: 1, flexDirection: narrow ? "column" : "row" }}
          >
            <Panel
              title="CONVERSATION"
              focused={focus === "conversation"}
              width={narrow ? "100%" : "65%"}
              height={narrow ? "60%" : "100%"}
            >
              <Transcript />
            </Panel>
            <Panel
              title="AGENTS"
              focused={focus === "graph"}
              width={narrow ? "100%" : "35%"}
              height={narrow ? "40%" : "100%"}
            >
              <AgentRows selected={selected} compact limit={narrow ? 4 : 8} />
            </Panel>
          </box>
          {!narrow && (
            <Panel title="INSPECT" height={6}>
              <Inspector selected={selected} />
            </Panel>
          )}
        </>
      )}
      {variant === "operations" && (
        <>
          <box
            style={{ flexGrow: 1, flexDirection: narrow ? "column" : "row" }}
          >
            <Panel
              title="AGENT GRAPH"
              focused={focus === "graph"}
              width={narrow ? "100%" : "45%"}
              height={narrow ? "60%" : "100%"}
            >
              <AgentRows selected={selected} limit={12} />
            </Panel>
            <Panel
              title="AGENT DETAIL"
              focused={focus === "conversation"}
              width={narrow ? "100%" : "55%"}
              height={narrow ? "40%" : "100%"}
            >
              <Inspector selected={selected} />
            </Panel>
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
            <text fg={palette.accent}>Conversation</text>
            <text fg={palette.muted}> Agents Changes Activity</text>
          </box>
          <Panel title="CONVERSATION" focused height="100%">
            <Transcript />
          </Panel>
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

const outputDir = resolve(".local/interface-renders");
await mkdir(outputDir, { recursive: true });
for (const variant of ["conversation", "operations", "focus"] as Variant[]) {
  for (const [width, height] of [
    [52, 20],
    [110, 30],
  ]) {
    const setup = await testRender(
      <Prototype variant={variant} width={width} />,
      { width, height },
    );
    try {
      await setup.renderOnce();
      const frame = setup.captureCharFrame();
      const target = resolve(outputDir, `${variant}-${width}x${height}.txt`);
      await writeFile(target, frame);
      console.log(`${variant} ${width}x${height}: ${target}\n${frame}`);
      if (variant === "operations" && width === 110) {
        await act(async () => {
          setup.mockInput.pressArrow("down");
        });
        await setup.flush();
        const selectedFrame = setup.captureCharFrame();
        await writeFile(
          resolve(outputDir, "operations-selected.txt"),
          selectedFrame,
        );
        if (!selectedFrame.includes("›  ├ ● A002")) {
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
      }
    } finally {
      await setup.dispose();
    }
  }
}
