import type { AgentGraph } from "../../session/graph.js";
import type { SessionState } from "../../session/model.js";
import { palette, statusAppearance } from "../tokens.js";

export interface AgentInspectorProps {
  session: SessionState;
  graph: AgentGraph;
  agentId: string | null;
}

export function AgentInspector({
  session,
  graph,
  agentId,
}: AgentInspectorProps) {
  const agent = agentId ? session.agents[agentId] : undefined;
  if (!agent)
    return <text fg={palette.muted}>Select an agent to inspect.</text>;

  const parent = graph.edges.find((edge) => edge.to === agent.id);
  const childCount = graph.edges.filter(
    (edge) => edge.from === agent.id,
  ).length;
  const task = agent.relationships.find(
    (relationship) => relationship.task,
  )?.task;
  const approvals = Object.values(session.approvals).filter(
    (approval) => approval.agentId === agent.id && approval.state === "pending",
  );
  const tools = Object.values(session.tools)
    .filter((tool) => tool.agentId === agent.id)
    .slice(-3);
  const message = Object.values(session.messages)
    .filter((entry) => entry.agentId === agent.id && entry.role === "assistant")
    .at(-1);

  return (
    <>
      <text fg={palette.accent}>
        {statusAppearance[agent.status].marker} {agent.id} {agent.name} ·{" "}
        {statusAppearance[agent.status].label}
      </text>
      <text fg={palette.muted}>
        {parent ? `${parent.kind} from ${parent.from}` : "Primary thread"} ·{" "}
        {childCount} children
      </text>
      {task && <text fg={palette.text}>{task}</text>}
      {approvals.map((approval) => (
        <text key={approval.requestId} fg={palette.warning}>
          ! {approval.summary}
        </text>
      ))}
      {tools.map((tool) => (
        <text key={`${tool.turnId}:${tool.itemId}`} fg={palette.muted}>
          {tool.state === "running" ? "●" : tool.success ? "✓" : "×"}{" "}
          {tool.summary}
        </text>
      ))}
      {message && <text fg={palette.text}>{message.text}</text>}
    </>
  );
}
