/** @jsxImportSource @opentui/react */
import { act, useRef, useState } from "react";
import type { ScrollBoxRenderable } from "@opentui/core";
import { useKeyboard, useTerminalDimensions } from "@opentui/react";
import { testRender } from "@opentui/react/test-utils";
import { writeFile, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { createDemoEvents } from "../src/backend/simulated.ts";
import { buildAgentGraph } from "../src/session/graph.ts";
import { graphTreeRows } from "../src/session/graph-layout.ts";
import { createSession, reduceSession } from "../src/session/model.ts";
import { Panel } from "../src/ui/components/panel.tsx";
import { palette, statusAppearance } from "../src/ui/tokens.ts";

// This is a layout experiment, not the shipping UI.
const state = createDemoEvents("interface-demo").reduce(
  reduceSession,
  createSession("interface-demo"),
);
const graph = buildAgentGraph(state);
const graphRows = graphTreeRows(graph);
const agents = graphRows.map((row) => row.agent);
const pendingApprovals = Object.values(state.approvals).filter(
  (item) => item.state === "pending",
).length;
const activeAgents = agents.filter((agent) =>
  ["running", "tool", "approval", "thinking"].includes(agent.status),
).length;
type Variant = "conversation" | "operations" | "focus";

function AgentRows({
  selected,
  compact = false,
  limit = 10,
  rows = graphRows,
  onSelect,
}: {
  selected: number;
  compact?: boolean;
  limit?: number;
  rows?: typeof graphRows;
  onSelect?: (index: number) => void;
}) {
  const start = Math.max(
    0,
    Math.min(selected - Math.floor(limit / 2), rows.length - limit),
  );
  return (
    <>
      {start > 0 && <text fg={palette.muted}>↑ {start} earlier agents</text>}
      {rows.slice(start, start + limit).map((row, index) => {
        const { agent, prefix } = row;
        const marker = statusAppearance[agent.status].marker;
        const relation = row.parentEdge;
        const kind =
          relation?.kind === "fork"
            ? " ↗"
            : relation?.kind === "native"
              ? " ◇"
              : "";
        const extra = row.alternateParents.length
          ? ` +${row.alternateParents.length} links`
          : "";
        const collapsed = row.collapsed ? ` [${row.childCount}]` : "";
        const line = `${index + start === selected ? "›" : " "} ${prefix} ${marker} ${agent.id} ${agent.name}${kind}${collapsed}${extra}${compact ? "" : `  ${agent.status}`}`;
        return (
          <text
            key={agent.id}
            fg={index + start === selected ? palette.accent : palette.text}
            onMouseDown={() => onSelect?.(index + start)}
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

  const narrow = width < 96;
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
                <AgentRows
                  selected={selected}
                  limit={agents.length}
                  onSelect={(index) => {
                    setSelected(index);
                    setFocus("graph");
                  }}
                />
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
                <AgentRows
                  selected={selected}
                  compact
                  limit={8}
                  onSelect={(index) => {
                    setSelected(index);
                    setFocus("graph");
                  }}
                />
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
              <AgentRows
                selected={selected}
                limit={12}
                onSelect={(index) => {
                  setSelected(index);
                  setFocus("graph");
                }}
              />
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
              <AgentRows
                selected={selected}
                limit={agents.length}
                onSelect={(index) => {
                  setSelected(index);
                  setFocus("graph");
                }}
              />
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

function StressGraph() {
  const { width, height } = useTerminalDimensions();
  const [selected, setSelected] = useState(40);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const stressRows = graphTreeRows(stressGraph, collapsed);
  useKeyboard((event) => {
    if (event.name === "down")
      setSelected((current) => Math.min(current + 1, stressRows.length - 1));
    if (event.name === "up") setSelected((current) => Math.max(current - 1, 0));
    if (event.name === "left" || event.name === "right") {
      const id = stressRows[selected]?.agent.id;
      if (!id) return;
      setCollapsed((current) => {
        const next = new Set(current);
        if (event.name === "left") next.add(id);
        else next.delete(id);
        return next;
      });
    }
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
          selected={selected}
          onSelect={setSelected}
          limit={Math.max(3, height - 7)}
          compact={width < 70}
        />
      </Panel>
      <box style={{ height: 1, paddingLeft: 1 }}>
        <text fg={palette.muted}>
          ↑↓ navigate · ← collapse → expand · {width}×{height}
        </text>
      </box>
    </box>
  );
}

let longState = createSession("long-conversation");
longState = reduceSession(longState, {
  kind: "agent.observed",
  sessionId: "long-conversation",
  backend: "simulated",
  at: "2026-01-01T12:00:00Z",
  threadId: "main",
  name: "Main",
});
for (let index = 0; index < 120; index += 1) {
  longState = reduceSession(longState, {
    kind: "message.completed",
    sessionId: "long-conversation",
    backend: "simulated",
    at: new Date(
      Date.parse("2026-01-01T12:00:00Z") + index * 1000,
    ).toISOString(),
    threadId: "main",
    turnId: "long-turn",
    itemId: `message-${index}`,
    text: `Step ${String(index + 1).padStart(3, "0")} · Checking the service boundary and authorization flow.`,
  });
}
const longMessages = Object.values(longState.messages);

function LongConversation() {
  const [focus, setFocus] = useState<"conversation" | "graph">("conversation");
  const [selected, setSelected] = useState(0);
  const transcript = useRef<ScrollBoxRenderable | null>(null);
  useKeyboard((event) => {
    if (event.name === "tab")
      setFocus((current) =>
        current === "conversation" ? "graph" : "conversation",
      );
    if (event.name === "down") {
      if (focus === "conversation" && transcript.current)
        transcript.current.scrollTop += 3;
      else setSelected((current) => Math.min(current + 1, agents.length - 1));
    }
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
          GRAFT / LONG CONVERSATION · focus {focus} · selected{" "}
          {agents[selected]?.id}
        </text>
      </box>
      <box style={{ flexGrow: 1, flexDirection: "row", columnGap: 1 }}>
        <Panel
          title="CONVERSATION"
          focused={focus === "conversation"}
          width="65%"
          height="100%"
        >
          <scrollbox
            ref={transcript}
            focused={focus === "conversation"}
            scrollY
            style={{ width: "100%", height: "100%", flexDirection: "column" }}
          >
            {longMessages.map((message) => (
              <text key={message.itemId} fg={palette.text}>
                {message.text}
              </text>
            ))}
          </scrollbox>
        </Panel>
        <Panel
          title="AGENTS"
          focused={focus === "graph"}
          width="34%"
          height="100%"
        >
          <AgentRows
            selected={selected}
            compact
            limit={agents.length}
            onSelect={(index) => {
              setSelected(index);
              setFocus("graph");
            }}
          />
        </Panel>
      </box>
      <box style={{ height: 1, paddingLeft: 1 }}>
        <text fg={palette.muted}>
          Tab switch focus · ↓ scroll conversation or select agent
        </text>
      </box>
    </box>
  );
}

const approvalEvents = createDemoEvents("approval-queue");
const approvalCutoff = approvalEvents.findIndex(
  (event) => event.kind === "approval.resolved",
);
const approvalState = approvalEvents
  .slice(0, approvalCutoff)
  .reduce(reduceSession, createSession("approval-queue"));
const approvalRequests = Object.values(approvalState.approvals);
const approvalGraphRows = graphTreeRows(buildAgentGraph(approvalState));

function ApprovalQueue({
  presentation,
}: {
  presentation: "split" | "centered";
}) {
  const { width, height } = useTerminalDimensions();
  const narrow = width < 96;
  const [selected, setSelected] = useState(0);
  const [decisions, setDecisions] = useState<
    Record<string, "approved" | "declined">
  >({});
  const request = approvalRequests[selected]!;
  const remaining = approvalRequests.filter(
    (item) => !decisions[String(item.requestId)],
  ).length;
  useKeyboard((event) => {
    if (event.name === "down")
      setSelected((current) =>
        Math.min(current + 1, approvalRequests.length - 1),
      );
    if (event.name === "up") setSelected((current) => Math.max(current - 1, 0));
    if (event.name === "d" || event.name === "a") {
      setDecisions((current) => ({
        ...current,
        [String(request.requestId)]:
          event.name === "d" ? "declined" : "approved",
      }));
    }
  });
  if (presentation === "centered") {
    const dialogWidth = Math.min(width - 2, 76);
    const dialogHeight = narrow ? 12 : 9;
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
          <text fg={palette.accent}>GRAFT / my-project · SIMULATED</text>
        </box>
        <box style={{ height: 1, paddingLeft: 1 }}>
          <text fg={palette.muted}>
            {Object.keys(approvalState.agents).length} agents · {remaining}{" "}
            decisions waiting
          </text>
        </box>
        <box style={{ flexGrow: 1, flexDirection: "row", columnGap: 1 }}>
          <Panel
            title="CONVERSATION"
            width={narrow ? "100%" : "64%"}
            height="100%"
          >
            {Object.values(approvalState.messages)
              .slice(0, 5)
              .map((message) => (
                <box key={message.itemId} style={{ flexDirection: "column" }}>
                  <text fg={palette.muted}>
                    {message.role === "user"
                      ? "YOU"
                      : `${message.agentId} · ${approvalState.agents[message.agentId]?.name}`}
                  </text>
                  <text fg={palette.text}>{message.text}</text>
                </box>
              ))}
          </Panel>
          {!narrow && (
            <Panel title="AGENTS" width="35%" height="100%">
              <AgentRows rows={approvalGraphRows} selected={0} compact />
            </Panel>
          )}
        </box>
        <box
          style={{
            position: "absolute",
            zIndex: 10,
            top: Math.max(3, Math.floor((height - dialogHeight) / 2)),
            left: Math.max(1, Math.floor((width - dialogWidth) / 2)),
            width: dialogWidth,
            height: dialogHeight,
          }}
        >
          <Panel
            title={`APPROVALS · ${remaining} PENDING`}
            width="100%"
            height="100%"
            focused
          >
            <box
              style={{
                flexDirection: narrow ? "column" : "row",
                width: "100%",
                height: "100%",
                columnGap: narrow ? 0 : 2,
              }}
            >
              <box
                style={{
                  width: narrow ? "100%" : "34%",
                  height: narrow ? 5 : "100%",
                  flexDirection: "column",
                }}
              >
                <text fg={palette.muted}>REQUESTS</text>
                {approvalRequests.map((item, index) => (
                  <text
                    key={item.requestId}
                    fg={index === selected ? palette.accent : palette.text}
                    onMouseDown={() => setSelected(index)}
                  >
                    {index === selected ? "›" : " "}{" "}
                    {decisions[String(item.requestId)] ? "✓" : "!"}{" "}
                    {item.agentId} {item.kind}
                  </text>
                ))}
              </box>
              <box style={{ flexGrow: 1, flexDirection: "column" }}>
                <text fg={palette.muted}>SELECTED REQUEST</text>
                <text fg={palette.accent}>
                  {request.agentId} ·{" "}
                  {approvalState.agents[request.agentId]?.name}
                </text>
                <text fg={palette.text}>{request.summary}</text>
                <text fg={palette.muted}>
                  {request.kind} · turn {request.turnId}
                </text>
                <text fg={palette.warning}>
                  {decisions[String(request.requestId)]
                    ? `SIMULATED ${decisions[String(request.requestId)]}`
                    : "Awaiting your decision"}
                </text>
              </box>
            </box>
          </Panel>
        </box>
        <box style={{ height: 1, paddingLeft: 1 }}>
          <text fg={palette.muted}>↑↓ select · A approve once · D decline</text>
        </box>
      </box>
    );
  }
  const list = (
    <Panel
      title={`REQUESTS · ${remaining} PENDING`}
      width={narrow ? "100%" : "40%"}
      height={narrow ? 7 : "100%"}
      focused
    >
      {approvalRequests.map((item, index) => (
        <text
          key={item.requestId}
          fg={index === selected ? palette.accent : palette.text}
          onMouseDown={() => setSelected(index)}
        >
          {index === selected ? "›" : " "}{" "}
          {decisions[String(item.requestId)] ? "✓" : "!"} {item.agentId}{" "}
          {item.kind}
        </text>
      ))}
    </Panel>
  );
  const detail = (
    <Panel
      title="APPROVAL DETAIL"
      width={narrow ? "100%" : "60%"}
      height={narrow ? "100%" : "100%"}
    >
      <text fg={palette.accent}>
        {request.agentId} · {approvalState.agents[request.agentId]?.name}
      </text>
      <text fg={palette.muted}>
        {request.kind} · turn {request.turnId}
      </text>
      <text fg={palette.text}>{request.summary}</text>
      <text fg={palette.warning}>
        {decisions[String(request.requestId)]
          ? `SIMULATED ${decisions[String(request.requestId)]}`
          : "Awaiting your decision"}
      </text>
      <text fg={palette.muted}>A approve once D decline</text>
    </Panel>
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
      <box style={{ height: 1, paddingLeft: 1 }}>
        <text fg={palette.accent}>GRAFT / APPROVAL QUEUE · SIMULATED</text>
      </box>
      <box
        style={{
          flexGrow: 1,
          flexDirection: narrow ? "column" : "row",
          columnGap: narrow ? 0 : 1,
        }}
      >
        {list}
        {detail}
      </box>
      <box style={{ height: 1, paddingLeft: 1 }}>
        <text fg={palette.muted}>
          ↑↓ select request A approve once D decline · no automatic decision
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
          const beforeClick = setup.captureCharFrame().split("\n");
          const testRow = beforeClick.findIndex((line) =>
            line.includes("A004 Tests"),
          );
          if (testRow < 0)
            throw new Error("Tests agent is not visible for mouse selection");
          await act(async () => {
            await setup.mockMouse.click(17, testRow);
          });
          await setup.flush();
          if (!setup.captureCharFrame().includes("A004 Tests · approval")) {
            throw new Error("Mouse click did not select Tests");
          }
          await act(async () => {
            setup.resize(52, 20);
          });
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
        await act(async () => {
          await setup.dispose();
        });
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
    await act(async () => {
      stress.resize(52, 20);
    });
    await stress.flush();
    const narrow = stress.captureCharFrame();
    await writeFile(resolve(outputDir, "graph-56-narrow.txt"), narrow);
    if (!narrow.includes("selected") || !narrow.includes("›"))
      throw new Error("Stress graph lost selection on resize");
    await act(async () => {
      for (let index = 0; index < 40; index += 1)
        stress.mockInput.pressArrow("up");
    });
    await stress.flush();
    if (!stress.captureCharFrame().includes("selected A001"))
      throw new Error("Graph navigation did not reach the root");
    await act(async () => {
      stress.mockInput.pressArrow("left");
    });
    await stress.flush();
    const collapsedFrame = stress.captureCharFrame();
    await writeFile(
      resolve(outputDir, "graph-56-collapsed.txt"),
      collapsedFrame,
    );
    if (!collapsedFrame.includes("[53]") || collapsedFrame.includes("A002"))
      throw new Error("Root collapse did not hide descendants");
    await act(async () => {
      stress.mockInput.pressArrow("right");
    });
    await stress.flush();
    if (stress.captureCharFrame().includes("[53]"))
      throw new Error("Root expansion did not restore descendants");
    console.log(
      `graph stress 56 agents: ${resolve(outputDir, "graph-56-narrow.txt")}\n${narrow}`,
    );
  } finally {
    await act(async () => {
      await stress.dispose();
    });
  }

  const long = await testRender(<LongConversation />, {
    width: 110,
    height: 30,
  });
  try {
    await long.renderOnce();
    const initial = long.captureCharFrame();
    await writeFile(
      resolve(outputDir, "long-conversation-initial.txt"),
      initial,
    );
    await act(async () => {
      long.mockInput.pressArrow("down");
    });
    await long.flush();
    const scrolled = long.captureCharFrame();
    await writeFile(
      resolve(outputDir, "long-conversation-scrolled.txt"),
      scrolled,
    );
    if (initial === scrolled || !scrolled.includes("selected A001"))
      throw new Error("Conversation did not scroll independently");
    await act(async () => {
      long.mockInput.pressTab();
    });
    await long.flush();
    await act(async () => {
      long.mockInput.pressArrow("down");
    });
    await long.flush();
    const graphSelected = long.captureCharFrame();
    if (!graphSelected.includes("selected A002"))
      throw new Error("Graph did not receive contextual ArrowDown");
    await act(async () => {
      await long.mockMouse.scroll(10, 10, "down");
    });
    await long.flush();
    if (long.captureCharFrame() === graphSelected)
      throw new Error("Mouse wheel did not scroll the transcript");
    console.log(
      `long conversation scrolled: ${resolve(outputDir, "long-conversation-scrolled.txt")}`,
    );
  } finally {
    await act(async () => {
      await long.dispose();
    });
  }

  for (const presentation of ["split", "centered"] as const) {
    for (const [width, height] of [
      [52, 20],
      [110, 30],
    ]) {
      const approvals = await testRender(
        <ApprovalQueue presentation={presentation} />,
        { width, height },
      );
      try {
        await approvals.renderOnce();
        const initial = approvals.captureCharFrame();
        await writeFile(
          resolve(
            outputDir,
            `approvals-${presentation}-${width}x${height}.txt`,
          ),
          initial,
        );
        if (!initial.includes("2 PENDING"))
          throw new Error("Approval queue lost a request");
        const requestRow = initial
          .split("\n")
          .findIndex((line) => line.includes("A004 command"));
        const requestLine = initial.split("\n")[requestRow];
        const requestColumn = requestLine?.indexOf("A004 command");
        if (requestRow < 0 || requestColumn === undefined || requestColumn < 0)
          throw new Error("Second approval is not visible for mouse selection");
        await act(async () => {
          await approvals.mockMouse.click(requestColumn + 2, requestRow);
        });
        await approvals.flush();
        if (!approvals.captureCharFrame().includes("A004 · Tests"))
          throw new Error("Mouse did not select the second approval");
        await act(async () => {
          approvals.mockInput.pressArrow("up");
        });
        await approvals.flush();
        if (!approvals.captureCharFrame().includes("A002 · Authentication"))
          throw new Error("ArrowUp did not select the first approval");
        await act(async () => {
          approvals.mockInput.pressArrow("down");
        });
        await approvals.flush();
        if (!approvals.captureCharFrame().includes("A004 · Tests"))
          throw new Error("Approval selection did not change");
        await act(async () => {
          approvals.mockInput.pressKey("d");
        });
        await approvals.flush();
        if (
          !approvals.captureCharFrame().includes("SIMULATED declined") ||
          !approvals.captureCharFrame().includes("1 PENDING")
        ) {
          throw new Error("Explicit mock decline did not update the queue");
        }
        console.log(
          `approval queue ${presentation} ${width}x${height}: ${resolve(outputDir, `approvals-${presentation}-${width}x${height}.txt`)}`,
        );
      } finally {
        await act(async () => {
          await approvals.dispose();
        });
      }
    }
  }
}
