import type { ReactNode } from "react";
import { palette, spacing } from "../tokens.js";

export interface PanelProps {
  title: string;
  focused?: boolean;
  children: ReactNode;
  width?: number | "auto" | `${number}%`;
  height?: number | "auto" | `${number}%`;
}

export function Panel({
  title,
  focused = false,
  children,
  width,
  height,
}: PanelProps) {
  return (
    <box
      title={title}
      style={{
        border: true,
        borderColor: focused ? palette.accent : palette.border,
        backgroundColor: palette.panel,
        flexDirection: "column",
        ...(width === undefined ? {} : { width }),
        ...(height === undefined ? {} : { height }),
        paddingLeft: spacing.panelInset,
        paddingRight: spacing.panelInset,
      }}
    >
      {children}
    </box>
  );
}
