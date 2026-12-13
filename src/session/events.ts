export type AgentStatus =
  | "idle"
  | "thinking"
  | "running"
  | "tool"
  | "approval"
  | "waiting"
  | "completed"
  | "interrupted"
  | "failed"
  | "unknown";

export type AgentRelationship = {
  kind: "native" | "fork" | "worker";
  parentThreadId: string;
  task?: string;
};

/** User intent, independent of a backend's approval response schema. */
export type ApprovalAction = "allow-once" | "allow-session" | "deny" | "cancel";

interface EventBase {
  sessionId: string;
  backend: string;
  at: string;
  /** Original payload for diagnostics. Persistence must redact or omit it. */
  raw?: unknown;
}

interface ThreadEvent extends EventBase {
  threadId: string;
}

export type GraftEvent =
  | (ThreadEvent & {
      kind: "agent.observed";
      name?: string;
      relationship?: AgentRelationship;
    })
  | (ThreadEvent & { kind: "agent.status"; status: AgentStatus })
  | (ThreadEvent & { kind: "turn.started"; turnId: string })
  | (ThreadEvent & {
      kind: "turn.completed";
      turnId: string;
      status: "completed" | "interrupted" | "failed" | "unknown";
      error?: string;
    })
  | (ThreadEvent & {
      kind: "message.user";
      turnId: string;
      itemId: string;
      text: string;
    })
  | (ThreadEvent & {
      kind: "message.delta";
      turnId: string;
      itemId: string;
      delta: string;
    })
  | (ThreadEvent & {
      kind: "message.completed";
      turnId: string;
      itemId: string;
      text: string;
    })
  | (ThreadEvent & {
      kind: "tool.started" | "tool.completed";
      turnId: string;
      itemId: string;
      tool: string;
      summary: string;
      success?: boolean;
    })
  | (ThreadEvent & {
      kind: "approval.requested";
      turnId: string;
      requestId: number | string;
      approvalKind: "command" | "fileChange" | "permissions";
      summary: string;
      details: string[];
      actions: ApprovalAction[];
    })
  | (ThreadEvent & {
      kind: "approval.resolved";
      requestId: number | string;
    })
  | (EventBase & {
      kind: "backend.error";
      message: string;
      threadId?: string;
      willRetry: boolean;
    })
  | (EventBase & { kind: "backend.failed"; message: string });
