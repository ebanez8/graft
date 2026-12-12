import type { ScrollBoxRenderable } from "@opentui/core";
import type { Ref } from "react";
import type { SessionState } from "../../session/model.js";
import { palette } from "../tokens.js";

export interface ConversationViewProps {
  session: SessionState;
  focused: boolean;
  scrollRef?: Ref<ScrollBoxRenderable>;
  maxMessages?: number;
}

export function ConversationView({
  session,
  focused,
  scrollRef,
  maxMessages,
}: ConversationViewProps) {
  const allMessages = Object.entries(session.messages);
  const messages =
    maxMessages === undefined
      ? allMessages
      : allMessages.slice(-Math.max(1, Math.floor(maxMessages)));
  return (
    <scrollbox
      ref={scrollRef ?? null}
      focused={focused}
      scrollY
      style={{ width: "100%", height: "100%", flexDirection: "column" }}
    >
      {messages.length === 0 && (
        <text fg={palette.muted}>No messages yet. Start with a prompt.</text>
      )}
      {messages.map(([key, message]) => {
        const agent = session.agents[message.agentId];
        const label =
          message.role === "user"
            ? "YOU"
            : `${agent?.id ?? message.agentId} · ${agent?.name ?? "Agent"}`;
        return (
          <box key={key} style={{ flexDirection: "column", marginBottom: 1 }}>
            <text fg={message.role === "user" ? palette.muted : palette.accent}>
              {label}
            </text>
            <text fg={palette.text}>
              {message.text}
              {message.completed ? "" : "▍"}
            </text>
          </box>
        );
      })}
    </scrollbox>
  );
}
