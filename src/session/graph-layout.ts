import type { Agent } from "./model.js";
import type { AgentGraph, GraphEdge } from "./graph.js";

export interface GraphTreeRow {
  agent: Agent;
  prefix: string;
  depth: number;
  parentEdge: GraphEdge | null;
  alternateParents: GraphEdge[];
  childCount: number;
  collapsed: boolean;
}

/** Projects a relationship graph into stable rows for a navigable tree. */
export function graphTreeRows(
  graph: AgentGraph,
  collapsedIds: ReadonlySet<string> = new Set(),
): GraphTreeRow[] {
  const byId = new Map(graph.nodes.map((agent) => [agent.id, agent]));
  const parent = new Map<string, GraphEdge>();
  const alternate = new Map<string, GraphEdge[]>();
  const children = new Map<string, GraphEdge[]>();
  for (const edge of graph.edges) {
    if (!byId.has(edge.from) || !byId.has(edge.to)) continue;
    if (parent.has(edge.to)) {
      alternate.set(edge.to, [...(alternate.get(edge.to) ?? []), edge]);
      continue;
    }
    parent.set(edge.to, edge);
    children.set(edge.from, [...(children.get(edge.from) ?? []), edge]);
  }

  const rows: GraphTreeRow[] = [];
  const visited = new Set<string>();
  function visit(id: string, indent: string, last: boolean, depth: number) {
    const agent = byId.get(id);
    if (!agent || visited.has(id)) return;
    visited.add(id);
    const parentEdge = parent.get(id) ?? null;
    const outgoing = children.get(id) ?? [];
    const collapsed = collapsedIds.has(id) && outgoing.length > 0;
    rows.push({
      agent,
      prefix: depth === 0 ? "◆" : `${indent}${last ? "└" : "├"}─`,
      depth,
      parentEdge,
      alternateParents: alternate.get(id) ?? [],
      childCount: outgoing.length,
      collapsed,
    });
    if (collapsed) return;
    const nextIndent = depth === 0 ? "" : indent + (last ? "  " : "│ ");
    outgoing.forEach((edge, index) =>
      visit(edge.to, nextIndent, index === outgoing.length - 1, depth + 1),
    );
  }

  for (const root of graph.roots) visit(root, "", true, 0);
  return rows;
}
