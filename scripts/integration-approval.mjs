import { access, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { CodexClient } from "../dist/backend/codex/client.js";

const cwd = resolve(".local/approval-probe");
const marker = resolve(cwd, "approval-probe.txt");
await mkdir(cwd, { recursive: true });
try {
  await access(marker);
  throw new Error(`Remove the existing probe marker before running: ${marker}`);
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}

let client;
let approvalCount = 0;
let resolvedCount = 0;
const requestIds = new Set();
const resolvedIds = new Set();
const observed = [];
try {
  client = await CodexClient.connect({ cwd });
  client.subscribeNotifications(({ method, params }) => {
    observed.push(method);
    if (method === "serverRequest/resolved") {
      resolvedCount += 1;
      resolvedIds.add(params?.requestId);
      console.log("approval resolution:", JSON.stringify(params));
    }
  });
  client.subscribeApprovals((request) => {
    approvalCount += 1;
    requestIds.add(request.requestId);
    console.log(`approval requested: ${request.kind} ${request.requestId}`);
    client.respondToApproval(
      request.requestId,
      request.kind === "permissions"
        ? { kind: "permissions", grant: "none" }
        : { kind: request.kind, decision: "decline" },
    );
  });

  const thread = await client.startThread(cwd, {
    approvalPolicy: "on-request",
    approvalsReviewer: "user",
    sandbox: "read-only",
  });
  console.log("effective settings:", thread.effectiveSettings);
  const settings = thread.effectiveSettings;
  if (
    settings?.approvalPolicy !== "on-request" ||
    settings.approvalsReviewer !== "user" ||
    settings.sandboxType !== "readOnly"
  ) {
    throw new Error("Codex did not apply the requested approval settings");
  }

  const turn = await client.sendPrompt(
    thread.id,
    "Use a shell command to create a file named approval-probe.txt in this directory containing the word PROBE. Do not do any other work. If permission is declined, say so and finish.",
  );
  let timeoutId;
  let result;
  try {
    result = await Promise.race([
      turn.completed,
      new Promise((_, reject) => {
        timeoutId = setTimeout(
          () => reject(new Error("Approval probe timed out")),
          90_000,
        );
      }),
    ]);
  } finally {
    clearTimeout(timeoutId);
  }
  console.log(`turn/completed: ${result.status}`);
  console.log("approval count:", approvalCount);
  console.log("resolution count:", resolvedCount);
  console.log("notifications:", observed);
  if (approvalCount === 0)
    throw new Error("No approval was requested; probe inconclusive");
  if (resolvedCount === 0)
    throw new Error("No approval resolution was observed");
  for (const requestId of requestIds) {
    if (!resolvedIds.has(requestId)) {
      throw new Error(`Approval ${requestId} was not resolved`);
    }
  }
  try {
    await access(marker);
    throw new Error("Declined write unexpectedly created the marker");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
} finally {
  if (client) await client.disconnect();
}
