import { PassThrough } from "node:stream";
import { describe, expect, it } from "vitest";
import {
  CodexClient,
  type CodexRuntime,
} from "../../../src/backend/codex/client.js";
import { JsonlRpcPeer } from "../../../src/backend/codex/jsonl-rpc.js";
import type { CodexProcessExit } from "../../../src/backend/codex/process.js";

function harness() {
  const toServer = new PassThrough();
  const fromServer = new PassThrough();
  const rpc = new JsonlRpcPeer(toServer, fromServer);
  const sent: Array<Record<string, unknown>> = [];
  let buffer = "";
  toServer.on("data", (chunk: Buffer) => {
    buffer += chunk.toString();
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines)
      sent.push(JSON.parse(line) as Record<string, unknown>);
  });

  let resolveExit!: (exit: CodexProcessExit) => void;
  const exit = new Promise<CodexProcessExit>((resolve) => {
    resolveExit = resolve;
  });
  const runtime: CodexRuntime = {
    rpc,
    exit,
    stop: async () => {
      rpc.close();
      const result = { code: 0, signal: null, expected: true };
      resolveExit(result);
      return result;
    },
  };
  const client = new CodexClient(runtime, "C:\\work space");
  const receive = (message: unknown) =>
    fromServer.write(`${JSON.stringify(message)}\n`);
  const respond = (id: number, result: unknown) => receive({ id, result });
  const notify = (method: string, params: unknown) =>
    receive({ method, params });
  const terminate = (code: number) => {
    const result = { code, signal: null, expected: false };
    rpc.abort(new Error("test process exited"));
    resolveExit(result);
  };
  return { client, sent, receive, respond, notify, terminate, fromServer };
}

async function initialize(h: ReturnType<typeof harness>) {
  const ready = h.client.initialize();
  expect(h.sent[0]).toMatchObject({ id: 1, method: "initialize" });
  h.respond(1, { userAgent: "codex" });
  await ready;
  expect(h.sent[1]).toEqual({ method: "initialized", params: {} });
}

async function startThread(h: ReturnType<typeof harness>, id = "thread-1") {
  const starting = h.client.startThread();
  const request = h.sent.at(-1)!;
  h.respond(request.id as number, { thread: { id, sessionId: "session-1" } });
  return await starting;
}

describe("CodexClient", () => {
  it("shares one in-flight initialization request", async () => {
    const h = harness();
    const first = h.client.initialize();
    const second = h.client.initialize();
    expect(h.sent).toHaveLength(1);
    h.respond(1, {});
    await Promise.all([first, second]);
    expect(
      h.sent.filter((message) => message.method === "initialized"),
    ).toHaveLength(1);
    await h.client.disconnect();
  });

  it("initializes and manages new, resumed, and forked threads", async () => {
    const h = harness();
    await initialize(h);
    const first = await startThread(h);
    expect(first).toMatchObject({ id: "thread-1", sessionId: "session-1" });
    expect(h.sent[2]).toMatchObject({
      method: "thread/start",
      params: { cwd: "C:\\work space" },
    });

    const resuming = h.client.resumeThread(first.id);
    expect(h.sent[3]).toMatchObject({
      method: "thread/resume",
      params: { threadId: first.id, excludeTurns: true },
    });
    h.respond(3, { thread: { id: first.id } });
    await expect(resuming).resolves.toMatchObject({ id: first.id });

    const forking = h.client.forkThread(first.id, "turn-1");
    expect(h.sent[4]).toMatchObject({
      method: "thread/fork",
      params: { threadId: first.id, lastTurnId: "turn-1" },
    });
    h.respond(4, { thread: { id: "thread-2", forkedFromId: first.id } });
    await expect(forking).resolves.toMatchObject({
      id: "thread-2",
      forkedFromId: first.id,
    });
    expect(h.client.knownThreads).toHaveLength(2);
    await h.client.disconnect();
  });

  it("requests explicit thread permission settings and reports effective settings", async () => {
    const h = harness();
    await initialize(h);
    const starting = h.client.startThread("C:\\approval probe", {
      approvalPolicy: "on-request",
      approvalsReviewer: "user",
      sandbox: "read-only",
    });
    expect(h.sent[2]).toEqual({
      id: 2,
      method: "thread/start",
      params: {
        cwd: "C:\\approval probe",
        approvalPolicy: "on-request",
        approvalsReviewer: "user",
        sandbox: "read-only",
      },
    });
    h.respond(2, {
      thread: { id: "probe" },
      approvalPolicy: "on-request",
      approvalsReviewer: "user",
      sandbox: { type: "readOnly", networkAccess: false },
    });
    await expect(starting).resolves.toMatchObject({
      effectiveSettings: {
        approvalPolicy: "on-request",
        approvalsReviewer: "user",
        sandboxType: "readOnly",
      },
    });
    await h.client.disconnect();
  });

  it("submits a prompt and delivers streamed notifications and final status", async () => {
    const h = harness();
    await initialize(h);
    await startThread(h);
    const seen: string[] = [];
    h.client.subscribeNotifications(({ method }) => seen.push(method));

    const starting = h.client.sendPrompt("thread-1", "Explain this file");
    expect(h.sent.at(-1)).toMatchObject({
      method: "turn/start",
      params: {
        threadId: "thread-1",
        input: [{ type: "text", text: "Explain this file" }],
      },
    });
    h.respond(3, { turn: { id: "turn-1" } });
    const turn = await starting;
    h.notify("item/agentMessage/delta", {
      threadId: "thread-1",
      turnId: "turn-1",
      itemId: "message-1",
      delta: "Ready",
    });
    h.notify("turn/completed", {
      threadId: "thread-1",
      turn: { id: "turn-1", status: "completed" },
    });
    await expect(turn.completed).resolves.toMatchObject({
      turnId: "turn-1",
      status: "completed",
    });
    expect(seen).toEqual(["item/agentMessage/delta", "turn/completed"]);
    await h.client.disconnect();
  });

  it("handles completion before the turn/start response", async () => {
    const h = harness();
    await initialize(h);
    await startThread(h);
    const starting = h.client.sendPrompt("thread-1", "Quick answer");
    h.notify("turn/completed", {
      threadId: "thread-1",
      turn: {
        id: "turn-early",
        status: "failed",
        error: { message: "offline" },
      },
    });
    h.respond(3, { turn: { id: "turn-early" } });
    const turn = await starting;
    await expect(turn.completed).resolves.toMatchObject({
      status: "failed",
      error: { message: "offline" },
    });
    await h.client.disconnect();
  });

  it("isolates a throwing notification subscriber from the active turn", async () => {
    const h = harness();
    await initialize(h);
    await startThread(h);
    const errors: string[] = [];
    h.client.subscribeErrors((error) => errors.push(error.message));
    h.client.subscribeNotifications(() => {
      throw new Error("view crashed");
    });
    const starting = h.client.sendPrompt("thread-1", "Continue");
    h.respond(3, { turn: { id: "turn-1" } });
    const turn = await starting;
    h.notify("item/agentMessage/delta", {
      threadId: "thread-1",
      turnId: "turn-1",
      itemId: "item-1",
      delta: "still running",
    });
    h.notify("turn/completed", {
      threadId: "thread-1",
      turn: { id: "turn-1", status: "completed" },
    });
    await expect(turn.completed).resolves.toMatchObject({
      status: "completed",
    });
    expect(errors).toEqual(["view crashed", "view crashed"]);
    await h.client.disconnect();
  });

  it("holds an approval until an explicit matching decision arrives", async () => {
    const h = harness();
    await initialize(h);
    const approvals: string[] = [];
    h.client.subscribeApprovals((request) => approvals.push(request.kind));
    h.receive({
      id: "approval-1",
      method: "item/commandExecution/requestApproval",
      params: {
        threadId: "thread-1",
        turnId: "turn-1",
        itemId: "item-1",
        command: "git status",
      },
    });
    expect(approvals).toEqual(["command"]);
    expect(h.client.pendingApprovalRequests).toHaveLength(1);
    expect(h.sent).toHaveLength(2);
    expect(() =>
      h.client.respondToApproval("approval-1", {
        kind: "fileChange",
        decision: "accept",
      }),
    ).toThrow("does not match");

    h.client.respondToApproval("approval-1", {
      kind: "command",
      decision: "decline",
    });
    await new Promise<void>((resolve) => queueMicrotask(resolve));
    expect(h.sent[2]).toEqual({
      id: "approval-1",
      result: { decision: "decline" },
    });
    expect(h.client.pendingApprovalRequests).toHaveLength(0);
    await h.client.disconnect();
  });

  it("interrupts with thread and turn IDs and reports interrupted completion", async () => {
    const h = harness();
    await initialize(h);
    await startThread(h);
    const starting = h.client.sendPrompt("thread-1", "Keep working");
    h.respond(3, { turn: { id: "turn-1" } });
    const turn = await starting;
    const interrupting = h.client.interruptTurn("thread-1", turn.turnId);
    expect(h.sent).toHaveLength(4);
    h.notify("turn/started", {
      threadId: "thread-1",
      turn: { id: "turn-1", status: "inProgress" },
    });
    await new Promise<void>((resolve) => queueMicrotask(resolve));
    expect(h.sent[4]).toMatchObject({
      method: "turn/interrupt",
      params: { threadId: "thread-1", turnId: "turn-1" },
    });
    h.respond(4, {});
    await interrupting;
    h.notify("turn/completed", {
      threadId: "thread-1",
      turn: { id: "turn-1", status: "interrupted" },
    });
    await expect(turn.completed).resolves.toMatchObject({
      status: "interrupted",
    });
    await h.client.disconnect();
  });

  it("does not claim interruption if the turn completes before it starts", async () => {
    const h = harness();
    await initialize(h);
    await startThread(h);
    const starting = h.client.sendPrompt("thread-1", "Quick answer");
    h.respond(3, { turn: { id: "turn-1" } });
    const turn = await starting;
    const interrupting = h.client.interruptTurn("thread-1", turn.turnId);
    h.notify("turn/completed", {
      threadId: "thread-1",
      turn: { id: "turn-1", status: "completed" },
    });
    await expect(interrupting).rejects.toThrow("completed before interruption");
    await expect(turn.completed).resolves.toMatchObject({
      status: "completed",
    });
    expect(h.sent).toHaveLength(4);
    await h.client.disconnect();
  });

  it("fails active turns when the runtime exits unexpectedly", async () => {
    const h = harness();
    await initialize(h);
    await startThread(h);
    const starting = h.client.sendPrompt("thread-1", "Work");
    h.respond(3, { turn: { id: "turn-1" } });
    const turn = await starting;
    const rejection = turn.completed.catch((error: unknown) => error);
    h.terminate(7);
    expect(((await rejection) as Error).message).toContain(
      "test process exited",
    );
    await expect(h.client.exit).resolves.toMatchObject({
      code: 7,
      expected: false,
    });
    await expect(h.client.sendPrompt("thread-1", "Again")).rejects.toThrow(
      "closed",
    );
  });

  it("fails an active turn when stdout closes before process exit", async () => {
    const h = harness();
    await initialize(h);
    await startThread(h);
    const errors: string[] = [];
    h.client.subscribeErrors((error) => errors.push(error.message));
    const starting = h.client.sendPrompt("thread-1", "Work");
    h.respond(3, { turn: { id: "turn-1" } });
    const turn = await starting;
    const rejection = turn.completed.catch((error: unknown) => error);
    h.fromServer.end();
    expect(((await rejection) as Error).message).toContain("output closed");
    expect(errors).toContain("App Server output closed");
    await h.client.disconnect();
  });
});
