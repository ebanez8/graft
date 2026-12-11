import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import type { JsonlRpcHandlers } from "./jsonl-rpc.js";
import { JsonlRpcPeer } from "./jsonl-rpc.js";

export interface CodexProcessOptions {
  cwd: string;
  /** Overrides are intended for tests and nonstandard Codex installations. */
  command?: string;
  args?: string[];
  rpcHandlers?: JsonlRpcHandlers;
  onStderr?: (chunk: string) => void;
}

export interface CodexProcessExit {
  code: number | null;
  signal: NodeJS.Signals | null;
  expected: boolean;
  error?: Error;
}

function defaultLaunch(): { command: string; args: string[] } {
  if (process.platform === "win32") {
    // npm installs codex.cmd on PATH. Node cannot spawn a .cmd file directly.
    // The command string is fixed; user-controlled paths stay in spawn's cwd.
    return {
      command: process.env.ComSpec ?? "cmd.exe",
      args: ["/d", "/s", "/c", "codex.cmd app-server --stdio"],
    };
  }
  return { command: "codex", args: ["app-server", "--stdio"] };
}

async function forceTerminateTree(
  child: ChildProcessWithoutNullStreams,
): Promise<void> {
  if (process.platform !== "win32" || child.pid === undefined) {
    child.kill("SIGKILL");
    return;
  }

  // Killing cmd.exe alone can leave the native Codex runtime alive. taskkill
  // targets only this process ID and its children after graceful exit times out.
  await new Promise<void>((resolve) => {
    const killer = spawn(
      "taskkill.exe",
      ["/PID", String(child.pid), "/T", "/F"],
      {
        stdio: "ignore",
        windowsHide: true,
      },
    );
    killer.once("error", () => {
      child.kill("SIGKILL");
      resolve();
    });
    killer.once("close", (code) => {
      if (code !== 0) child.kill("SIGKILL");
      resolve();
    });
  });
}

/** Owns one App Server process. The adapter owns protocol semantics. */
export class CodexProcess {
  readonly rpc: JsonlRpcPeer;
  readonly exit: Promise<CodexProcessExit>;

  private exitInfo: CodexProcessExit | undefined;
  private spawnError: Error | undefined;
  private stopRequested = false;
  private stopPromise: Promise<CodexProcessExit> | undefined;

  private constructor(
    private readonly child: ChildProcessWithoutNullStreams,
    options: CodexProcessOptions,
  ) {
    this.rpc = new JsonlRpcPeer(child.stdin, child.stdout, options.rpcHandlers);
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk: string) => {
      try {
        options.onStderr?.(chunk);
      } catch {
        // A diagnostic consumer must not crash process management.
      }
    });
    child.once("error", (error) => {
      this.spawnError = error;
    });
    this.exit = new Promise((resolve) => {
      child.once("close", (code, signal) => {
        this.exitInfo = {
          code,
          signal,
          expected: this.stopRequested,
          ...(this.spawnError ? { error: this.spawnError } : {}),
        };
        this.rpc.close();
        resolve(this.exitInfo);
      });
    });
  }

  static start(options: CodexProcessOptions): CodexProcess {
    const launch = defaultLaunch();
    const child = spawn(
      options.command ?? launch.command,
      options.args ?? launch.args,
      {
        cwd: options.cwd,
        stdio: ["pipe", "pipe", "pipe"],
        windowsHide: true,
      },
    );
    return new CodexProcess(child, options);
  }

  stop(graceMs = 3_000, forceMs = 3_000): Promise<CodexProcessExit> {
    if (this.exitInfo) return Promise.resolve(this.exitInfo);
    if (this.stopPromise) return this.stopPromise;
    if (
      !Number.isFinite(graceMs) ||
      graceMs < 0 ||
      !Number.isFinite(forceMs) ||
      forceMs <= 0
    ) {
      return Promise.reject(
        new RangeError("Invalid process shutdown deadline"),
      );
    }
    this.stopRequested = true;
    this.stopPromise = this.stopWithin(graceMs, forceMs);
    return this.stopPromise;
  }

  private async stopWithin(
    graceMs: number,
    forceMs: number,
  ): Promise<CodexProcessExit> {
    this.rpc.close();
    const gracefulExit = await this.waitForExit(graceMs);
    if (gracefulExit) return gracefulExit;

    await forceTerminateTree(this.child);
    const forcedExit = await this.waitForExit(forceMs);
    if (forcedExit) return forcedExit;
    throw new Error("Codex App Server did not exit after forced termination");
  }

  private async waitForExit(
    timeoutMs: number,
  ): Promise<CodexProcessExit | undefined> {
    if (this.exitInfo) return this.exitInfo;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        this.exit,
        new Promise<undefined>((resolve) => {
          timer = setTimeout(() => resolve(undefined), timeoutMs);
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
}
