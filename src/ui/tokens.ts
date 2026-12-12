import type { AgentStatus } from "../session/events.js";

export const palette = {
  background: "#101319",
  panel: "#171c25",
  border: "#38414d",
  accent: "#83d4bd",
  text: "#dce3e8",
  muted: "#86939f",
  warning: "#e0ba78",
  danger: "#e99595",
} as const;

export const spacing = {
  panelInset: 1,
  panelGap: 1,
} as const;

/** Every status has a text marker so meaning does not depend on color. */
export const statusAppearance: Record<
  AgentStatus,
  { marker: string; label: string; color: string }
> = {
  idle: { marker: "○", label: "Idle", color: palette.muted },
  thinking: { marker: "◌", label: "Thinking", color: palette.accent },
  running: { marker: "●", label: "Running", color: palette.accent },
  tool: { marker: "●", label: "Tool", color: palette.accent },
  approval: { marker: "!", label: "Approval", color: palette.warning },
  waiting: { marker: "◇", label: "Waiting", color: palette.muted },
  completed: { marker: "✓", label: "Completed", color: palette.muted },
  interrupted: { marker: "■", label: "Interrupted", color: palette.warning },
  failed: { marker: "×", label: "Failed", color: palette.danger },
  unknown: { marker: "?", label: "Unknown", color: palette.muted },
};
