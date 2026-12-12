import {
  buildApprovalResponse,
  parseApprovalRequest,
  type ApprovalChoice,
  type ApprovalRequest,
  type ApprovalRequestId,
} from "./approval.js";
import { JsonlRpcPeer, type RequestId } from "./jsonl-rpc.js";
import {
  CodexProcess,
  type CodexProcessExit,
  type CodexProcessOptions,
} from "./process.js";

type JsonObject = Record<string, unknown>;

export interface CodexRuntime {
  rpc: JsonlRpcPeer;
  exit: Promise<CodexProcessExit>;
  stop(): Promise<CodexProcessExit>;
}

export interface CodexThread {
  id: string;
  sessionId: string | null;
  parentThreadId: string | null;
  forkedFromId: string | null;
  raw: JsonObject;
  effectiveSettings: {
    approvalPolicy: unknown;
    approvalsReviewer: string | null;
    sandboxType: string | null;
  } | null;
}

export interface CodexThreadStartSettings {
  approvalPolicy?: "on-request" | "untrusted" | "never";
  approvalsReviewer?: "user" | "auto_review" | "guardian_subagent";
  sandbox?: "read-only" | "workspace-write" | "danger-full-access";
}

export interface CodexNotification {
  method: string;
  params: unknown;
  emittedAtMs: number | null;
  rawEnvelope: JsonObject;
}

export interface TurnOutcome {
  threadId: string;
  turnId: string;
  status: string;
  error: unknown;
  raw: JsonObject;
}

export interface CodexTurn {
  threadId: string;
  turnId: string;
  completed: Promise<TurnOutcome>;
}

interface PendingTurn {
  resolve: (outcome: TurnOutcome) => void;
  reject: (error: Error) => void;
}

interface StartWaiter {
  resolve: () => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

interface PendingApproval {
  request: ApprovalRequest;
  resolve: (result: JsonObject) => void;
  reject: (error: Error) => void;
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringOrNull(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function turnKey(threadId: string, turnId: string): string {
  return `${threadId}\0${turnId}`;
}

function parseThreadResponse(result: unknown): CodexThread {
  if (!isObject(result) || !isObject(result.thread)) {
    throw new Error("Codex returned no thread");
  }
  const thread = result.thread;
  if (typeof thread.id !== "string" || thread.id.length === 0) {
    throw new Error("Codex returned a thread without an ID");
  }
  return {
    id: thread.id,
    sessionId: stringOrNull(thread.sessionId),
    parentThreadId: stringOrNull(thread.parentThreadId),
    forkedFromId: stringOrNull(thread.forkedFromId),
    raw: thread,
    effectiveSettings:
      "approvalPolicy" in result ||
      "approvalsReviewer" in result ||
      "sandbox" in result
        ? {
            approvalPolicy: result.approvalPolicy,
            approvalsReviewer: stringOrNull(result.approvalsReviewer),
            sandboxType: isObject(result.sandbox)
              ? stringOrNull(result.sandbox.type)
              : null,
          }
        : null,
  };
}

function parseTurnId(result: unknown): string {
  if (
    !isObject(result) ||
    !isObject(result.turn) ||
    typeof result.turn.id !== "string" ||
    result.turn.id.length === 0
  ) {
    throw new Error("Codex returned a turn without an ID");
  }
  return result.turn.id;
}

/** Headless Codex operations. UI-facing event normalization follows in M3. */
export class CodexClient {
  private readonly threads = new Map<string, CodexThread>();
  private readonly notificationListeners = new Set<
    (notification: CodexNotification) => void
  >();
  private readonly approvalListeners = new Set<
    (request: ApprovalRequest) => void
  >();
  private readonly errorListeners = new Set<(error: Error) => void>();
  private readonly pendingApprovals = new Map<RequestId, PendingApproval>();
  private readonly pendingTurns = new Map<string, PendingTurn>();
  private readonly startedTurns = new Set<string>();
  private readonly startWaiters = new Map<string, StartWaiter>();
  private readonly earlyCompletions = new Map<string, TurnOutcome>();
  private readonly activeThreads = new Set<string>();
  private readonly startingThreads = new Set<string>();
  private initialized = false;
  private initializePromise: Promise<void> | undefined;
  private failureStopTimer: ReturnType<typeof setTimeout> | undefined;
  private closed = false;

  constructor(
    private readonly runtime: CodexRuntime,
    private readonly cwd: string,
  ) {
    runtime.rpc.setHandlers({
      onNotification: (method, params, envelope) =>
        this.receiveNotification(method, params, envelope),
      onServerRequest: (id, method, params) =>
        this.receiveServerRequest(id, method, params),
      onClose: (error) => {
        if (this.closed) return;
        this.failActive(error);
        this.reportError(error);
        // stdout may close just before the child exits. Give its close event a
        // moment to arrive, then stop the owned process if it remains alive.
        this.failureStopTimer = setTimeout(() => {
          void this.runtime
            .stop()
            .catch((stopError: unknown) =>
              this.reportError(
                stopError instanceof Error
                  ? stopError
                  : new Error(String(stopError)),
              ),
            );
        }, 1_000);
        this.failureStopTimer.unref();
      },
    });
    void runtime.exit.then((exit) => this.handleExit(exit));
  }

  static async connect(
    options: Omit<CodexProcessOptions, "rpcHandlers">,
  ): Promise<CodexClient> {
    const runtime = CodexProcess.start(options);
    const client = new CodexClient(runtime, options.cwd);
    try {
      await client.initialize();
      return client;
    } catch (error) {
      try {
        await runtime.stop();
      } catch {
        // Preserve the initialization error that caused cleanup.
      }
      throw error;
    }
  }

  get exit(): Promise<CodexProcessExit> {
    return this.runtime.exit;
  }

  get knownThreads(): readonly CodexThread[] {
    return [...this.threads.values()];
  }

  get pendingApprovalRequests(): readonly ApprovalRequest[] {
    return [...this.pendingApprovals.values()].map((entry) => entry.request);
  }

  subscribeNotifications(
    listener: (notification: CodexNotification) => void,
  ): () => void {
    this.notificationListeners.add(listener);
    return () => this.notificationListeners.delete(listener);
  }

  subscribeApprovals(listener: (request: ApprovalRequest) => void): () => void {
    this.approvalListeners.add(listener);
    return () => this.approvalListeners.delete(listener);
  }

  subscribeErrors(listener: (error: Error) => void): () => void {
    this.errorListeners.add(listener);
    return () => this.errorListeners.delete(listener);
  }

  initialize(): Promise<void> {
    if (this.initialized) return Promise.resolve();
    if (!this.initializePromise) {
      this.initializePromise = this.initializeOnce().finally(() => {
        this.initializePromise = undefined;
      });
    }
    return this.initializePromise;
  }

  private async initializeOnce(): Promise<void> {
    this.ensureOpen();
    const result = await this.runtime.rpc.request("initialize", {
      clientInfo: { name: "graft", title: "Graft", version: "0.0.0" },
    });
    if (!isObject(result))
      throw new Error("Codex returned invalid initialize result");
    this.runtime.rpc.notify("initialized", {});
    this.initialized = true;
  }

  async startThread(
    cwd = this.cwd,
    settings: CodexThreadStartSettings = {},
  ): Promise<CodexThread> {
    this.ensureReady();
    const thread = parseThreadResponse(
      await this.runtime.rpc.request("thread/start", { cwd, ...settings }),
    );
    this.threads.set(thread.id, thread);
    return thread;
  }

  async resumeThread(threadId: string): Promise<CodexThread> {
    this.ensureReady();
    const thread = parseThreadResponse(
      await this.runtime.rpc.request("thread/resume", {
        threadId,
        excludeTurns: true,
      }),
    );
    this.threads.set(thread.id, thread);
    return thread;
  }

  async forkThread(
    threadId: string,
    lastTurnId?: string,
  ): Promise<CodexThread> {
    this.ensureReady();
    const thread = parseThreadResponse(
      await this.runtime.rpc.request("thread/fork", {
        threadId,
        excludeTurns: true,
        ...(lastTurnId ? { lastTurnId } : {}),
      }),
    );
    this.threads.set(thread.id, thread);
    return thread;
  }

  async sendPrompt(threadId: string, text: string): Promise<CodexTurn> {
    this.ensureReady();
    if (!this.threads.has(threadId))
      throw new Error(`Unknown Codex thread ${threadId}`);
    if (text.trim().length === 0) throw new Error("Prompt cannot be empty");
    if (this.activeThreads.has(threadId)) {
      throw new Error(`Thread ${threadId} already has an active turn`);
    }
    this.activeThreads.add(threadId);
    this.startingThreads.add(threadId);

    let turnId: string;
    try {
      turnId = parseTurnId(
        await this.runtime.rpc.request("turn/start", {
          threadId,
          input: [{ type: "text", text }],
        }),
      );
    } catch (error) {
      this.activeThreads.delete(threadId);
      this.startingThreads.delete(threadId);
      for (const candidate of this.startedTurns) {
        if (candidate.startsWith(`${threadId}\0`))
          this.startedTurns.delete(candidate);
      }
      throw error;
    }

    const key = turnKey(threadId, turnId);
    const early = this.earlyCompletions.get(key);
    this.startingThreads.delete(threadId);
    for (const candidate of this.earlyCompletions.keys()) {
      if (candidate.startsWith(`${threadId}\0`))
        this.earlyCompletions.delete(candidate);
    }
    if (early) {
      this.activeThreads.delete(threadId);
      this.startedTurns.delete(key);
      return { threadId, turnId, completed: Promise.resolve(early) };
    }
    if (this.closed) {
      this.activeThreads.delete(threadId);
      throw new Error("Codex connection closed before turn completion");
    }
    const completed = new Promise<TurnOutcome>((resolve, reject) => {
      this.pendingTurns.set(key, { resolve, reject });
    });
    return { threadId, turnId, completed };
  }

  async interruptTurn(threadId: string, turnId: string): Promise<void> {
    this.ensureReady();
    const key = turnKey(threadId, turnId);
    if (!this.pendingTurns.has(key))
      throw new Error(`Turn ${turnId} is not active`);
    if (!this.startedTurns.has(key)) {
      if (this.startWaiters.has(key)) {
        throw new Error(`Interruption already pending for turn ${turnId}`);
      }
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          this.startWaiters.delete(key);
          reject(new Error(`Timed out waiting for turn ${turnId} to start`));
        }, 15_000);
        this.startWaiters.set(key, { resolve, reject, timer });
      });
    }
    if (!this.pendingTurns.has(key))
      throw new Error(`Turn ${turnId} already completed`);
    await this.runtime.rpc.request("turn/interrupt", { threadId, turnId });
  }

  respondToApproval(
    requestId: ApprovalRequestId,
    choice: ApprovalChoice,
  ): void {
    this.ensureReady();
    const pending = this.pendingApprovals.get(requestId);
    if (!pending) throw new Error(`Unknown approval request ${requestId}`);
    const result = buildApprovalResponse(pending.request, choice);
    this.pendingApprovals.delete(requestId);
    pending.resolve(result);
  }

  disconnect(): Promise<CodexProcessExit> {
    this.failActive(new Error("Codex connection closed by client"));
    return this.runtime.stop();
  }

  private receiveNotification(
    method: string,
    params: unknown,
    envelope: JsonObject,
  ): void {
    if (
      method === "turn/started" &&
      isObject(params) &&
      isObject(params.turn)
    ) {
      const threadId = stringOrNull(params.threadId);
      const turnId = stringOrNull(params.turn.id);
      if (threadId && turnId && this.activeThreads.has(threadId)) {
        const key = turnKey(threadId, turnId);
        this.startedTurns.add(key);
        const waiter = this.startWaiters.get(key);
        if (waiter) {
          clearTimeout(waiter.timer);
          this.startWaiters.delete(key);
          waiter.resolve();
        }
      }
    }

    if (
      method === "turn/completed" &&
      isObject(params) &&
      isObject(params.turn)
    ) {
      const threadId = stringOrNull(params.threadId);
      const turnId = stringOrNull(params.turn.id);
      if (threadId && turnId) {
        const outcome: TurnOutcome = {
          threadId,
          turnId,
          status: stringOrNull(params.turn.status) ?? "unknown",
          error: params.turn.error,
          raw: params.turn,
        };
        const key = turnKey(threadId, turnId);
        this.startedTurns.delete(key);
        const waiter = this.startWaiters.get(key);
        if (waiter) {
          clearTimeout(waiter.timer);
          this.startWaiters.delete(key);
          waiter.reject(
            new Error(`Turn ${turnId} completed before interruption`),
          );
        }
        const pending = this.pendingTurns.get(key);
        if (pending) {
          this.pendingTurns.delete(key);
          this.activeThreads.delete(threadId);
          pending.resolve(outcome);
        } else if (this.startingThreads.has(threadId)) {
          this.earlyCompletions.set(key, outcome);
        }
      }
    }

    if (method === "serverRequest/resolved" && isObject(params)) {
      const requestId = params.requestId;
      if (typeof requestId === "string" || typeof requestId === "number") {
        const pending = this.pendingApprovals.get(requestId);
        if (pending) {
          this.pendingApprovals.delete(requestId);
          pending.reject(
            new Error(`Approval request ${requestId} resolved by Codex`),
          );
        }
      }
    }

    for (const listener of this.notificationListeners) {
      try {
        listener({
          method,
          params,
          emittedAtMs:
            typeof envelope.emittedAtMs === "number" &&
            Number.isFinite(envelope.emittedAtMs)
              ? envelope.emittedAtMs
              : null,
          rawEnvelope: envelope,
        });
      } catch (error) {
        this.reportError(
          error instanceof Error ? error : new Error(String(error)),
        );
      }
    }
  }

  private receiveServerRequest(
    requestId: RequestId,
    method: string,
    params: unknown,
  ): Promise<JsonObject> {
    const request = parseApprovalRequest(requestId, method, params);
    if (!request) throw new Error(`Unsupported Codex server request ${method}`);
    if (this.pendingApprovals.has(requestId)) {
      throw new Error(`Duplicate Codex approval request ${requestId}`);
    }
    if (this.approvalListeners.size === 0) {
      throw new Error("No approval controller is attached");
    }
    return new Promise((resolve, reject) => {
      this.pendingApprovals.set(requestId, { request, resolve, reject });
      try {
        for (const listener of this.approvalListeners) listener(request);
      } catch (error) {
        this.pendingApprovals.delete(requestId);
        const failure =
          error instanceof Error ? error : new Error(String(error));
        this.reportError(failure);
        reject(failure);
      }
    });
  }

  private handleExit(exit: CodexProcessExit): void {
    if (this.failureStopTimer) clearTimeout(this.failureStopTimer);
    const error =
      exit.error ??
      new Error(`Codex App Server exited with code ${exit.code ?? "unknown"}`);
    this.runtime.rpc.abort(error);
    this.failActive(error);
    if (!exit.expected) this.reportError(error);
  }

  private failActive(error: Error): void {
    if (this.closed) return;
    this.closed = true;
    for (const pending of this.pendingTurns.values()) pending.reject(error);
    this.pendingTurns.clear();
    this.startedTurns.clear();
    for (const waiter of this.startWaiters.values()) {
      clearTimeout(waiter.timer);
      waiter.reject(error);
    }
    this.startWaiters.clear();
    this.activeThreads.clear();
    this.startingThreads.clear();
    this.earlyCompletions.clear();
    for (const pending of this.pendingApprovals.values()) pending.reject(error);
    this.pendingApprovals.clear();
  }

  private reportError(error: Error): void {
    for (const listener of this.errorListeners) {
      try {
        listener(error);
      } catch {
        // A diagnostic listener cannot interrupt the backend.
      }
    }
  }

  private ensureOpen(): void {
    if (this.closed) throw new Error("Codex connection is closed");
  }

  private ensureReady(): void {
    this.ensureOpen();
    if (!this.initialized)
      throw new Error("Codex connection is not initialized");
  }
}
