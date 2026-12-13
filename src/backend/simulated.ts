import type { GraftEvent } from "../session/events.js";

/** A manually stepped backend for repeatable UI and reducer scenarios. */
export class SimulatedBackend {
  private cursor = 0;
  private readonly listeners = new Set<(event: GraftEvent) => void>();

  constructor(readonly events: readonly GraftEvent[]) {}

  subscribe(listener: (event: GraftEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  step(): GraftEvent | null {
    const event = this.events[this.cursor];
    if (!event) return null;
    this.cursor += 1;
    for (const listener of this.listeners) listener(event);
    return event;
  }

  runToEnd(): void {
    while (this.step()) {
      // Each event is delivered in recorded order.
    }
  }

  get position(): number {
    return this.cursor;
  }
}

export function createDemoEvents(
  sessionId: string,
  extraWorkers = 0,
): GraftEvent[] {
  if (!Number.isInteger(extraWorkers) || extraWorkers < 0) {
    throw new RangeError("extraWorkers must be a nonnegative integer");
  }
  const events: GraftEvent[] = [];
  const started = Date.parse("2026-01-01T12:00:00Z");
  const base = () => ({
    sessionId,
    backend: "simulated",
    at: new Date(started + events.length * 350).toISOString(),
  });
  events.push({
    ...base(),
    kind: "agent.observed",
    threadId: "main",
    name: "Main",
  });
  events.push({
    ...base(),
    kind: "message.user",
    threadId: "main",
    turnId: "main-turn",
    itemId: "user-prompt",
    text: "Implement authentication across the service.",
  });
  events.push({
    ...base(),
    kind: "agent.observed",
    threadId: "auth",
    name: "Authentication",
    relationship: {
      kind: "worker",
      parentThreadId: "main",
      task: "Implement middleware",
    },
  });
  events.push({
    ...base(),
    kind: "agent.observed",
    threadId: "database",
    name: "Database",
    relationship: {
      kind: "worker",
      parentThreadId: "main",
      task: "Design schema",
    },
  });
  events.push({
    ...base(),
    kind: "agent.observed",
    threadId: "tests",
    name: "Tests",
    relationship: {
      kind: "worker",
      parentThreadId: "main",
      task: "Write integration tests",
    },
  });
  for (let index = 0; index < extraWorkers; index += 1) {
    events.push({
      ...base(),
      kind: "agent.observed",
      threadId: `worker-${index}`,
      name: `Worker ${index + 1}`,
      relationship: {
        kind: "worker",
        parentThreadId: "main",
        task: `Parallel task ${index + 1}`,
      },
    });
    events.push({
      ...base(),
      kind: "agent.status",
      threadId: `worker-${index}`,
      status: index % 3 === 0 ? "tool" : "running",
    });
  }
  events.push({
    ...base(),
    kind: "turn.started",
    threadId: "main",
    turnId: "main-turn",
  });
  events.push({
    ...base(),
    kind: "message.completed",
    threadId: "main",
    turnId: "main-turn",
    itemId: "main-message",
    text: "I split the work into authentication, data, and tests.",
  });
  events.push({
    ...base(),
    kind: "turn.started",
    threadId: "auth",
    turnId: "auth-turn",
  });
  events.push({
    ...base(),
    kind: "turn.started",
    threadId: "database",
    turnId: "database-turn",
  });
  events.push({
    ...base(),
    kind: "turn.started",
    threadId: "tests",
    turnId: "tests-turn",
  });
  events.push({
    ...base(),
    kind: "agent.observed",
    threadId: "security",
    name: "Security",
    relationship: {
      kind: "native",
      parentThreadId: "auth",
      task: "Review threat model",
    },
  });
  events.push({
    ...base(),
    kind: "agent.observed",
    threadId: "review",
    name: "Review",
    relationship: {
      kind: "fork",
      parentThreadId: "auth",
      task: "Review current approach",
    },
  });
  events.push({
    ...base(),
    kind: "tool.started",
    threadId: "auth",
    turnId: "auth-turn",
    itemId: "auth-edit",
    tool: "fileChange",
    summary: "src/auth.ts",
  });
  events.push({
    ...base(),
    kind: "message.delta",
    threadId: "database",
    turnId: "database-turn",
    itemId: "database-message",
    delta: "Mapping the existing schema",
  });
  events.push({
    ...base(),
    kind: "tool.started",
    threadId: "tests",
    turnId: "tests-turn",
    itemId: "tests-command",
    tool: "commandExecution",
    summary: "npm test",
  });
  events.push({
    ...base(),
    kind: "approval.requested",
    threadId: "auth",
    turnId: "auth-turn",
    requestId: "approval-auth",
    approvalKind: "fileChange",
    summary: "Modify src/auth.ts",
    details: ["Grant root: src/auth.ts"],
    actions: ["allow-once", "allow-session", "deny", "cancel"],
  });
  events.push({
    ...base(),
    kind: "approval.requested",
    threadId: "tests",
    turnId: "tests-turn",
    requestId: "approval-tests",
    approvalKind: "command",
    summary: "Run npm test",
    details: ["Directory: project root"],
    actions: ["allow-once", "allow-session", "deny", "cancel"],
  });
  events.push({
    ...base(),
    kind: "message.completed",
    threadId: "database",
    turnId: "database-turn",
    itemId: "database-message",
    text: "Mapping the existing schema before changes.",
  });
  events.push({
    ...base(),
    kind: "approval.resolved",
    threadId: "auth",
    requestId: "approval-auth",
  });
  events.push({
    ...base(),
    kind: "tool.completed",
    threadId: "auth",
    turnId: "auth-turn",
    itemId: "auth-edit",
    tool: "fileChange",
    summary: "src/auth.ts",
    success: true,
  });
  events.push({
    ...base(),
    kind: "turn.completed",
    threadId: "database",
    turnId: "database-turn",
    status: "completed",
  });
  events.push({
    ...base(),
    kind: "turn.started",
    threadId: "security",
    turnId: "security-turn",
  });
  events.push({
    ...base(),
    kind: "message.delta",
    threadId: "security",
    turnId: "security-turn",
    itemId: "security-message",
    delta: "Checking authorization paths",
  });
  return events;
}
