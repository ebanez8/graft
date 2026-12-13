/** @jsxImportSource @opentui/react */
import { act } from "react";
import { testRender } from "@opentui/react/test-utils";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createDemoEvents } from "../src/backend/simulated.ts";
import type { ApprovalAction } from "../src/session/events.ts";
import { createSession, reduceSession } from "../src/session/model.ts";
import { Workspace } from "../src/ui/workspace.tsx";

const outputDir = resolve(".local/interface-renders");
await mkdir(outputDir, { recursive: true });
const sessionId = "approval-workspace";
let state = createDemoEvents(sessionId).reduce(
  reduceSession,
  createSession(sessionId),
);
state = reduceSession(state, {
  kind: "approval.requested",
  sessionId,
  backend: "simulated",
  at: "2026-01-01T13:00:00Z",
  threadId: "security",
  turnId: "security-turn",
  requestId: "approval-security",
  approvalKind: "permissions",
  summary: "Access package registry",
  details: ["Reason: Check dependency versions", "Network: registry.npmjs.org"],
  actions: ["allow-once", "allow-session", "deny"],
});

for (const [width, height] of [
  [52, 20],
  [110, 30],
]) {
  const responses: Array<[number | string, ApprovalAction]> = [];
  const setup = await testRender(
    <Workspace
      session={state}
      projectName="my-project"
      backendName="Codex"
      onApproval={(id, action) => responses.push([id, action])}
    />,
    { width, height },
  );
  try {
    await setup.renderOnce();
    await act(async () => setup.mockInput.pressKey("p"));
    await setup.flush();
    const opened = setup.captureCharFrame();
    await writeFile(
      resolve(outputDir, `workspace-approvals-${width}x${height}.txt`),
      opened,
    );
    if (!opened.includes("2 PENDING") || !opened.includes("A005 permissions"))
      throw new Error("Approval queue lost a pending request");
    await act(async () => setup.mockInput.pressArrow("down"));
    await setup.flush();
    if (!setup.captureCharFrame().includes("A005 · Security"))
      throw new Error("ArrowDown did not select the second request");
    await act(async () => setup.mockInput.pressKey("x"));
    await setup.flush();
    if (responses.length !== 0)
      throw new Error("Unavailable cancel action sent a response");
    await act(async () => setup.mockInput.pressKey("d"));
    await setup.flush();
    if (responses.length !== 1 || responses[0]?.[1] !== "deny")
      throw new Error("D did not explicitly deny the selected request");
    if (!setup.captureCharFrame().includes("Response sent"))
      throw new Error("Approval response state is not visible");
  } finally {
    await act(async () => setup.dispose());
  }
}
console.log(`Approval workspace frames: ${outputDir}`);
