import type { AgentRelationship } from "./events.js";
import { agentEdges, type Agent, type SessionState } from "./model.js";

export interface GraphEdge {
  from: string;
  to: string;
  kind: AgentRelationship["kind"];
}

export interface AgentGraph {
  nodes: Agent[];
  edges: GraphEdge[];
  roots: string[];
  issues: string[];
}

/** Projects recorded relationships; it never guesses a parent from labels. */
export function buildAgentGraph(state: SessionState): AgentGraph {
  const nodes = Object.values(state.agents);
  const candidates = nodes.flatMap((agent) =>
    agentEdges(state, agent).map((edge) => ({
      from: edge.parentId,
      to: agent.id,
      kind: edge.kind,
    })),
  );
  const edges: GraphEdge[] = [];
  const issues: string[] = [];
  for (const candidate of candidates) {
    const visited = new Set<string>();
    const stack = [candidate.to];
    while (stack.length > 0) {
      const current = stack.pop()!;
      if (visited.has(current)) continue;
      visited.add(current);
      for (const edge of edges) {
        if (edge.from === current) stack.push(edge.to);
      }
    }
    if (visited.has(candidate.from)) {
      issues.push(`Cycle excluded: ${candidate.from} -> ${candidate.to}`);
    } else {
      edges.push(candidate);
    }
  }
  const children = new Set(edges.map((edge) => edge.to));
  const roots = nodes
    .filter((agent) => !children.has(agent.id))
    .map((agent) => agent.id);
  return { nodes, edges, roots, issues };
}
