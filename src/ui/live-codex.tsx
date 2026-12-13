import { useCallback, useSyncExternalStore } from "react";
import type { CodexSession } from "../backend/codex/session.js";
import { Workspace } from "./workspace.js";

/** The only UI boundary that knows which backend owns this session. */
export function LiveCodex({
  controller,
  projectName,
}: {
  controller: CodexSession;
  projectName: string;
}) {
  const subscribe = useCallback(
    (listener: () => void) => controller.subscribe(listener),
    [controller],
  );
  const snapshot = useCallback(() => controller.snapshot, [controller]);
  const session = useSyncExternalStore(subscribe, snapshot);
  return (
    <Workspace
      session={session}
      projectName={projectName}
      backendName="Codex"
      onPrompt={(text) => controller.submit(text)}
      onApproval={(id, action) => controller.respondToApproval(id, action)}
    />
  );
}
