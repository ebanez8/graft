import type { SessionState } from "../../session/model.js";
import { palette, statusAppearance } from "../tokens.js";

export function ActivityView({ session }: { session: SessionState }) {
  const active = Object.values(session.agents)
    .filter((agent) =>
      ["thinking", "running", "tool", "approval", "waiting"].includes(
        agent.status,
      ),
    )
    .sort(
      (left, right) =>
        Number(right.status === "approval") -
        Number(left.status === "approval"),
    )
    .slice(0, 3);
  if (active.length === 0)
    return <text fg={palette.muted}>No agents are active.</text>;

  const approvals = Object.values(session.approvals);
  const tools = Object.values(session.tools);
  const messages = Object.values(session.messages);
  return (
    <>
      {active.map((agent) => {
        const approval = approvals.find(
          (item) => item.agentId === agent.id && item.state === "pending",
        );
        const tool = tools.find(
          (item) => item.agentId === agent.id && item.state === "running",
        );
        const message = messages
          .filter(
            (item) => item.agentId === agent.id && item.role === "assistant",
          )
          .at(-1);
        const summary =
          approval?.summary ??
          tool?.summary ??
          message?.text ??
          agent.relationships.find((item) => item.task)?.task ??
          statusAppearance[agent.status].label;
        return (
          <box key={agent.id} style={{ flexDirection: "column" }}>
            <text fg={statusAppearance[agent.status].color}>
              {statusAppearance[agent.status].marker} {agent.id} {agent.name}
            </text>
            <text fg={palette.muted}> {summary}</text>
          </box>
        );
      })}
    </>
  );
}
