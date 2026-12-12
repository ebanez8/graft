/** @jsxImportSource @opentui/react */
import { act } from "react";
import { testRender } from "@opentui/react/test-utils";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createDemoEvents } from "../src/backend/simulated.ts";
import { createSession, reduceSession } from "../src/session/model.ts";
import { Workspace } from "../src/ui/workspace.tsx";

const outputDir = resolve(".local/interface-renders");
await mkdir(outputDir, { recursive: true });
const session = createDemoEvents("workspace-demo").reduce(
  reduceSession,
  createSession("workspace-demo"),
);

for (const [width, height] of [
  [40, 12],
  [52, 20],
  [96, 25],
  [110, 30],
  [160, 40],
]) {
  const setup = await testRender(
    <Workspace
      session={session}
      projectName="my-project"
      backendName="Codex"
    />,
    { width, height },
  );
  try {
    await setup.renderOnce();
    const initial = setup.captureCharFrame();
    await writeFile(
      resolve(outputDir, `workspace-${width}x${height}.txt`),
      initial,
    );
    if (!initial.includes("CONVERSATION") || !initial.includes("A001 · Main"))
      throw new Error(
        `Workspace lost conversation or agents at ${width} columns`,
      );
    if (width >= 140 && !initial.includes("INSPECT"))
      throw new Error("Ultrawide workspace did not show the inspector");
    if (width < 48 && !initial.includes("Tab panels · G graph · I detail"))
      throw new Error("Small-screen shortcut help was clipped");

    if (width < 96) {
      await act(async () => setup.mockInput.pressKey("g"));
      await setup.flush();
      if (!setup.captureCharFrame().includes("AGENTS"))
        throw new Error("G did not open the narrow graph");
      await act(async () => setup.mockInput.pressKey("c"));
      await setup.flush();
    }

    await act(async () => setup.mockInput.pressTab());
    await setup.flush();
    await act(async () => setup.mockInput.pressArrow("down"));
    await setup.flush();
    const graph = setup.captureCharFrame();
    await writeFile(
      resolve(outputDir, `workspace-graph-${width}x${height}.txt`),
      graph,
    );
    if (!graph.includes("›") || !graph.includes("A002"))
      throw new Error("Tab and ArrowDown did not navigate the graph");

    await act(async () => setup.mockInput.pressKey("i"));
    await setup.flush();
    if (!setup.captureCharFrame().includes("INSPECT"))
      throw new Error("Inspector shortcut did not open");

    await act(async () => setup.mockInput.pressKey("g"));
    await setup.flush();
    const operations = setup.captureCharFrame();
    await writeFile(
      resolve(outputDir, `workspace-operations-${width}x${height}.txt`),
      operations,
    );
    if (width >= 96 && !operations.includes("INSPECT"))
      throw new Error("Operations mode lost the inspector");
    if (
      width >= 96 &&
      (!operations.includes("Run npm test") ||
        !operations.includes("Checking authorization paths"))
    ) {
      throw new Error(
        "Operations mode lost current activity or recent message",
      );
    }

    await act(async () => setup.mockInput.pressKey("f"));
    await setup.flush();
    const fullscreen = setup.captureCharFrame();
    if (fullscreen.includes("PROMPT"))
      throw new Error("Fullscreen mode did not reclaim prompt space");
  } finally {
    await act(async () => setup.dispose());
  }
}

let longSession = session;
for (let index = 0; index < 120; index += 1) {
  longSession = reduceSession(longSession, {
    kind: "message.completed",
    sessionId: session.id,
    backend: "simulated",
    at: new Date(
      Date.parse("2026-01-01T13:00:00Z") + index * 1000,
    ).toISOString(),
    threadId: "main",
    turnId: "long-turn",
    itemId: `long-${index}`,
    text: `Step ${String(index + 1).padStart(3, "0")} · Reviewing service boundaries and authorization paths.`,
  });
}
const long = await testRender(
  <Workspace
    session={longSession}
    projectName="my-project"
    backendName="Codex"
  />,
  { width: 52, height: 20 },
);
try {
  await long.renderOnce();
  const initial = long.captureCharFrame();
  await act(async () => long.mockInput.pressArrow("down"));
  await long.flush();
  const scrolled = long.captureCharFrame();
  await writeFile(resolve(outputDir, "workspace-long-scrolled.txt"), scrolled);
  if (initial === scrolled)
    throw new Error("Long workspace conversation did not scroll");
  await act(async () => long.mockInput.pressTab());
  await long.flush();
  await act(async () => long.mockInput.pressTab());
  await long.flush();
  const returned = long.captureCharFrame();
  await writeFile(resolve(outputDir, "workspace-long-returned.txt"), returned);
  if (scrolled !== returned)
    throw new Error("Narrow panel switch lost transcript scroll position");
} finally {
  await act(async () => long.dispose());
}

const manyId = "workspace-many";
const manySession = createDemoEvents(manyId, 50).reduce(
  reduceSession,
  createSession(manyId),
);
const many = await testRender(
  <Workspace
    session={manySession}
    projectName="my-project"
    backendName="Codex"
  />,
  { width: 160, height: 40 },
);
try {
  await many.renderOnce();
  const initial = many.captureCharFrame();
  await writeFile(resolve(outputDir, "workspace-many-wide.txt"), initial);
  if (!initial.includes("56 agents") || !initial.includes("later agents"))
    throw new Error("Ultrawide workspace did not bound the 56-agent graph");
  await act(async () => many.mockInput.pressTab());
  await many.flush();
  await act(async () => many.mockInput.pressArrow("down"));
  await many.flush();
  await act(async () => many.resize(40, 12));
  await many.flush();
  const narrow = many.captureCharFrame();
  await writeFile(resolve(outputDir, "workspace-many-narrow.txt"), narrow);
  if (!narrow.includes("56 agents") || !narrow.includes("› ├─ ● A002"))
    throw new Error("Selected worker was lost on ultrawide-to-small resize");
} finally {
  await act(async () => many.dispose());
}

const sentPrompts: string[] = [];
const interactive = await testRender(
  <Workspace
    session={session}
    projectName="my-project"
    backendName="Codex"
    onPrompt={(text) => {
      sentPrompts.push(text);
    }}
  />,
  { width: 110, height: 30, kittyKeyboard: true },
);
try {
  await interactive.renderOnce();
  const promptRow = interactive
    .captureCharFrame()
    .split("\n")
    .findIndex((line) => line.includes("PROMPT · Ctrl+Enter send"));
  if (promptRow < 0) throw new Error("Prompt panel is not visible");
  await act(async () => {
    await interactive.mockMouse.click(5, promptRow + 1);
  });
  await interactive.flush();
  if (!interactive.captureCharFrame().includes("PROMPT · Enter newline"))
    throw new Error("Mouse click did not focus the prompt");
  await act(async () => interactive.mockInput.pressEscape());
  await interactive.flush();
  await act(async () => interactive.mockInput.pressEnter());
  await interactive.flush();
  if (!interactive.captureCharFrame().includes("Ctrl+Enter send"))
    throw new Error("Enter did not focus the prompt");
  await act(async () => {
    await interactive.mockInput.typeText("g c i f");
    interactive.mockInput.pressEnter();
    await interactive.mockInput.typeText("Next line");
  });
  await interactive.flush();
  const draft = interactive.captureCharFrame();
  await writeFile(resolve(outputDir, "workspace-prompt-draft.txt"), draft);
  if (!draft.includes("g c i f") || !draft.includes("Next line"))
    throw new Error("Prompt lost text or newline");
  if (draft.includes("ACTIVE NOW"))
    throw new Error("Prompt text triggered an app-wide shortcut");
  await act(async () => interactive.mockInput.pressEnter({ ctrl: true }));
  await interactive.flush();
  if (sentPrompts[0] !== "g c i f\nNext line")
    throw new Error("Workspace did not submit the multiline prompt");
  await act(async () => interactive.mockInput.pressEscape());
  await interactive.flush();
  if (!interactive.captureCharFrame().includes("FOCUS CONVERSATION"))
    throw new Error("Escape did not return from the prompt");
} finally {
  await act(async () => interactive.dispose());
}

console.log(`Workspace frames: ${outputDir}`);
