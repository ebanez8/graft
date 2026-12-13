import type { ScrollBoxRenderable } from "@opentui/core";
import { useKeyboard, useTerminalDimensions } from "@opentui/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { buildAgentGraph } from "../session/graph.js";
import { graphTreeRows } from "../session/graph-layout.js";
import type { ApprovalAction } from "../session/events.js";
import type { SessionState } from "../session/model.js";
import { ActivityView } from "./components/activity-view.js";
import { ApprovalQueue } from "./components/approval-queue.js";
import { AgentInspector } from "./components/agent-inspector.js";
import { AgentTree } from "./components/agent-tree.js";
import { ConversationView } from "./components/conversation-view.js";
import { Panel } from "./components/panel.js";
import { PromptEditor } from "./components/prompt-editor.js";
import { palette, spacing } from "./tokens.js";

type Focus = "conversation" | "graph" | "inspector" | "prompt" | "approval";
type Mode = "workspace" | "operations";

export interface WorkspaceProps {
  session: SessionState;
  projectName: string;
  backendName: string;
  onPrompt?: (text: string) => Promise<void> | void;
  onPromptError?: (error: Error) => void;
  onApproval?: (
    requestId: number | string,
    action: ApprovalAction,
  ) => Promise<void> | void;
}

/** A session-driven workspace with capability-aware prompt input. */
export function Workspace({
  session,
  projectName,
  backendName,
  onPrompt,
  onPromptError,
  onApproval,
}: WorkspaceProps) {
  const { width, height } = useTerminalDimensions();
  const narrow = width < 96;
  const ultrawide = width >= 140;
  const [focus, setFocus] = useState<Focus>("conversation");
  const [mode, setMode] = useState<Mode>("workspace");
  const [fullscreen, setFullscreen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [promptError, setPromptError] = useState<string | null>(null);
  const [approvalError, setApprovalError] = useState<string | null>(null);
  const [approvalIndex, setApprovalIndex] = useState(0);
  const [respondingIds, setRespondingIds] = useState<
    ReadonlySet<number | string>
  >(new Set());
  const respondingRef = useRef(new Set<number | string>());
  const previousFocus = useRef<Focus>("conversation");
  const conversation = useRef<ScrollBoxRenderable | null>(null);
  const savedConversationScroll = useRef(0);
  const attachConversation = useCallback((node: ScrollBoxRenderable | null) => {
    if (!node && conversation.current)
      savedConversationScroll.current = conversation.current.scrollTop;
    conversation.current = node;
    if (node) {
      node.afterLayout(() => {
        node.scrollTop = savedConversationScroll.current;
      });
    }
  }, []);

  const graph = buildAgentGraph(session);
  const rows = graphTreeRows(graph, collapsed);
  const activeId =
    selectedId && session.agents[selectedId]
      ? selectedId
      : (rows[0]?.agent.id ?? null);
  const pendingApprovals = Object.values(session.approvals).filter(
    (approval) => approval.state === "pending",
  );
  const approvals = pendingApprovals.length;
  const previousApprovalCount = useRef(approvals);
  const selectedApproval =
    pendingApprovals[Math.min(approvalIndex, approvals - 1)];
  useEffect(() => {
    if (approvals > previousApprovalCount.current && focus !== "approval") {
      previousFocus.current = focus;
      setFocus("approval");
      setFullscreen(false);
    }
    if (approvals === 0 && focus === "approval") {
      setFocus(previousFocus.current);
    }
    const pendingIds = new Set(pendingApprovals.map((item) => item.requestId));
    if ([...respondingRef.current].some((id) => !pendingIds.has(id))) {
      respondingRef.current = new Set(
        [...respondingRef.current].filter((id) => pendingIds.has(id)),
      );
      setRespondingIds(new Set(respondingRef.current));
    }
    previousApprovalCount.current = approvals;
  }, [approvals, focus, pendingApprovals]);

  function answerApproval(action: ApprovalAction) {
    if (
      !onApproval ||
      !selectedApproval ||
      !selectedApproval.actions.includes(action) ||
      respondingRef.current.has(selectedApproval.requestId)
    )
      return;
    const requestId = selectedApproval.requestId;
    respondingRef.current.add(requestId);
    setRespondingIds(new Set(respondingRef.current));
    setApprovalError(null);
    void Promise.resolve()
      .then(() => onApproval(requestId, action))
      .catch((cause: unknown) => {
        respondingRef.current.delete(requestId);
        setRespondingIds(new Set(respondingRef.current));
        setApprovalError(
          cause instanceof Error ? cause.message : String(cause),
        );
      });
  }
  const activeAgents = Object.values(session.agents).filter((agent) =>
    ["thinking", "running", "tool", "approval"].includes(agent.status),
  ).length;

  useKeyboard((event) => {
    if (focus === "approval") {
      if (event.name === "up")
        setApprovalIndex((index) => Math.max(0, index - 1));
      else if (event.name === "down")
        setApprovalIndex((index) => Math.min(approvals - 1, index + 1));
      else if (event.name === "p" || event.name === "escape")
        setFocus(previousFocus.current);
      else {
        const action = {
          a: "allow-once",
          s: "allow-session",
          d: "deny",
          x: "cancel",
        }[event.name] as ApprovalAction | undefined;
        if (action) answerApproval(action);
      }
      return;
    }
    if (focus === "prompt") {
      if (event.name === "escape") {
        event.stopPropagation();
        setFocus("conversation");
      }
      return;
    }
    if (event.name === "p" && approvals > 0) {
      previousFocus.current = focus;
      setFocus("approval");
      setFullscreen(false);
      return;
    }
    if (onPrompt && event.name === "return") {
      event.stopPropagation();
      setPromptError(null);
      setFullscreen(false);
      setFocus("prompt");
      return;
    }
    if (event.name === "tab") {
      setFocus((current) => (current === "graph" ? "conversation" : "graph"));
      return;
    }
    if (event.name === "g") {
      if (narrow) {
        setFocus("graph");
        return;
      }
      setMode((current) =>
        current === "operations" ? "workspace" : "operations",
      );
      setFocus("graph");
      setFullscreen(false);
      return;
    }
    if (event.name === "c" || event.name === "escape") {
      setFocus("conversation");
      setMode("workspace");
      setFullscreen(false);
      return;
    }
    if (event.name === "i") {
      setInspectorOpen((current) => !current);
      setFocus((current) => (current === "inspector" ? "graph" : "inspector"));
      return;
    }
    if (event.name === "f") {
      setFullscreen((current) => !current);
      return;
    }
    if (focus === "conversation" && conversation.current) {
      if (event.name === "down") conversation.current.scrollTop += 3;
      if (event.name === "up") conversation.current.scrollTop -= 3;
      return;
    }
    if (focus !== "graph" || rows.length === 0) return;
    const index = rows.findIndex((row) => row.agent.id === activeId);
    if (event.name === "down") {
      setSelectedId(rows[Math.min(index + 1, rows.length - 1)]!.agent.id);
    } else if (event.name === "up") {
      setSelectedId(rows[Math.max(index - 1, 0)]!.agent.id);
    } else if (event.name === "left" || event.name === "right") {
      if (!activeId) return;
      setCollapsed((current) => {
        const next = new Set(current);
        if (event.name === "left") next.add(activeId);
        else next.delete(activeId);
        return next;
      });
    }
  });

  const conversationPanel = (
    <Panel
      title="CONVERSATION"
      focused={focus === "conversation"}
      height="100%"
    >
      <ConversationView
        session={session}
        focused={focus === "conversation"}
        scrollRef={attachConversation}
      />
    </Panel>
  );
  const graphPanel = (
    <Panel title="AGENTS" focused={focus === "graph"} height="100%">
      <AgentTree
        rows={rows}
        selectedId={activeId}
        maxRows={Math.max(3, height - (mode === "operations" ? 14 : 8))}
        compact={mode === "workspace" && !narrow}
        onSelect={(id) => {
          setSelectedId(id);
          setFocus("graph");
        }}
      />
    </Panel>
  );
  const inspectorPanel = (
    <Panel title="INSPECT" focused={focus === "inspector"} height="100%">
      <AgentInspector session={session} graph={graph} agentId={activeId} />
    </Panel>
  );
  const recentConversationPanel = (
    <Panel
      title="RECENT CONVERSATION"
      focused={focus === "conversation"}
      height="100%"
    >
      <ConversationView
        session={session}
        focused={focus === "conversation"}
        maxMessages={1}
      />
    </Panel>
  );
  const detailColumn = (
    <box style={{ width: "100%", height: "100%", flexDirection: "column" }}>
      <box style={{ height: "48%" }}>{inspectorPanel}</box>
      <box style={{ height: "52%" }}>
        <Panel title="ACTIVE NOW" height="100%">
          <ActivityView session={session} />
        </Panel>
      </box>
    </box>
  );
  const focusedPanel =
    focus === "graph"
      ? graphPanel
      : focus === "inspector"
        ? inspectorPanel
        : conversationPanel;

  const approvalPanel = (
    <ApprovalQueue
      session={session}
      approvals={pendingApprovals}
      selected={Math.min(approvalIndex, approvals - 1)}
      narrow={narrow}
      respondingIds={respondingIds}
      visibleCount={
        narrow
          ? Math.max(2, Math.floor(height * 0.35) - 4)
          : Math.max(3, height - 10)
      }
      interactive={onApproval !== undefined}
      onSelect={setApprovalIndex}
      onAction={answerApproval}
    />
  );

  return (
    <box
      style={{
        width: "100%",
        height: "100%",
        flexDirection: "column",
        backgroundColor: palette.background,
      }}
    >
      <box style={{ height: 1, paddingLeft: 1 }}>
        <text fg={palette.accent}>
          {narrow
            ? `GRAFT · ${projectName} · ${Object.keys(session.agents).length} agents · !${approvals}`
            : `GRAFT  /  ${projectName}                       ${backendName.toUpperCase()}    ${Object.keys(session.agents).length} agents · ${activeAgents} active · !${approvals}`}
        </text>
      </box>
      {focus === "approval" ? (
        <box style={{ flexGrow: 1 }}>{approvalPanel}</box>
      ) : fullscreen || narrow ? (
        <box style={{ flexGrow: 1 }}>{focusedPanel}</box>
      ) : mode === "operations" ? (
        <>
          <box
            style={{
              flexGrow: 1,
              flexDirection: "row",
              columnGap: spacing.panelGap,
            }}
          >
            <box style={{ width: "44%" }}>{graphPanel}</box>
            <box style={{ width: "55%" }}>{detailColumn}</box>
          </box>
          <box style={{ height: 6 }}>{recentConversationPanel}</box>
        </>
      ) : (
        <>
          <box
            style={{
              flexGrow: 1,
              flexDirection: "row",
              columnGap: spacing.panelGap,
            }}
          >
            <box style={{ width: ultrawide ? "54%" : "64%" }}>
              {conversationPanel}
            </box>
            <box style={{ width: ultrawide ? "22%" : "35%" }}>{graphPanel}</box>
            {ultrawide && <box style={{ width: "23%" }}>{detailColumn}</box>}
          </box>
          {inspectorOpen && !ultrawide && (
            <box style={{ height: 6 }}>{inspectorPanel}</box>
          )}
        </>
      )}
      {!fullscreen && (
        <box
          style={{ height: onPrompt ? (height < 22 ? 4 : 5) : 3 }}
          onMouseDown={() => {
            if (onPrompt) setFocus("prompt");
          }}
        >
          <Panel
            title={onPrompt ? "PROMPT · Ctrl+D send" : "PROMPT"}
            focused={focus === "prompt"}
            height="100%"
          >
            {onPrompt ? (
              <PromptEditor
                focused={focus === "prompt"}
                onSubmit={async (text) => {
                  setPromptError(null);
                  await onPrompt(text);
                }}
                onError={(error) => {
                  setPromptError(error.message);
                  onPromptError?.(error);
                }}
              />
            ) : (
              <text fg={palette.muted}>❯ Demo session · input unavailable</text>
            )}
          </Panel>
        </box>
      )}
      <box style={{ height: 1, paddingLeft: 1 }}>
        <text
          fg={promptError || approvalError ? palette.danger : palette.muted}
        >
          {approvalError
            ? `Approval failed: ${approvalError}`
            : promptError
              ? `Prompt failed: ${promptError}`
              : focus === "approval"
                ? narrow
                  ? width < 60
                    ? "↑↓ select · A once · S session · D deny · P back"
                    : "↑↓ requests · A once · S session · D deny · X cancel · P back"
                  : "↑↓ requests · A allow once · S allow session · D deny · X cancel · P close"
                : focus === "prompt"
                  ? width < 70
                    ? "Ctrl+D send · Esc panels"
                    : "PROMPT · Enter newline · Ctrl+Enter / Ctrl+D send · Esc panels"
                  : narrow
                    ? width < 48
                      ? "Tab panels · G graph · I detail"
                      : "Tab panels · G graph · I detail · F full"
                    : `FOCUS ${focus.toUpperCase()} · Tab panels · G operations · I detail · F full · ↑↓ ${focus === "graph" ? "select agent" : "scroll"}`}
        </text>
      </box>
    </box>
  );
}
