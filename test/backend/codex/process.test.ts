import { describe, expect, it } from "vitest";
import { CodexProcess } from "../../../src/backend/codex/process.js";

const cwd = process.cwd();

describe("CodexProcess", () => {
  it("closes a child gracefully and reports an expected exit", async () => {
    const runtime = CodexProcess.start({
      cwd,
      command: process.execPath,
      args: [
        "-e",
        "process.stdin.resume(); process.stdin.on('end', () => process.exit(0));",
      ],
    });

    const exit = await runtime.stop();
    expect(exit).toMatchObject({ code: 0, expected: true });
    await expect(runtime.exit).resolves.toEqual(exit);
    await expect(runtime.stop()).resolves.toEqual(exit);
  });

  it("reports an unexpected nonzero exit and closes pending RPC requests", async () => {
    const runtime = CodexProcess.start({
      cwd,
      command: process.execPath,
      args: ["-e", "setTimeout(() => process.exit(7), 10);"],
    });
    const pending = runtime.rpc.request("initialize", {});
    const rejection = pending.catch((error: unknown) => error);

    const exit = await runtime.exit;
    expect(exit).toMatchObject({ code: 7, expected: false });
    expect(await rejection).toBeInstanceOf(Error);
  });

  it("forces an unresponsive child to exit after the graceful deadline", async () => {
    const runtime = CodexProcess.start({
      cwd,
      command: process.execPath,
      args: ["-e", "setInterval(() => {}, 1000);"],
    });
    const exit = await runtime.stop(50, 3_000);
    expect(exit.expected).toBe(true);
  });

  it("reports a missing executable without hanging", async () => {
    const runtime = CodexProcess.start({
      cwd,
      command: "graft-executable-that-does-not-exist",
      args: [],
    });

    const exit = await runtime.exit;
    expect(exit.expected).toBe(false);
    expect(exit.error?.message).toMatch(/ENOENT|not found/i);
  });

  it("forwards stderr chunks without retaining them", async () => {
    let stderr = "";
    const runtime = CodexProcess.start({
      cwd,
      command: process.execPath,
      args: ["-e", "process.stderr.write('runtime warning');"],
      onStderr: (chunk) => {
        stderr += chunk;
      },
    });
    await runtime.exit;
    expect(stderr).toContain("runtime warning");
  });
});
