import { describe, expect, it } from "vitest";
import type {
  ApprovalChoice,
  ApprovalRequest,
} from "../../../src/backend/codex/approval.js";
import type {
  CodexNotification,
  CodexThread,
  CodexTurn,
  TurnOutcome,
} from "../../../src/backend/codex/client.js";
import type { CodexProcessExit } from "../../../src/backend/codex/process.js";
import {
  CodexSession,
  type CodexSessionClient,
} from "../../../src/backend/codex/session.js";

class FakeClient implements CodexSessionClient {
  readonly notificationListeners = new Set<
    (value: CodexNotification) => void
  >();
  readonly approvalListeners = new Set<(value: ApprovalRequest) => void>();
  readonly errorListeners = new Set<(value: Error) => void>();
  readonly interrupts: Array<[string, string]> = [];
  readonly approvalResponses: Array<[number | string, ApprovalChoice]> = [];
  readonly exit: Promise<CodexProcessExit>;
  private resolveExit!: (exit: CodexProcessExit) => void;
  private resolveTurn!: (outcome: TurnOutcome) => void;
  private readonly completed = new Promise<TurnOutcome>((resolve) => {
    this.resolveTurn = resolve;
  });
  disconnectCalls = 0;

  constructor() {
    this.exit = new Promise((resolve) => {
      this.resolveExit = resolve;
    });
  }

  subscribeNotifications(listener: (value: CodexNotification) => void) {
    this.notificationListeners.add(listener);
    return () => this.notificationListeners.delete(listener);
  }
  subscribeApprovals(listener: (value: ApprovalRequest) => void) {
    this.approvalListeners.add(listener);
    return () => this.approvalListeners.delete(listener);
  }
  subscribeErrors(listener: (value: Error) => void) {
    this.errorListeners.add(listener);
    return () => this.errorListeners.delete(listener);
  }
  async startThread(): Promise<CodexThread> {
    const raw = { id: "main", name: "Main" };
    this.emit("thread/started", { thread: raw });
    return {
      id: "main",
      sessionId: null,
      parentThreadId: null,
      forkedFromId: null,
      raw,
      effectiveSettings: null,
    };
  }
  async sendPrompt(threadId: string): Promise<CodexTurn> {
    return { threadId, turnId: "turn-1", completed: this.completed };
  }
  async interruptTurn(threadId: string, turnId: string): Promise<void> {
    this.interrupts.push([threadId, turnId]);
  }
  respondToApproval(requestId: number | string, choice: ApprovalChoice): void {
    this.approvalResponses.push([requestId, choice]);
  }
  async disconnect(): Promise<CodexProcessExit> {
    this.disconnectCalls += 1;
    const exit = { code: 0, signal: null, expected: true } as const;
    this.resolveExit(exit);
    return exit;
  }
  emit(method: string, params: unknown) {
    const notification = {
      method,
      params,
      emittedAtMs: null,
      rawEnvelope: { method, params },
    };
    for (const listener of this.notificationListeners) listener(notification);
  }
  approve(request: ApprovalRequest) {
    for (const listener of this.approvalListeners) listener(request);
  }
  complete(status: TurnOutcome["status"] = "completed") {
    this.resolveTurn({
      threadId: "main",
      turnId: "turn-1",
      status,
      error: null,
      raw: {},
    });
  }
  crash() {
    this.resolveExit({ code: 4, signal: null, expected: false });
  }
}

describe("Codex session controller", () => {
  it("reduces native user and streamed assistant items without a duplicate prompt", async () => {
    const client = new FakeClient();
    const session = new CodexSession(client, "graft-test");
    let updates = 0;
    session.subscribe(() => updates++);
    await session.startThread("C:/workspace with spaces");
    expect(session.mainAgentId).toBe("A001");
    expect(Object.values(session.snapshot.agents)).toHaveLength(1);

    await session.submit("Hello");
    client.emit("item/completed", {
      threadId: "main",
      turnId: "turn-1",
      item: {
        id: "user-1",
        type: "userMessage",
        content: [{ type: "text", text: "Hello" }],
      },
    });
    client.emit("item/agentMessage/delta", {
      threadId: "main",
      turnId: "turn-1",
      itemId: "reply-1",
      delta: "Hi",
    });
    client.emit("item/completed", {
      threadId: "main",
      turnId: "turn-1",
      item: { id: "reply-1", type: "agentMessage", text: "Hi there" },
    });
    const messages = Object.values(session.snapshot.messages);
    expect(messages.map((message) => [message.role, message.text])).toEqual([
      ["user", "Hello"],
      ["assistant", "Hi there"],
    ]);
    expect(updates).toBeGreaterThanOrEqual(4);
    await session.interrupt();
    expect(client.interrupts).toEqual([["main", "turn-1"]]);
    client.complete();
    await Promise.resolve();
    await expect(session.interrupt()).rejects.toThrow("No active turn");
    await session.stop();
  });

  it("keeps approvals pending and marks an unexpected process exit", async () => {
    const client = new FakeClient();
    const session = new CodexSession(client, "graft-exit");
    await session.startThread("C:/workspace");
    client.approve({
      kind: "command",
      requestId: 7,
      threadId: "main",
      turnId: "turn-1",
      itemId: "command-1",
      reason: null,
      rawParams: {},
      command: "npm test",
      cwd: "C:/workspace",
      networkApprovalContext: null,
    });
    expect(Object.values(session.snapshot.approvals)[0]?.state).toBe("pending");
    client.crash();
    await client.exit;
    await Promise.resolve();
    expect(session.snapshot.agents.A001?.status).toBe("failed");
    expect(Object.values(session.snapshot.approvals)[0]?.state).toBe("aborted");
    await session.stop();
    await session.stop();
    expect(client.disconnectCalls).toBe(1);
  });

  it("maps only offered approval actions to Codex responses", async () => {
    const client = new FakeClient();
    const session = new CodexSession(client, "graft-approval");
    await session.startThread("C:/workspace");
    client.approve({
      kind: "permissions",
      requestId: 8,
      threadId: "main",
      turnId: "turn-1",
      itemId: "permission-1",
      reason: "Need network",
      rawParams: {},
      cwd: "C:/workspace",
      requestedPermissions: { network: { enabled: true } },
    });
    const approval = Object.values(session.snapshot.approvals)[0];
    expect(approval?.details).toContain("Reason: Need network");
    expect(approval?.actions).toEqual(["allow-once", "allow-session", "deny"]);
    expect(() => session.respondToApproval(8, "cancel")).toThrow("unavailable");
    expect(client.approvalResponses).toHaveLength(0);
    session.respondToApproval(8, "deny");
    expect(client.approvalResponses).toEqual([
      [8, { kind: "permissions", grant: "none" }],
    ]);
    expect(() => session.respondToApproval(9, "deny")).toThrow("No pending");
    await session.stop();
  });

  it("interrupts a turn whose start response is still pending", async () => {
    class DelayedClient extends FakeClient {
      releaseStart!: () => void;
      override async sendPrompt(threadId: string): Promise<CodexTurn> {
        await new Promise<void>((resolve) => {
          this.releaseStart = resolve;
        });
        return super.sendPrompt(threadId);
      }
    }
    const client = new DelayedClient();
    const session = new CodexSession(client, "graft-early-interrupt");
    await session.startThread("C:/workspace");
    const submitting = session.submit("Long task");
    expect(session.hasActiveTurn).toBe(true);
    await expect(session.submit("Second task")).rejects.toThrow("active turn");
    expect(session.hasActiveTurn).toBe(true);
    const interrupting = session.interrupt();
    client.releaseStart();
    await submitting;
    await interrupting;
    expect(client.interrupts).toEqual([["main", "turn-1"]]);
    client.complete("interrupted");
    await Promise.resolve();
    expect(session.hasActiveTurn).toBe(false);
    await session.stop();
  });
});
