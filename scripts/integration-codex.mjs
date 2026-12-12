import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { CodexClient } from "../dist/backend/codex/client.js";

const cwd = resolve(".local/codex-client-integration");
await mkdir(cwd, { recursive: true });

const interruptMode = process.argv.includes("--interrupt");
const counts = new Map();
const itemTypes = new Map();
let messageText = "";
let approvalCount = 0;
let client;
try {
  client = await CodexClient.connect({ cwd });
  client.subscribeNotifications(({ method, params }) => {
    counts.set(method, (counts.get(method) ?? 0) + 1);
    if (method === "item/completed" && typeof params?.item?.type === "string") {
      itemTypes.set(
        params.item.type,
        (itemTypes.get(params.item.type) ?? 0) + 1,
      );
    }
    if (
      method === "item/agentMessage/delta" &&
      typeof params?.delta === "string"
    ) {
      messageText += params.delta;
    }
  });
  client.subscribeApprovals((request) => {
    approvalCount += 1;
    // This prompt should not need approval. If it does, fail closed.
    client.respondToApproval(
      request.requestId,
      request.kind === "permissions"
        ? { kind: "permissions", grant: "none" }
        : { kind: request.kind, decision: "decline" },
    );
  });

  const thread = await client.startThread();
  console.log(`thread/start: ${thread.id}`);
  const turn = await client.sendPrompt(
    thread.id,
    interruptMode
      ? 'Run the command `node -e "setTimeout(() => process.exit(0), 20000)"` in this directory, then reply READY. Do not modify files.'
      : "Reply with exactly READY. Do not use tools or modify files.",
  );
  const turnResult = turn.completed.then(
    (outcome) => ({ outcome }),
    (error) => ({ error }),
  );
  if (interruptMode) {
    try {
      await client.interruptTurn(thread.id, turn.turnId);
      console.log(`turn/interrupt: ${turn.turnId}`);
    } catch (error) {
      console.log(
        "notifications before interrupt failure:",
        Object.fromEntries(counts),
      );
      throw error;
    }
  }
  let timeoutId;
  const timeout = new Promise((_, reject) => {
    timeoutId = setTimeout(
      () => reject(new Error("Turn did not complete within 90 seconds")),
      90_000,
    );
  });
  let outcome;
  try {
    const result = await Promise.race([turnResult, timeout]);
    if (result.error) throw result.error;
    outcome = result.outcome;
  } catch (error) {
    console.error(
      "notifications before turn failure:",
      Object.fromEntries(counts),
    );
    console.error("streamed characters before failure:", messageText.length);
    try {
      await client.interruptTurn(thread.id, turn.turnId);
    } catch {
      // Preserve the timeout or turn failure that prompted interruption.
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
  console.log(`turn/completed: ${outcome.status}`);
  if (interruptMode) {
    if (outcome.status !== "interrupted") {
      throw new Error(`Expected interrupted turn, got ${outcome.status}`);
    }
  } else {
    if (outcome.status !== "completed") throw new Error("Turn did not succeed");
    if (messageText.length === 0)
      throw new Error("No agent message delta arrived");

    const resumed = await client.resumeThread(thread.id);
    if (resumed.id !== thread.id)
      throw new Error("Resume returned a different thread");
    console.log(`thread/resume: ${resumed.id}`);

    const forked = await client.forkThread(thread.id, turn.turnId);
    if (forked.id === thread.id)
      throw new Error("Fork reused the parent thread ID");
    console.log(`thread/fork: ${forked.id}`);
  }

  if (approvalCount !== 0) throw new Error("Unexpected approval was requested");
  console.log("notifications:", Object.fromEntries(counts));
  console.log("completed item types:", Object.fromEntries(itemTypes));
} finally {
  if (client) {
    const exit = await client.disconnect();
    console.log(`app-server exit: ${exit.code ?? "unknown"}`);
  }
}
