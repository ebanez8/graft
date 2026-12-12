import type { Readable, Writable } from "node:stream";
import { createInterface } from "node:readline";

export type RequestId = number | string;
type JsonObject = Record<string, unknown>;

export class RpcResponseError extends Error {
  constructor(
    readonly code: number,
    message: string,
    readonly data?: unknown,
  ) {
    super(message);
    this.name = "RpcResponseError";
  }
}

export interface JsonlRpcHandlers {
  onNotification?: (
    method: string,
    params: unknown,
    envelope: JsonObject,
  ) => void;
  onServerRequest?: (
    id: RequestId,
    method: string,
    params: unknown,
  ) => Promise<unknown> | unknown;
  onProtocolError?: (error: Error) => void;
  onClose?: (error: Error) => void;
}

interface PendingRequest {
  resolve: (result: unknown) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isRequestId(value: unknown): value is RequestId {
  return typeof value === "string" || typeof value === "number";
}

/** Owns one stdio JSONL connection. Process startup and teardown belong elsewhere. */
export class JsonlRpcPeer {
  private readonly lines;
  private readonly pending = new Map<number, PendingRequest>();
  private nextId = 1;
  private closed = false;

  constructor(
    private readonly input: Writable,
    output: Readable,
    private handlers: JsonlRpcHandlers = {},
  ) {
    this.lines = createInterface({ input: output });
    this.lines.on("line", (line) => this.receive(line));
    this.lines.on("close", () =>
      this.fail(new Error("App Server output closed")),
    );
    output.on("error", (error) => this.fail(error));
    input.on("error", (error) => this.fail(error));
  }

  setHandlers(handlers: JsonlRpcHandlers): void {
    this.handlers = handlers;
  }

  request(
    method: string,
    params: unknown,
    timeoutMs = 30_000,
  ): Promise<unknown> {
    if (this.closed)
      return Promise.reject(new Error("App Server connection closed"));
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0)
      return Promise.reject(new RangeError("Request timeout must be positive"));

    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => this.fail(new Error(`App Server request timed out: ${method}`)),
        timeoutMs,
      );
      this.pending.set(id, { resolve, reject, timer });
      try {
        this.write({ id, method, params });
      } catch (error) {
        this.pending.delete(id);
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  notify(method: string, params: unknown): void {
    if (this.closed) throw new Error("App Server connection closed");
    this.write({ method, params });
  }

  close(): void {
    this.fail(new Error("App Server connection closed"));
    this.input.end();
  }

  abort(error: Error): void {
    this.fail(error);
  }

  private write(message: JsonObject): void {
    this.input.write(`${JSON.stringify(message)}\n`);
  }

  private receive(line: string): void {
    if (this.closed) return;

    let message: unknown;
    try {
      message = JSON.parse(line);
    } catch {
      this.protocolError("App Server wrote invalid JSON");
      return;
    }
    if (!isObject(message)) {
      this.protocolError("App Server wrote a non-object message");
      return;
    }

    // Client and server request IDs have independent scopes. A server request
    // may have the same ID as one of our pending client requests.
    if (typeof message.method === "string") {
      if (isRequestId(message.id)) {
        void this.respondToServer(message.id, message.method, message.params);
      } else if (message.id === undefined) {
        try {
          this.handlers.onNotification?.(
            message.method,
            message.params,
            message,
          );
        } catch (error) {
          this.fail(error instanceof Error ? error : new Error(String(error)));
        }
      } else {
        this.protocolError("App Server sent an invalid request ID");
      }
      return;
    }

    if (typeof message.id !== "number") {
      this.protocolError("App Server sent an unrecognized message");
      return;
    }
    const pending = this.pending.get(message.id);
    if (!pending) {
      this.protocolError(
        `App Server responded to unknown request ${message.id}`,
      );
      return;
    }
    this.pending.delete(message.id);
    clearTimeout(pending.timer);

    if (isObject(message.error)) {
      const code =
        typeof message.error.code === "number" ? message.error.code : -1;
      const text =
        typeof message.error.message === "string"
          ? message.error.message
          : "App Server request failed";
      pending.reject(new RpcResponseError(code, text, message.error.data));
    } else if ("result" in message) {
      pending.resolve(message.result);
    } else {
      pending.reject(new Error("App Server response has no result or error"));
    }
  }

  private async respondToServer(
    id: RequestId,
    method: string,
    params: unknown,
  ): Promise<void> {
    if (!this.handlers.onServerRequest) {
      this.write({
        id,
        error: { code: -32601, message: "Unsupported server request" },
      });
      return;
    }
    try {
      const result = await this.handlers.onServerRequest(id, method, params);
      if (result === undefined) {
        throw new Error("Server request handler returned no result");
      }
      if (!this.closed) this.write({ id, result });
    } catch (error) {
      if (!this.closed) {
        this.write({
          id,
          error: {
            code: -32603,
            message:
              error instanceof Error ? error.message : "Server request failed",
          },
        });
      }
    }
  }

  private protocolError(message: string): void {
    const error = new Error(message);
    try {
      this.handlers.onProtocolError?.(error);
    } catch {
      // Diagnostics must not prevent pending calls from failing.
    }
    this.fail(error);
  }

  private fail(error: Error): void {
    if (this.closed) return;
    this.closed = true;
    for (const request of this.pending.values()) {
      clearTimeout(request.timer);
      request.reject(error);
    }
    this.pending.clear();
    this.lines.close();
    try {
      this.handlers.onClose?.(error);
    } catch {
      // A lifecycle observer cannot keep pending RPCs alive.
    }
  }
}
