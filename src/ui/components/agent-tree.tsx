import type { GraphTreeRow } from "../../session/graph-layout.js";
import { palette, statusAppearance } from "../tokens.js";

export interface AgentTreeProps {
  rows: readonly GraphTreeRow[];
  selectedId: string | null;
  compact?: boolean;
  maxRows?: number;
  onSelect?: (agentId: string) => void;
}

/** A bounded graph viewport; selection follows stable agent IDs across updates. */
export function AgentTree({
  rows,
  selectedId,
  compact = false,
  maxRows = 10,
  onSelect,
}: AgentTreeProps) {
  if (rows.length === 0) return <text fg={palette.muted}>No agents yet</text>;
  const selectedIndex = Math.max(
    0,
    rows.findIndex((row) => row.agent.id === selectedId),
  );
  const visibleCount = Math.max(1, Math.floor(maxRows));
  const start = Math.max(
    0,
    Math.min(
      selectedIndex - Math.floor(visibleCount / 2),
      rows.length - visibleCount,
    ),
  );
  return (
    <>
      {start > 0 && <text fg={palette.muted}>↑ {start} earlier agents</text>}
      {rows.slice(start, start + visibleCount).map((row) => {
        const { agent, prefix } = row;
        const relation =
          row.parentEdge?.kind === "fork"
            ? " ↗"
            : row.parentEdge?.kind === "native"
              ? " ◇"
              : "";
        const collapsed = row.collapsed ? ` [${row.childCount}]` : "";
        const alternate = row.alternateParents.length
          ? ` +${row.alternateParents.length} links`
          : "";
        const selected = agent.id === selectedId;
        const line = `${selected ? "›" : " "} ${prefix} ${statusAppearance[agent.status].marker} ${agent.id} ${agent.name}${relation}${collapsed}${alternate}${compact ? "" : `  ${agent.status}`}`;
        return (
          <text
            key={agent.id}
            fg={selected ? palette.accent : palette.text}
            onMouseDown={() => onSelect?.(agent.id)}
          >
            {line}
          </text>
        );
      })}
      {start + visibleCount < rows.length && (
        <text fg={palette.muted}>
          ↓ {rows.length - start - visibleCount} later agents
        </text>
      )}
    </>
  );
}
