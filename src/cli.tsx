#!/usr/bin/env bun
import { createCliRenderer } from "@opentui/core";
import { createRoot } from "@opentui/react";
import { basename } from "node:path";
import { CodexSession } from "./backend/codex/session.js";
import { LiveCodex } from "./ui/live-codex.js";

const command = process.argv[2];
if (command !== "codex") {
  process.stdout.write("Usage: graft codex\n");
  process.exitCode = command === undefined || command === "--help" ? 0 : 2;
} else {
  const cwd = process.cwd();
  let controller: CodexSession | undefined;
  try {
    controller = await CodexSession.start(cwd);
    const liveController = controller;
    const renderer = await createCliRenderer({ exitOnCtrlC: false });
    const root = createRoot(renderer);
    root.render(
      <LiveCodex controller={liveController} projectName={basename(cwd)} />,
    );
    let closing: Promise<void> | undefined;
    let interrupting = false;
    const close = () => {
      closing ??= (async () => {
        renderer.destroy();
        await renderer.closed;
        await liveController.stop();
      })();
      return closing;
    };
    renderer.keyInput.on("keypress", (event) => {
      if (event.name !== "c" || !event.ctrl) return;
      event.preventDefault();
      event.stopPropagation();
      if (liveController.hasActiveTurn) {
        if (interrupting) return;
        interrupting = true;
        void liveController
          .interrupt()
          .catch((error: unknown) => {
            renderer.triggerNotification(String(error), "Interrupt failed");
          })
          .finally(() => {
            interrupting = false;
          });
      } else {
        void close();
      }
    });
    process.once("SIGINT", () => void close());
    process.once("SIGTERM", () => void close());
    await renderer.closed;
    await close();
  } catch (cause) {
    if (controller) await controller.stop();
    process.stderr.write(`Graft could not start Codex: ${String(cause)}\n`);
    process.exitCode = 1;
  }
}
