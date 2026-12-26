import type { CompositionGraph, GraphConnection, GraphNode, SourceNode } from "./types.js";

export interface GraphValidationResult {
  valid: boolean;
  errors: string[];
}

export function validateGraph(graph: CompositionGraph): GraphValidationResult {
  const errors: string[] = [];
  const nodeById = new Map<string, GraphNode>();
  for (const node of graph.nodes) {
    if (nodeById.has(node.id)) errors.push(`Duplicate node id: ${node.id}`);
    nodeById.set(node.id, node);
  }
  const output = nodeById.get(graph.outputNodeId);
  if (!output || output.type !== "output") errors.push("Graph output node is missing or invalid.");

  const seenEdges = new Set<string>();
  const adjacency = new Map<string, string[]>();
  for (const edge of graph.connections) {
    const source = nodeById.get(edge.from.nodeId);
    const target = nodeById.get(edge.to.nodeId);
    const edgeKey = `${edge.from.nodeId}:${edge.from.portId}->${edge.to.nodeId}:${edge.to.portId}`;
    if (seenEdges.has(edgeKey)) errors.push(`Duplicate connection: ${edgeKey}`);
    seenEdges.add(edgeKey);
    if (!source || !target) {
      errors.push(`Connection references a missing node: ${edge.id}`);
      continue;
    }
    if (source.type !== "source" || target.type !== "output") {
      errors.push(`Unsupported connection endpoints: ${edge.id}`);
      continue;
    }
    const expectedPort = source.mediaType === "audio" ? "audio" : "video";
    if (edge.from.portId !== "media" || edge.to.portId !== expectedPort) {
      errors.push(`Connection port type mismatch: ${edge.id}`);
    }
    const outgoing = adjacency.get(source.id) ?? [];
    outgoing.push(target.id);
    adjacency.set(source.id, outgoing);
  }

  const visiting = new Set<string>();
  const visited = new Set<string>();
  const walk = (nodeId: string): void => {
    if (visiting.has(nodeId)) {
      errors.push(`Graph contains a cycle at node: ${nodeId}`);
      return;
    }
    if (visited.has(nodeId)) return;
    visiting.add(nodeId);
    for (const next of adjacency.get(nodeId) ?? []) walk(next);
    visiting.delete(nodeId);
    visited.add(nodeId);
  };
  for (const node of graph.nodes) walk(node.id);
  return { valid: errors.length === 0, errors };
}

export function createSourceConnection(source: SourceNode, outputNodeId: string): GraphConnection {
  return {
    id: `edge_${source.id}`,
    from: { nodeId: source.id, portId: "media" },
    to: { nodeId: outputNodeId, portId: source.mediaType === "audio" ? "audio" : "video" },
  };
}
