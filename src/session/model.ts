import type {
  AgentRelationship,
  AgentStatus,
  ApprovalAction,
  GraftEvent,
} from "./events.js";

export interface Agent {
  id: string;
  backend: string;
  threadId: string;
  name: string;
  baseStatus: AgentStatus;
  status: AgentStatus;
  relationships: AgentRelationship[];
  ambiguousRelationshipKinds: AgentRelationship["kind"][];
  firstSeenAt: string;
  updatedAt: string;
}

export interface Message {
  agentId: string;
  turnId: string;
  itemId: string;
  role: "user" | "assistant";
  text: string;
  completed: boolean;
}

export interface ToolActivity {
  agentId: string;
  turnId: string;
  itemId: string;
  tool: string;
  summary: string;
  state: "running" | "completed" | "aborted";
  success: boolean | null;
}

export interface Approval {
  agentId: string;
  turnId: string;
  requestId: number | string;
  kind: "command" | "fileChange" | "permissions";
  summary: string;
  details: string[];
  actions: ApprovalAction[];
  state: "pending" | "resolved" | "aborted";
}

interface EventNode {
  event: GraftEvent;
  previous: EventNode | null;
}

export interface SessionState {
  id: string;
  agents: Record<string, Agent>;
  threadIndex: Record<string, string>;
  messages: Record<string, Message>;
  tools: Record<string, ToolActivity>;
  approvals: Record<string, Approval>;
  eventTail: EventNode | null;
  eventCount: number;
  completedTurns: Record<string, true>;
  resolvedApprovalKeys: Record<string, true>;
  errors: readonly string[];
  nextAgentNumber: number;
}

export function createSession(id: string): SessionState {
  if (!id) throw new Error("Session ID is required");
  return {
    id,
    agents: {},
    threadIndex: {},
    messages: {},
    tools: {},
    approvals: {},
    eventTail: null,
    eventCount: 0,
    completedTurns: {},
    resolvedApprovalKeys: {},
    errors: [],
    nextAgentNumber: 1,
  };
}

export function backendThreadKey(backend: string, threadId: string): string {
  return JSON.stringify([backend, threadId]);
}

export function sessionEvents(state: SessionState): GraftEvent[] {
  const events: GraftEvent[] = [];
  for (let node = state.eventTail; node; node = node.previous)
    events.push(node.event);
  return events.reverse();
}

function itemKey(agentId: string, turnId: string, itemId: string): string {
  return JSON.stringify([agentId, turnId, itemId]);
}

function approvalKey(agentId: string, requestId: number | string): string {
  return JSON.stringify([agentId, requestId]);
}

function ensureAgent(
  state: SessionState,
  event: Extract<GraftEvent, { threadId: string }>,
): Agent {
  const key = backendThreadKey(event.backend, event.threadId);
  const knownId = state.threadIndex[key];
  if (knownId) return state.agents[knownId]!;
  const id = `A${String(state.nextAgentNumber++).padStart(3, "0")}`;
  const agent: Agent = {
    id,
    backend: event.backend,
    threadId: event.threadId,
    name: id,
    baseStatus: "unknown",
    status: "unknown",
    relationships: [],
    ambiguousRelationshipKinds: [],
    firstSeenAt: event.at,
    updatedAt: event.at,
  };
  state.threadIndex[key] = id;
  state.agents[id] = agent;
  return agent;
}

/** Pure reducer; replaying the same ordered events reproduces agent IDs. */
export function reduceSession(
  state: SessionState,
  event: GraftEvent,
): SessionState {
  if (event.sessionId !== state.id) {
    throw new Error(
      `Event belongs to session ${event.sessionId}, not ${state.id}`,
    );
  }
  const next: SessionState = {
    ...state,
    agents: { ...state.agents },
    threadIndex: { ...state.threadIndex },
    messages: { ...state.messages },
    tools: { ...state.tools },
    approvals: { ...state.approvals },
    eventTail: { event, previous: state.eventTail },
    eventCount: state.eventCount + 1,
    completedTurns: { ...state.completedTurns },
    resolvedApprovalKeys: { ...state.resolvedApprovalKeys },
  };
  if (event.kind === "backend.failed" || event.kind === "backend.error") {
    next.errors = [...state.errors, event.message];
    if (event.kind === "backend.failed") {
      for (const agent of Object.values(next.agents)) {
        if (!["completed", "interrupted", "failed"].includes(agent.status)) {
          next.agents[agent.id] = {
            ...agent,
            baseStatus: "failed",
            status: "failed",
          };
        }
      }
      for (const [key, tool] of Object.entries(next.tools)) {
        if (tool.state === "running")
          next.tools[key] = { ...tool, state: "aborted" };
      }
      for (const [key, approval] of Object.entries(next.approvals)) {
        if (approval.state === "pending")
          next.approvals[key] = { ...approval, state: "aborted" };
      }
    }
    return next;
  }
  const previousAgent = ensureAgent(next, event);
  const agent = { ...previousAgent, updatedAt: event.at };
  next.agents[agent.id] = agent;

  switch (event.kind) {
    case "agent.observed":
      if (event.name) agent.name = event.name;
      if (event.relationship) {
        const relation = event.relationship;
        const prior = agent.relationships.find(
          (item) => item.kind === relation.kind,
        );
        if (
          relation.parentThreadId === agent.threadId ||
          (prior && prior.parentThreadId !== relation.parentThreadId)
        ) {
          agent.relationships = agent.relationships.filter(
            (item) => item.kind !== relation.kind,
          );
          if (!agent.ambiguousRelationshipKinds.includes(relation.kind)) {
            agent.ambiguousRelationshipKinds = [
              ...agent.ambiguousRelationshipKinds,
              relation.kind,
            ];
          }
          next.errors = [
            ...state.errors,
            `Conflicting ${relation.kind} relationship for ${agent.id}`,
          ];
        } else if (
          !prior &&
          !agent.ambiguousRelationshipKinds.includes(relation.kind)
        ) {
          agent.relationships = [...agent.relationships, relation];
        }
      }
      break;
    case "agent.status":
      agent.baseStatus = event.status;
      break;
    case "turn.started":
      agent.baseStatus = "running";
      break;
    case "turn.completed":
      agent.baseStatus = event.status;
      next.completedTurns[itemKey(agent.id, event.turnId, "")] = true;
      for (const [key, tool] of Object.entries(next.tools)) {
        if (
          tool.agentId === agent.id &&
          tool.turnId === event.turnId &&
          tool.state === "running"
        ) {
          next.tools[key] = { ...tool, state: "aborted" };
        }
      }
      for (const [key, approval] of Object.entries(next.approvals)) {
        if (
          approval.agentId === agent.id &&
          approval.turnId === event.turnId &&
          approval.state === "pending"
        ) {
          next.approvals[key] = { ...approval, state: "aborted" };
        }
      }
      if (event.error) next.errors = [...state.errors, event.error];
      break;
    case "message.user": {
      const key = itemKey(agent.id, event.turnId, event.itemId);
      next.messages[key] = {
        agentId: agent.id,
        turnId: event.turnId,
        itemId: event.itemId,
        role: "user",
        text: event.text,
        completed: true,
      };
      break;
    }
    case "message.delta": {
      const key = itemKey(agent.id, event.turnId, event.itemId);
      const prior = next.messages[key];
      if (prior?.completed) break;
      next.messages[key] = {
        agentId: agent.id,
        turnId: event.turnId,
        itemId: event.itemId,
        role: "assistant",
        text: (prior?.text ?? "") + event.delta,
        completed: prior?.completed ?? false,
      };
      break;
    }
    case "message.completed": {
      const key = itemKey(agent.id, event.turnId, event.itemId);
      next.messages[key] = {
        agentId: agent.id,
        turnId: event.turnId,
        itemId: event.itemId,
        role: "assistant",
        text: event.text,
        completed: true,
      };
      break;
    }
    case "tool.started":
    case "tool.completed": {
      const key = itemKey(agent.id, event.turnId, event.itemId);
      const priorTool = next.tools[key];
      if (
        event.kind === "tool.started" &&
        priorTool?.state !== undefined &&
        priorTool.state !== "running"
      )
        break;
      const turnEnded =
        next.completedTurns[itemKey(agent.id, event.turnId, "")];
      next.tools[key] = {
        agentId: agent.id,
        turnId: event.turnId,
        itemId: event.itemId,
        tool: event.tool,
        summary: event.summary,
        state:
          event.kind === "tool.started"
            ? turnEnded
              ? "aborted"
              : "running"
            : "completed",
        success: event.success ?? null,
      };
      break;
    }
    case "approval.requested": {
      const key = approvalKey(agent.id, event.requestId);
      next.approvals[key] = {
        agentId: agent.id,
        turnId: event.turnId,
        requestId: event.requestId,
        kind: event.approvalKind,
        summary: event.summary,
        details: event.details,
        actions: event.actions,
        state: next.resolvedApprovalKeys[key]
          ? "resolved"
          : next.completedTurns[itemKey(agent.id, event.turnId, "")]
            ? "aborted"
            : "pending",
      };
      break;
    }
    case "approval.resolved": {
      const key = approvalKey(agent.id, event.requestId);
      next.resolvedApprovalKeys[key] = true;
      const prior = next.approvals[key];
      if (prior) next.approvals[key] = { ...prior, state: "resolved" };
      break;
    }
  }
  if (["completed", "interrupted", "failed"].includes(agent.baseStatus)) {
    agent.status = agent.baseStatus;
  } else if (
    Object.values(next.approvals).some(
      (approval) =>
        approval.agentId === agent.id && approval.state === "pending",
    )
  ) {
    agent.status = "approval";
  } else if (
    Object.values(next.tools).some(
      (tool) => tool.agentId === agent.id && tool.state === "running",
    )
  ) {
    agent.status = "tool";
  } else {
    agent.status = agent.baseStatus;
  }
  return next;
}

export function agentParent(state: SessionState, agent: Agent): Agent | null {
  const edge = agentEdges(state, agent)[0];
  return edge ? state.agents[edge.parentId]! : null;
}

export function agentEdges(
  state: SessionState,
  agent: Agent,
): Array<{
  parentId: string;
  kind: AgentRelationship["kind"];
}> {
  return agent.relationships.flatMap((relation) => {
    const id =
      state.threadIndex[
        backendThreadKey(agent.backend, relation.parentThreadId)
      ];
    return id ? [{ parentId: id, kind: relation.kind }] : [];
  });
}
