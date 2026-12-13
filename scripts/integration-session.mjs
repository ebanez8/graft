import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { CodexSession } from "../dist/backend/codex/session.js";
import { sessionEvents } from "../dist/session/model.js";

const cwd = resolve(".local/codex-session-integration");
await mkdir(cwd, { recursive: true });
let session;
try {
  session = await CodexSession.start(cwd);
  if (session.mainAgentId !== "A001")
    throw new Error("Main Codex thread did not receive A001");

  let timer;
  let unsubscribe;
  const completed = new Promise((resolveCompletion, rejectCompletion) => {
    timer = setTimeout(
      () =>
        rejectCompletion(
          new Error("Session turn did not finish in 90 seconds"),
        ),
      90_000,
    );
    unsubscribe = session.subscribe(() => {
      const event = sessionEvents(session.snapshot).at(-1);
      if (event?.kind === "approval.requested")
        rejectCompletion(
          new Error("Harmless turn unexpectedly requested approval"),
        );
      if (event?.kind === "backend.failed")
        rejectCompletion(new Error("Codex process exited during the turn"));
      if (event?.kind === "turn.completed") resolveCompletion(event);
    });
  });
  try {
    await session.submit(
      "Reply with exactly READY. Do not use tools or modify files.",
    );
    const result = await completed;
    if (result.status !== "completed")
      throw new Error(`Turn ended with ${result.status}`);
  } finally {
    clearTimeout(timer);
    unsubscribe();
  }

  const messages = Object.values(session.snapshot.messages);
  const user = messages.filter((message) => message.role === "user");
  const assistant = messages.filter((message) => message.role === "assistant");
  if (user.length !== 1 || assistant.length === 0 || !assistant[0].completed)
    throw new Error("Normalized transcript lost or duplicated a message");
  console.log("normalized session:", {
    agents: Object.keys(session.snapshot.agents).length,
    userMessages: user.length,
    assistantMessages: assistant.length,
    events: session.snapshot.eventCount,
  });
} finally {
  if (session) {
    const exit = await session.stop();
    console.log(`app-server exit: ${exit.code ?? "unknown"}`);
  }
}
