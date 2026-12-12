/** @jsxImportSource @opentui/react */
import { createCliRenderer } from "@opentui/core";
import { createRoot } from "@opentui/react";
import { basename } from "node:path";
import { createDemoEvents } from "../src/backend/simulated.ts";
import { createSession, reduceSession } from "../src/session/model.ts";
import { Workspace } from "../src/ui/workspace.tsx";

const sessionId = "workspace-live-demo";
const extraWorkers = process.argv.includes("--many") ? 50 : 0;
const session = createDemoEvents(sessionId, extraWorkers).reduce(
  reduceSession,
  createSession(sessionId),
);
const renderer = await createCliRenderer({ exitOnCtrlC: true });
createRoot(renderer).render(
  <Workspace
    session={session}
    projectName={basename(process.cwd())}
    backendName="Simulated"
  />,
);
