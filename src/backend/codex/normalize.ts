import type { ApprovalRequest } from "./approval.js";
import type { CodexNotification, CodexThread } from "./client.js";
import type { AgentStatus, GraftEvent } from "../../session/events.js";

type JsonObject = Record<string, unknown>;

function object(value: unknown): JsonObject | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as JsonObject)
    : null;
}

function string(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function requestId(value: unknown): number | string | null {
  return typeof value === "number" || typeof value === "string" ? value : null;
}

function threadEvents(
  sessionId: string,
  thread: JsonObject,
  at: string,
  raw: unknown,
): GraftEvent[] {
  const threadId = string(thread.id);
  if (!threadId) return [];
  const base = { sessionId, backend: "codex", at, threadId, raw };
  const events: GraftEvent[] = [
    {
      ...base,
      kind: "agent.observed",
      ...(string(thread.name) ? { name: string(thread.name)! } : {}),
    },
  ];
  const parentThreadId = string(thread.parentThreadId);
  if (parentThreadId) {
    events.push({
      ...base,
      kind: "agent.observed",
      relationship: { kind: "native", parentThreadId },
    });
  }
  const forkedFromId = string(thread.forkedFromId);
  if (forkedFromId) {
    events.push({
      ...base,
      kind: "agent.observed",
      relationship: { kind: "fork", parentThreadId: forkedFromId },
    });
  }
  return events;
}

export function normalizeCodexThread(
  sessionId: string,
  thread: CodexThread,
  at = new Date().toISOString(),
): GraftEvent[] {
  return threadEvents(sessionId, thread.raw, at, thread.raw);
}

export function normalizeCodexApproval(
  sessionId: string,
  approval: ApprovalRequest,
  at = new Date().toISOString(),
): GraftEvent {
  const summary =
    approval.kind === "command"
      ? (approval.command ?? "Command approval")
      : approval.kind === "fileChange"
        ? (approval.grantRoot ?? "File change approval")
        : "Permission approval";
  const details =
    approval.kind === "command"
      ? [
          ...(approval.cwd ? [`Directory: ${approval.cwd}`] : []),
          ...(approval.networkApprovalContext
            ? [
                `Network: ${approval.networkApprovalContext.protocol}://${approval.networkApprovalContext.host}`,
              ]
            : []),
        ]
      : approval.kind === "fileChange"
        ? approval.grantRoot
          ? [`Grant root: ${approval.grantRoot}`]
          : []
        : [
            `Directory: ${approval.cwd}`,
            `Requested: ${JSON.stringify(approval.requestedPermissions)}`,
          ];
  if (approval.reason) details.unshift(`Reason: ${approval.reason}`);
  return {
    kind: "approval.requested",
    sessionId,
    backend: "codex",
    at,
    threadId: approval.threadId,
    turnId: approval.turnId,
    requestId: approval.requestId,
    approvalKind: approval.kind,
    summary,
    details,
    actions:
      approval.kind === "permissions"
        ? ["allow-once", "allow-session", "deny"]
        : ["allow-once", "allow-session", "deny", "cancel"],
    raw: approval.rawParams,
  };
}

function threadStatus(status: unknown): AgentStatus | null {
  const value = object(status);
  if (!value) return null;
  switch (value.type) {
    case "idle":
      return "idle";
    case "notLoaded":
      return "unknown";
    case "systemError":
      return "failed";
    case "active": {
      const flags = Array.isArray(value.activeFlags) ? value.activeFlags : [];
      if (flags.includes("waitingOnApproval")) return "approval";
      if (flags.includes("waitingOnUserInput")) return "waiting";
      return "running";
    }
    default:
      return null;
  }
}

const toolTypes = new Set([
  "commandExecution",
  "fileChange",
  "mcpToolCall",
  "dynamicToolCall",
  "collabAgentToolCall",
  "webSearch",
  "imageView",
  "imageGeneration",
]);

function toolSummary(item: JsonObject): string {
  if (item.type === "commandExecution")
    return string(item.command) ?? "Command";
  if (item.type === "mcpToolCall" || item.type === "dynamicToolCall") {
    return string(item.tool) ?? String(item.type);
  }
  if (item.type === "collabAgentToolCall")
    return string(item.tool) ?? "Agent tool";
  if (item.type === "fileChange") {
    const changes = Array.isArray(item.changes) ? item.changes : [];
    return `${changes.length} file change${changes.length === 1 ? "" : "s"}`;
  }
  return String(item.type);
}

export function normalizeCodexNotification(
  sessionId: string,
  notification: CodexNotification,
  receivedAt = new Date().toISOString(),
): GraftEvent[] {
  const { method, params, rawEnvelope } = notification;
  const emittedAt =
    notification.emittedAtMs === null
      ? null
      : new Date(notification.emittedAtMs);
  const at =
    emittedAt && Number.isFinite(emittedAt.getTime())
      ? emittedAt.toISOString()
      : receivedAt;
  const payload = object(params);
  if (!payload) return [];
  if (method === "thread/started") {
    const thread = object(payload.thread);
    return thread ? threadEvents(sessionId, thread, at, rawEnvelope) : [];
  }
  const threadId = string(payload.threadId);
  if (!threadId) return [];
  const base = { sessionId, backend: "codex", at, threadId, raw: rawEnvelope };
  if (method === "thread/name/updated") {
    const name = string(payload.threadName);
    return name ? [{ ...base, kind: "agent.observed", name }] : [];
  }
  if (method === "thread/status/changed") {
    const status = threadStatus(payload.status);
    return status ? [{ ...base, kind: "agent.status", status }] : [];
  }
  if (method === "turn/started" || method === "turn/completed") {
    const turn = object(payload.turn);
    const turnId = turn && string(turn.id);
    if (!turnId) return [];
    if (method === "turn/started")
      return [{ ...base, kind: "turn.started", turnId }];
    const status =
      turn.status === "completed" ||
      turn.status === "interrupted" ||
      turn.status === "failed"
        ? turn.status
        : "unknown";
    const error = object(turn.error);
    return [
      {
        ...base,
        kind: "turn.completed",
        turnId,
        status,
        ...(string(error?.message) ? { error: string(error?.message)! } : {}),
      },
    ];
  }
  if (method === "item/agentMessage/delta") {
    const turnId = string(payload.turnId);
    const itemId = string(payload.itemId);
    return turnId && itemId && typeof payload.delta === "string"
      ? [
          {
            ...base,
            kind: "message.delta",
            turnId,
            itemId,
            delta: payload.delta,
          },
        ]
      : [];
  }
  if (method === "item/started" || method === "item/completed") {
    const turnId = string(payload.turnId);
    const item = object(payload.item);
    const itemId = item && string(item.id);
    if (!turnId || !item || !itemId) return [];
    if (item.type === "userMessage") {
      if (method !== "item/completed" || !Array.isArray(item.content))
        return [];
      const text = item.content
        .filter((part): part is JsonObject => object(part)?.type === "text")
        .map((part) => string(part.text) ?? "")
        .join("\n");
      return text
        ? [{ ...base, kind: "message.user", turnId, itemId, text }]
        : [];
    }
    if (item.type === "agentMessage") {
      return method === "item/completed" && typeof item.text === "string"
        ? [
            {
              ...base,
              kind: "message.completed",
              turnId,
              itemId,
              text: item.text,
            },
          ]
        : [];
    }
    if (!toolTypes.has(String(item.type))) return [];
    const events: GraftEvent[] = [
      {
        ...base,
        kind: method === "item/started" ? "tool.started" : "tool.completed",
        turnId,
        itemId,
        tool: String(item.type),
        summary: toolSummary(item),
        ...(method === "item/completed" && typeof item.status === "string"
          ? { success: item.status === "completed" }
          : {}),
      },
    ];
    if (
      method === "item/completed" &&
      item.type === "collabAgentToolCall" &&
      item.tool === "spawnAgent" &&
      item.status === "completed" &&
      item.senderThreadId === threadId &&
      Array.isArray(item.receiverThreadIds)
    ) {
      for (const receiver of item.receiverThreadIds) {
        const child = string(receiver);
        if (child && child !== threadId) {
          events.push({
            ...base,
            kind: "agent.observed",
            threadId: child,
            relationship: { kind: "native", parentThreadId: threadId },
          });
        }
      }
    }
    return events;
  }
  if (method === "serverRequest/resolved") {
    const id = requestId(payload.requestId);
    return id === null
      ? []
      : [{ ...base, kind: "approval.resolved", requestId: id }];
  }
  if (method === "error") {
    const error = object(payload.error);
    const message = string(error?.message);
    return message
      ? [
          {
            ...base,
            kind: "backend.error",
            message,
            willRetry: payload.willRetry === true,
          },
        ]
      : [];
  }
  return [];
}
