import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { createInterface } from "node:readline";

// This is a disposable protocol probe, not the production transport. On
// Windows, npm installs Codex as a .cmd shim, which Node must launch via cmd.
const command =
  process.platform === "win32" ? (process.env.ComSpec ?? "cmd.exe") : "codex";
const args =
  process.platform === "win32"
    ? ["/d", "/s", "/c", "codex.cmd app-server --stdio"]
    : ["app-server", "--stdio"];
const startTurn = process.argv.includes("--turn");
const createThread = startTurn || process.argv.includes("--thread");
const cwd = startTurn ? resolve(".local/codex-turn-probe") : process.cwd();
if (startTurn) mkdirSync(cwd, { recursive: true });
const server = spawn(command, args, {
  cwd,
  stdio: ["pipe", "pipe", "inherit"],
  windowsHide: true,
});

let finished = false;
function terminate(): void {
  if (process.platform === "win32" && server.pid) {
    // The cmd shim can leave its native Codex child alive if only cmd is killed.
    spawn("taskkill.exe", ["/PID", String(server.pid), "/T", "/F"], {
      stdio: "ignore",
      windowsHide: true,
    });
  } else {
    server.kill();
  }
}

const deadline = setTimeout(() => {
  console.error("App Server did not complete the probe within 60 seconds.");
  process.exitCode = 1;
  terminate();
}, 60_000);

const notifications = new Map<string, number>();

function send(message: unknown): void {
  server.stdin.write(`${JSON.stringify(message)}\n`);
}

function finish(): void {
  finished = true;
  server.stdin.end();
}

function summarizeNotifications(): void {
  console.log("notifications:", Object.fromEntries(notifications));
}

const lines = createInterface({ input: server.stdout });
lines.on("line", (line) => {
  let message: Record<string, unknown>;
  try {
    message = JSON.parse(line) as Record<string, unknown>;
  } catch {
    console.error("App Server wrote non-JSON output to stdout.");
    process.exitCode = 1;
    finish();
    return;
  }

  if (message.error) {
    console.error("App Server returned an error:", message.error);
    process.exitCode = 1;
    finish();
    return;
  }

  if (typeof message.method === "string" && "id" in message) {
    console.error(`Unexpected server request: ${message.method}`);
    process.exitCode = 1;
    finish();
    return;
  }

  if (message.id === 1) {
    if (!("result" in message)) {
      console.error("initialize returned no result.");
      process.exitCode = 1;
      finish();
      return;
    }
    console.log("initialize: ok");
    send({ method: "initialized", params: {} });
    send({ id: 2, method: "model/list", params: {} });
    return;
  }

  if (message.id === 2) {
    const result = message.result as { data?: unknown[] } | undefined;
    if (!Array.isArray(result?.data)) {
      console.error("model/list returned no model array.");
      process.exitCode = 1;
      finish();
      return;
    }
    console.log(`model/list: ${result.data.length} models`);
    if (createThread) {
      send({ id: 3, method: "thread/start", params: { cwd } });
    } else {
      finish();
    }
    return;
  }

  if (message.id === 3) {
    const result = message.result as { thread?: { id?: string } } | undefined;
    if (!result?.thread?.id) {
      console.error("thread/start returned no thread ID.");
      process.exitCode = 1;
      finish();
      return;
    }
    console.log(`thread/start: ${result.thread.id}`);
    if (startTurn) {
      send({
        id: 4,
        method: "turn/start",
        params: {
          threadId: result.thread.id,
          input: [
            {
              type: "text",
              text: "Reply with exactly READY. Do not use tools or modify files.",
            },
          ],
        },
      });
    } else {
      finish();
    }
    return;
  }

  if (message.id === 4) {
    const result = message.result as { turn?: { id?: string } } | undefined;
    if (!result?.turn?.id) {
      console.error("turn/start returned no turn ID.");
      process.exitCode = 1;
      finish();
      return;
    }
    console.log(`turn/start: ${result.turn.id}`);
    return;
  }

  if (typeof message.method === "string") {
    notifications.set(
      message.method,
      (notifications.get(message.method) ?? 0) + 1,
    );
    if (message.method === "turn/completed") {
      const params = message.params as
        { turn?: { status?: string } } | undefined;
      console.log(`turn/completed: ${params?.turn?.status ?? "unknown"}`);
      summarizeNotifications();
      if (params?.turn?.status !== "completed") process.exitCode = 1;
      finish();
    }
  }
});

server.on("error", (error) => {
  clearTimeout(deadline);
  console.error("Unable to start Codex App Server:", error.message);
  process.exitCode = 1;
});

server.stdin.on("error", (error) => {
  console.error("Unable to write to Codex App Server:", error.message);
  process.exitCode = 1;
  terminate();
});

server.on("exit", (code) => {
  clearTimeout(deadline);
  if (!finished) {
    console.error("Codex App Server exited before the probe completed.");
    process.exitCode = 1;
  }
  if (code !== 0) {
    console.error(`Codex App Server exited with code ${code ?? "unknown"}.`);
    process.exitCode = 1;
  }
});

send({
  id: 1,
  method: "initialize",
  params: {
    clientInfo: {
      name: "graft_experiment",
      title: "Graft Experiment",
      version: "0.0.0",
    },
  },
});
