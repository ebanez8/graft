/** @jsxImportSource @opentui/react */
import { act } from "react";
import { testRender } from "@opentui/react/test-utils";
import { PromptEditor } from "../src/ui/components/prompt-editor.tsx";
import { Panel } from "../src/ui/components/panel.tsx";

const submitted: string[] = [];
const errors: string[] = [];
const setup = await testRender(
  <Panel title="PROMPT" focused width="100%" height="100%">
    <PromptEditor
      focused
      onSubmit={(text) => {
        submitted.push(text);
      }}
    />
  </Panel>,
  { width: 52, height: 8, kittyKeyboard: true },
);
try {
  await setup.renderOnce();
  await act(async () => setup.mockInput.pressEnter({ ctrl: true }));
  await setup.flush();
  if (submitted.length !== 0) throw new Error("An empty prompt was submitted");
  await act(async () => {
    await setup.mockInput.typeText("Hello 界");
    setup.mockInput.pressEnter();
    await setup.mockInput.typeText("Second line");
    await setup.mockInput.pasteBracketedText(" 🌱");
  });
  await setup.flush();
  const draft = setup.captureCharFrame();
  if (!draft.includes("Hello 界") || !draft.includes("Second line"))
    throw new Error("Multiline Unicode draft did not render");
  await act(async () => setup.mockInput.pressEnter({ ctrl: true }));
  await setup.flush();
  if (submitted[0] !== "Hello 界\nSecond line 🌱")
    throw new Error(`Prompt submission lost content: ${submitted[0]}`);
  if (!setup.captureCharFrame().includes("Write a message"))
    throw new Error("Accepted prompt did not clear the editor");
} finally {
  await act(async () => setup.dispose());
}

const failed = await testRender(
  <Panel title="PROMPT" focused width="100%" height="100%">
    <PromptEditor
      focused
      onSubmit={async () => {
        throw new Error("runtime unavailable");
      }}
      onError={(error) => errors.push(error.message)}
    />
  </Panel>,
  { width: 40, height: 8, kittyKeyboard: true },
);
try {
  await failed.renderOnce();
  await act(async () => {
    await failed.mockInput.typeText("Keep this draft");
    failed.mockInput.pressEnter({ ctrl: true });
  });
  await failed.flush();
  if (!failed.captureCharFrame().includes("Keep this draft"))
    throw new Error("Rejected prompt did not restore the draft");
  if (errors[0] !== "runtime unavailable")
    throw new Error("Prompt dispatch error was not reported");
} finally {
  await act(async () => failed.dispose());
}

console.log(
  "Prompt editor: multiline, Unicode, submission, and draft recovery passed",
);
