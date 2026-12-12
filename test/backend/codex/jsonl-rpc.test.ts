import { PassThrough } from "node:stream";
import { describe, expect, it, vi } from "vitest";
import {
  JsonlRpcPeer,
  RpcResponseError,
} from "../../../src/backend/codex/jsonl-rpc.js";

function connection(
  handlers: ConstructorParameters<typeof JsonlRpcPeer>[2] = {},
) {
  const toServer = new PassThrough();
  const fromServer = new PassThrough();
  const peer = new JsonlRpcPeer(toServer, fromServer, handlers);
  const sent: Array<Record<string, unknown>> = [];
  let buffered = "";
  toServer.on("data", (chunk: Buffer) => {
    buffered += chunk.toString();
    const lines = buffered.split("\n");
    buffered = lines.pop() ?? "";
    for (const line of lines)
      sent.push(JSON.parse(line) as Record<string, unknown>);
  });
  const receive = (message: unknown) =>
    fromServer.write(`${JSON.stringify(message)}\n`);
  return { peer, toServer, fromServer, sent, receive };
}

describe("JsonlRpcPeer", () => {
  it("frames split JSONL, correlates responses, and dispatches notifications", async () => {
    const notifications: string[] = [];
    const { peer, fromServer, sent } = connection({
      onNotification: (method) => notifications.push(method),
    });
    const response = peer.request("initialize", {
      clientInfo: { name: "graft" },
    });
    expect(sent[0]).toMatchObject({ id: 1, method: "initialize" });

    fromServer.write('{"method":"thread/started","params":{}}\n{"id":');
    fromServer.write('1,"result":{"ready":true}}\n');
    await expect(response).resolves.toEqual({ ready: true });
    expect(notifications).toEqual(["thread/started"]);
    peer.close();
  });

  it("retains the notification envelope timestamp for event normalization", () => {
    const envelopes: Record<string, unknown>[] = [];
    const { peer, receive } = connection({
      onNotification: (_method, _params, envelope) => envelopes.push(envelope),
    });
    const notification = {
      method: "turn/started",
      params: { threadId: "thread-1", turn: { id: "turn-1" } },
      emittedAtMs: 1_797_000_000_000,
    };
    receive(notification);
    expect(envelopes).toEqual([notification]);
    peer.close();
  });

  it("keeps server request IDs separate from client response IDs", async () => {
    const requestIds: Array<number | string> = [];
    const { peer, sent, receive } = connection({
      onServerRequest: async (id) => {
        requestIds.push(id);
        return { decision: "decline" };
      },
    });
    const pending = peer.request("turn/start", {});
    receive({
      id: 1,
      method: "item/commandExecution/requestApproval",
      params: {},
    });
    await new Promise<void>((resolve) => queueMicrotask(resolve));
    expect(requestIds).toEqual([1]);
    expect(sent[1]).toEqual({ id: 1, result: { decision: "decline" } });
    receive({ id: 1, result: { turn: { id: "turn-1" } } });
    await expect(pending).resolves.toEqual({ turn: { id: "turn-1" } });
    peer.close();
  });

  it("matches concurrent client responses even when they arrive out of order", async () => {
    const { peer, receive, sent } = connection();
    const first = peer.request("thread/start", {});
    const second = peer.request("thread/list", {});
    expect(sent.map((message) => message.id)).toEqual([1, 2]);
    receive({ id: 2, result: { threads: [] } });
    receive({ id: 1, result: { thread: { id: "thread-1" } } });
    await expect(first).resolves.toEqual({ thread: { id: "thread-1" } });
    await expect(second).resolves.toEqual({ threads: [] });
    peer.close();
  });

  it("rejects unsupported server requests without approving them", async () => {
    const { peer, sent, receive } = connection();
    receive({
      id: "approval-1",
      method: "item/fileChange/requestApproval",
      params: {},
    });
    expect(sent[0]).toEqual({
      id: "approval-1",
      error: { code: -32601, message: "Unsupported server request" },
    });
    peer.close();
  });

  it("does not send a successful reply when a server handler returns nothing", async () => {
    const { peer, sent, receive } = connection({
      onServerRequest: () => undefined,
    });
    receive({ id: 9, method: "item/permissions/requestApproval", params: {} });
    await new Promise<void>((resolve) => queueMicrotask(resolve));
    expect(sent[0]).toMatchObject({ id: 9, error: { code: -32603 } });
    peer.close();
  });

  it("rejects RPC errors and pending requests when output closes", async () => {
    const { peer, fromServer, receive } = connection();
    const failed = peer.request("thread/start", {});
    receive({ id: 1, error: { code: -32000, message: "unavailable" } });
    await expect(failed).rejects.toBeInstanceOf(RpcResponseError);
    await expect(failed).rejects.toMatchObject({
      code: -32000,
      message: "unavailable",
    });

    const pending = peer.request("thread/resume", {});
    fromServer.end();
    await expect(pending).rejects.toThrow("App Server output closed");
    await expect(peer.request("turn/start", {})).rejects.toThrow("closed");
  });

  it("fails closed on malformed input", async () => {
    const errors: string[] = [];
    const { peer, fromServer } = connection({
      onProtocolError: (error) => errors.push(error.message),
    });
    const pending = peer.request("initialize", {});
    fromServer.write("not json\n");
    await expect(pending).rejects.toThrow("invalid JSON");
    expect(errors).toEqual(["App Server wrote invalid JSON"]);
  });

  it("rejects pending calls even when the protocol error callback throws", async () => {
    const { peer, fromServer } = connection({
      onProtocolError: () => {
        throw new Error("diagnostics failed");
      },
    });
    const pending = peer.request("initialize", {});
    fromServer.write("not json\n");
    await expect(pending).rejects.toThrow("invalid JSON");
  });

  it("fails pending calls on input error or request timeout", async () => {
    const inputError = connection();
    const pending = inputError.peer.request("initialize", {});
    inputError.toServer.destroy(new Error("broken pipe"));
    await expect(pending).rejects.toThrow("broken pipe");

    vi.useFakeTimers();
    try {
      const timeout = connection();
      const stalled = timeout.peer.request("thread/start", {}, 10);
      vi.advanceTimersByTime(10);
      await expect(stalled).rejects.toThrow("timed out");
    } finally {
      vi.useRealTimers();
    }
  });
});
