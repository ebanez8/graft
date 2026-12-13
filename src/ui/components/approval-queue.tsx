import type { ApprovalAction } from "../../session/events.js";
import type { Approval, SessionState } from "../../session/model.js";
import { palette } from "../tokens.js";
import { Panel } from "./panel.js";

const actionLabels: Record<ApprovalAction, string> = {
  "allow-once": "A Allow once",
  "allow-session": "S Allow session",
  deny: "D Deny",
  cancel: "X Cancel",
};

export function ApprovalQueue({
  session,
  approvals,
  selected,
  narrow,
  respondingIds,
  visibleCount,
  interactive,
  onSelect,
  onAction,
}: {
  session: SessionState;
  approvals: Approval[];
  selected: number;
  narrow: boolean;
  respondingIds: ReadonlySet<number | string>;
  visibleCount: number;
  interactive: boolean;
  onSelect: (index: number) => void;
  onAction: (action: ApprovalAction) => void;
}) {
  const current = approvals[selected] ?? approvals[0];
  const start = Math.max(
    0,
    Math.min(selected - 1, approvals.length - visibleCount),
  );
  const list = (
    <Panel title={`${approvals.length} PENDING`} focused height="100%">
      <scrollbox style={{ width: "100%", height: "100%" }}>
        {approvals
          .slice(start, start + visibleCount)
          .map((approval, offset) => (
            <box
              key={`${approval.agentId}:${approval.requestId}`}
              onMouseDown={() => onSelect(start + offset)}
            >
              <text
                fg={
                  start + offset === selected ? palette.accent : palette.muted
                }
              >
                {start + offset === selected ? "›" : " "} {approval.agentId}{" "}
                {approval.kind}
              </text>
            </box>
          ))}
        {approvals.length > visibleCount && (
          <text fg={palette.muted}>
            {start + 1}-{Math.min(approvals.length, start + visibleCount)} of{" "}
            {approvals.length}
          </text>
        )}
      </scrollbox>
    </Panel>
  );
  const detail = (
    <Panel title="REQUEST" height="100%">
      {current ? (
        <scrollbox style={{ width: "100%", height: "100%" }}>
          <text fg={palette.warning}>
            {current.agentId} ·{" "}
            {session.agents[current.agentId]?.name ?? "Agent"}
          </text>
          {!narrow && (
            <text fg={palette.muted}>
              {current.kind} · turn {current.turnId}
            </text>
          )}
          <text fg={palette.text}>{current.summary}</text>
          {current.details.map((line, index) => (
            <text key={`${index}:${line}`} fg={palette.muted}>
              {line}
            </text>
          ))}
          <text fg={palette.warning}>
            {respondingIds.has(current.requestId)
              ? "Response sent · waiting for Codex"
              : interactive
                ? "Awaiting your decision"
                : "Read-only demo · decisions unavailable"}
          </text>
          {interactive &&
            current.actions.map((action) => (
              <box
                key={action}
                onMouseDown={() => onAction(action)}
                style={{ paddingLeft: 1 }}
              >
                <text fg={action === "deny" ? palette.warning : palette.accent}>
                  {actionLabels[action]}
                </text>
              </box>
            ))}
        </scrollbox>
      ) : (
        <text fg={palette.muted}>No pending request</text>
      )}
    </Panel>
  );
  return (
    <box
      style={{
        width: "100%",
        height: "100%",
        flexDirection: narrow ? "column" : "row",
        columnGap: narrow ? 0 : 1,
      }}
    >
      <box style={narrow ? { height: "35%" } : { width: "34%" }}>{list}</box>
      <box style={narrow ? { height: "65%" } : { width: "65%" }}>{detail}</box>
    </box>
  );
}
