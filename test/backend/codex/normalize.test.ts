import { describe, expect, it } from "vitest";
import type {
  CodexNotification,
  CodexThread,
} from "../../../src/backend/codex/client.js";
import {
  normalizeCodexApproval,
  normalizeCodexNotification,
  normalizeCodexThread,
} from "../../../src/backend/codex/normalize.js";
import {
  agentEdges,
  createSession,
  reduceSession,
  sessionEvents,
} from "../../../src/session/model.js";

function notification(
  method: string,
  params: unknown,
  emittedAtMs: number | null = null,
): CodexNotification {
  return {
    method,
    params,
    emittedAtMs,
    rawEnvelope: {
      method,
      params,
      ...(emittedAtMs === null ? {} : { emittedAtMs }),
    },
  };
}

describe("Codex event normalization", () => {
  it("records both structured thread relationships without inferring others", () => {
    const raw = {
      id: "child",
      name: "Review",
      parentThreadId: "main",
      forkedFromId: "source",
    };
    const thread: CodexThread = {
      id: "child",
      sessionId: "s",
      parentThreadId: "main",
      forkedFromId: "source",
      raw,
      effectiveSettings: null,
    };
    const events = normalizeCodexThread("s", thread, "2026-12-11T12:00:00Z");
    expect(events.map((event) => event.kind)).toEqual([
      "agent.observed",
      "agent.observed",
      "agent.observed",
    ]);
    const state = [
      ...events,
      ...normalizeCodexNotification(
        "s",
        notification("thread/started", { thread: { id: "main" } }),
      ),
      ...normalizeCodexNotification(
        "s",
        notification("thread/started", { thread: { id: "source" } }),
      ),
    ].reduce(reduceSession, createSession("s"));
    expect(agentEdges(state, state.agents.A001!)).toEqual([
      { parentId: "A002", kind: "native" },
      { parentId: "A003", kind: "fork" },
    ]);
    expect(sessionEvents(state)[0]?.raw).toBe(raw);
  });

  it("maps streamed and completed message items using server timestamps", () => {
    const delta = normalizeCodexNotification(
      "s",
      notification(
        "item/agentMessage/delta",
        {
          threadId: "main",
          turnId: "turn",
          itemId: "message",
          delta: "Hel",
        },
        1_797_000_000_000,
      ),
    );
    const completed = normalizeCodexNotification(
      "s",
      notification("item/completed", {
        threadId: "main",
        turnId: "turn",
        item: { type: "agentMessage", id: "message", text: "Hello" },
      }),
    );
    const state = [...delta, ...completed].reduce(
      reduceSession,
      createSession("s"),
    );
    expect(delta[0]?.at).toBe(new Date(1_797_000_000_000).toISOString());
    expect(Object.values(state.messages)[0]).toMatchObject({
      text: "Hello",
      completed: true,
    });
  });

  it("normalizes structured user text for the shared conversation", () => {
    const events = normalizeCodexNotification(
      "s",
      notification("item/completed", {
        threadId: "main",
        turnId: "turn",
        item: {
          type: "userMessage",
          id: "prompt",
          content: [{ type: "text", text: "Implement authentication" }],
        },
      }),
    );
    const state = events.reduce(reduceSession, createSession("s"));
    expect(Object.values(state.messages)[0]).toMatchObject({
      role: "user",
      text: "Implement authentication",
    });
  });

  it("draws a native edge only for a completed spawnAgent call", () => {
    const common = { threadId: "main", turnId: "turn" };
    const send = normalizeCodexNotification(
      "s",
      notification("item/completed", {
        ...common,
        item: {
          type: "collabAgentToolCall",
          id: "send",
          tool: "sendInput",
          senderThreadId: "main",
          receiverThreadIds: ["other"],
          status: "completed",
        },
      }),
    );
    const spawn = normalizeCodexNotification(
      "s",
      notification("item/completed", {
        ...common,
        item: {
          type: "collabAgentToolCall",
          id: "spawn",
          tool: "spawnAgent",
          senderThreadId: "main",
          receiverThreadIds: ["child"],
          status: "completed",
        },
      }),
    );
    expect(send).toHaveLength(1);
    expect(spawn).toHaveLength(2);
    const state = [...send, ...spawn].reduce(reduceSession, createSession("s"));
    expect(state.agents.A002?.threadId).toBe("child");
    expect(agentEdges(state, state.agents.A002!)).toEqual([
      { parentId: "A001", kind: "native" },
    ]);
  });

  it("maps approval resolution and retrying errors without failing the agent", () => {
    const requested = normalizeCodexApproval(
      "s",
      {
        requestId: 0,
        threadId: "main",
        turnId: "turn",
        itemId: "command",
        kind: "command",
        command: "git status",
        cwd: "C:\\work",
        reason: null,
        networkApprovalContext: null,
        rawParams: { threadId: "main", turnId: "turn", itemId: "command" },
      },
      "2026-12-11T12:00:00Z",
    );
    const approval = normalizeCodexNotification(
      "s",
      notification("serverRequest/resolved", {
        threadId: "main",
        requestId: 0,
      }),
    );
    const error = normalizeCodexNotification(
      "s",
      notification("error", {
        threadId: "main",
        turnId: "turn",
        error: { message: "Retrying" },
        willRetry: true,
      }),
    );
    expect(approval[0]).toMatchObject({
      kind: "approval.resolved",
      requestId: 0,
    });
    expect(error[0]).toMatchObject({ kind: "backend.error", willRetry: true });
    const state = [requested, ...approval, ...error].reduce(
      reduceSession,
      createSession("s"),
    );
    expect(state.agents.A001?.status).toBe("unknown");
    expect(state.errors).toEqual(["Retrying"]);
    expect(Object.values(state.approvals)[0]).toMatchObject({
      summary: "git status",
      state: "resolved",
    });
  });
});
