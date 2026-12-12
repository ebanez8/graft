import type { AgentRelationship, AgentStatus, GraftEvent } from "./events.js";

export interface Agent {
  id: string;
  backend: string;
  threadId: string;
  name: string;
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
  text: string;
  completed: boolean;
}

export interface ToolActivity {
  agentId: string;
  turnId: string;
  itemId: string;
  tool: string;
  summary: string;
  state: "running" | "completed";
  success: boolean | null;
}

export interface Approval {
  agentId: string;
  turnId: string;
  requestId: number | string;
  kind: "command" | "fileChange" | "permissions";
  summary: string;
  state: "pending" | "resolved";
}

export interface SessionState {
  id: string;
  agents: Record<string, Agent>;
  threadIndex: Record<string, string>;
  messages: Record<string, Message>;
  tools: Record<string, ToolActivity>;
  approvals: Record<string, Approval>;
  events: readonly GraftEvent[];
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
    events: [],
    errors: [],
    nextAgentNumber: 1,
  };
}

export function backendThreadKey(backend: string, threadId: string): string {
  return JSON.stringify([backend, threadId]);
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
    events: [...state.events, event],
  };
  if (event.kind === "backend.failed" || event.kind === "backend.error") {
    next.errors = [...state.errors, event.message];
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
      agent.status = event.status;
      break;
    case "turn.started":
      agent.status = "running";
      break;
    case "turn.completed":
      agent.status = event.status;
      if (event.error) next.errors = [...state.errors, event.error];
      break;
    case "message.delta": {
      const key = itemKey(agent.id, event.turnId, event.itemId);
      const prior = next.messages[key];
      if (prior?.completed) break;
      next.messages[key] = {
        agentId: agent.id,
        turnId: event.turnId,
        itemId: event.itemId,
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
        text: event.text,
        completed: true,
      };
      break;
    }
    case "tool.started":
    case "tool.completed": {
      const key = itemKey(agent.id, event.turnId, event.itemId);
      next.tools[key] = {
        agentId: agent.id,
        turnId: event.turnId,
        itemId: event.itemId,
        tool: event.tool,
        summary: event.summary,
        state: event.kind === "tool.started" ? "running" : "completed",
        success: event.success ?? null,
      };
      if (event.kind === "tool.started") agent.status = "tool";
      else if (agent.status === "tool") {
        const anotherToolRunning = Object.values(next.tools).some(
          (tool) => tool.agentId === agent.id && tool.state === "running",
        );
        if (!anotherToolRunning) agent.status = "running";
      }
      break;
    }
    case "approval.requested":
      next.approvals[approvalKey(agent.id, event.requestId)] = {
        agentId: agent.id,
        turnId: event.turnId,
        requestId: event.requestId,
        kind: event.approvalKind,
        summary: event.summary,
        state: "pending",
      };
      agent.status = "approval";
      break;
    case "approval.resolved": {
      const key = approvalKey(agent.id, event.requestId);
      const prior = next.approvals[key];
      if (prior) next.approvals[key] = { ...prior, state: "resolved" };
      if (agent.status === "approval") {
        const anotherApprovalPending = Object.values(next.approvals).some(
          (approval) =>
            approval.agentId === agent.id && approval.state === "pending",
        );
        if (!anotherApprovalPending) {
          agent.status = Object.values(next.tools).some(
            (tool) => tool.agentId === agent.id && tool.state === "running",
          )
            ? "tool"
            : "running";
        }
      }
      break;
    }
  }
  return next;
}

export function agentParent(state: SessionState, agent: Agent): Agent | null {
  const relation = agent.relationships[0];
  if (!relation) return null;
  const id =
    state.threadIndex[backendThreadKey(agent.backend, relation.parentThreadId)];
  return id ? state.agents[id]! : null;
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
