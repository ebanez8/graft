/** @jsxImportSource @opentui/react */
import { testRender } from "@opentui/react/test-utils";

// Copy this file into .local/opentui-probe before running it so it resolves
// the locally installed packages without committing UI dependencies yet.
for (const width of [40, 100]) {
  const setup = await testRender(
    <box style={{ border: true, width: "100%", height: "100%" }}>
      <text>Graft · ◆ A001 Main</text>
    </box>,
    { width, height: 8 },
  );

  try {
    await setup.renderOnce();
    console.log(`${width}x8:\n${setup.captureCharFrame()}`);
  } finally {
    setup.renderer.destroy();
  }
}
