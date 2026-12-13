import { randomUUID } from "node:crypto";
import {
  backendThreadKey,
  createSession,
  reduceSession,
  type SessionState,
} from "../../session/model.js";
import type { ApprovalAction, GraftEvent } from "../../session/events.js";
import type { ApprovalChoice, ApprovalRequest } from "./approval.js";
import {
  CodexClient,
  type CodexNotification,
  type CodexThread,
  type CodexTurn,
} from "./client.js";
import type { CodexProcessExit } from "./process.js";
import {
  normalizeCodexApproval,
  normalizeCodexNotification,
  normalizeCodexThread,
} from "./normalize.js";

export interface CodexSessionClient {
  readonly exit: Promise<CodexProcessExit>;
  subscribeNotifications(
    listener: (notification: CodexNotification) => void,
  ): () => void;
  subscribeApprovals(listener: (request: ApprovalRequest) => void): () => void;
  subscribeErrors(listener: (error: Error) => void): () => void;
  startThread(cwd: string): Promise<CodexThread>;
  sendPrompt(threadId: string, text: string): Promise<CodexTurn>;
  interruptTurn(threadId: string, turnId: string): Promise<void>;
  respondToApproval(requestId: number | string, choice: ApprovalChoice): void;
  disconnect(): Promise<CodexProcessExit>;
}

/** One live Codex process and its normalized, observable session state. */
export class CodexSession {
  private state: SessionState;
  private readonly listeners = new Set<() => void>();
  private readonly unsubscribers: Array<() => void> = [];
  private mainThreadId: string | null = null;
  private activeTurn: CodexTurn | null = null;
  private startingTurn: Promise<CodexTurn> | null = null;
  private stopped = false;
  private stopPromise: Promise<CodexProcessExit> | null = null;

  constructor(
    private readonly client: CodexSessionClient,
    readonly id: string = randomUUID(),
  ) {
    this.state = createSession(id);
    this.unsubscribers.push(
      client.subscribeNotifications((notification) => {
        try {
          this.applyMany(normalizeCodexNotification(this.id, notification));
        } catch (cause) {
          this.reportError(cause);
        }
      }),
      client.subscribeApprovals((request) => {
        try {
          this.apply(normalizeCodexApproval(this.id, request));
        } catch (cause) {
          this.reportError(cause);
        }
      }),
      client.subscribeErrors((error) => this.reportError(error)),
    );
    void client.exit.then((exit) => {
      if (!exit.expected && !this.stopped) {
        this.apply({
          kind: "backend.failed",
          sessionId: this.id,
          backend: "codex",
          at: new Date().toISOString(),
          message: `Codex exited unexpectedly (${exit.code ?? exit.signal ?? "unknown"})`,
        });
      }
    });
  }

  static async start(cwd: string): Promise<CodexSession> {
    const client = await CodexClient.connect({ cwd });
    const session = new CodexSession(client);
    try {
      await session.startThread(cwd);
      return session;
    } catch (error) {
      try {
        await session.stop();
      } catch {
        // Preserve the startup failure after attempting process cleanup.
      }
      throw error;
    }
  }

  get snapshot(): SessionState {
    return this.state;
  }

  get mainAgentId(): string | null {
    return this.mainThreadId
      ? (this.state.threadIndex[backendThreadKey("codex", this.mainThreadId)] ??
          null)
      : null;
  }

  get hasActiveTurn(): boolean {
    return this.activeTurn !== null || this.startingTurn !== null;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async startThread(cwd: string): Promise<void> {
    if (this.mainThreadId) throw new Error("Main thread already started");
    const thread = await this.client.startThread(cwd);
    this.mainThreadId = thread.id;
    this.applyMany(normalizeCodexThread(this.id, thread));
  }

  async submit(text: string): Promise<void> {
    if (!this.mainThreadId) throw new Error("Main thread is not ready");
    if (this.stopped) throw new Error("Codex session is closed");
    if (this.hasActiveTurn)
      throw new Error("Main agent already has an active turn");
    const starting = this.client.sendPrompt(this.mainThreadId, text);
    this.startingTurn = starting;
    let turn: CodexTurn;
    try {
      turn = await starting;
    } finally {
      if (this.startingTurn === starting) this.startingTurn = null;
    }
    this.activeTurn = turn;
    void turn.completed.then(
      () => {
        if (this.activeTurn === turn) this.activeTurn = null;
      },
      (cause) => {
        if (this.activeTurn === turn) this.activeTurn = null;
        this.reportError(cause);
      },
    );
  }

  async interrupt(): Promise<void> {
    const turn = this.activeTurn ?? (await this.startingTurn);
    if (!turn) throw new Error("No active turn to interrupt");
    await this.client.interruptTurn(turn.threadId, turn.turnId);
  }

  respondToApproval(requestId: number | string, action: ApprovalAction): void {
    if (this.stopped) throw new Error("Codex session is closed");
    const approval = Object.values(this.state.approvals).find(
      (candidate) =>
        candidate.requestId === requestId && candidate.state === "pending",
    );
    if (!approval) throw new Error(`No pending approval ${requestId}`);
    if (!approval.actions.includes(action)) {
      throw new Error(`Action ${action} is unavailable for this approval`);
    }
    const choice: ApprovalChoice =
      approval.kind === "permissions"
        ? action === "deny"
          ? { kind: "permissions", grant: "none" }
          : {
              kind: "permissions",
              grant: "requested",
              scope: action === "allow-session" ? "session" : "turn",
            }
        : {
            kind: approval.kind,
            decision:
              action === "allow-once"
                ? "accept"
                : action === "allow-session"
                  ? "acceptForSession"
                  : action === "deny"
                    ? "decline"
                    : "cancel",
          };
    this.client.respondToApproval(requestId, choice);
  }

  stop(): Promise<CodexProcessExit> {
    if (!this.stopPromise) {
      this.stopped = true;
      for (const unsubscribe of this.unsubscribers) unsubscribe();
      this.stopPromise = this.client.disconnect();
    }
    return this.stopPromise;
  }

  private applyMany(events: readonly GraftEvent[]): void {
    for (const event of events) this.apply(event);
  }

  private apply(event: GraftEvent): void {
    this.state = reduceSession(this.state, event);
    for (const listener of this.listeners) listener();
  }

  private reportError(cause: unknown): void {
    if (this.stopped) return;
    const error = cause instanceof Error ? cause : new Error(String(cause));
    this.apply({
      kind: "backend.error",
      sessionId: this.id,
      backend: "codex",
      at: new Date().toISOString(),
      message: error.message,
      willRetry: false,
    });
  }
}
