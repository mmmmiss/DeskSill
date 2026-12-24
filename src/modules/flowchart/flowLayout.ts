import dagre from '@dagrejs/dagre';
import { toPng, toSvg } from 'html-to-image';
import type { Edge, Node } from '@xyflow/react';

export function autoLayoutFlow(
  nodes: Node[],
  edges: Edge[],
  direction: 'TB' | 'LR' = 'TB'
): { nodes: Node[]; edges: Edge[] } {
  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({
    rankdir: direction,
    nodesep: 60,
    ranksep: 72,
    marginx: 40,
    marginy: 40,
  });

  for (const node of nodes) {
    if (node.type === 'group') continue;
    const width = node.type === 'decision' ? 166 : node.type === 'io' ? 176 : 164;
    const height = node.type === 'decision' ? 94 : node.type === 'database' ? 72 : 56;
    g.setNode(node.id, { width, height });
  }

  if (g.nodeCount() === 0) {
    return { nodes, edges };
  }

  for (const edge of edges) {
    if (g.hasNode(edge.source) && g.hasNode(edge.target)) {
      g.setEdge(edge.source, edge.target);
    }
  }

  dagre.layout(g);

  const nextNodes = nodes.map((node) => {
    if (node.type === 'group') return node;
    const pos = g.node(node.id);
    if (!pos) return node;
    const width = node.type === 'decision' ? 166 : node.type === 'io' ? 176 : 164;
    const height = node.type === 'decision' ? 94 : node.type === 'database' ? 72 : 56;
    return {
      ...node,
      position: {
        x: pos.x - width / 2,
        y: pos.y - height / 2,
      },
    };
  });

  return { nodes: nextNodes, edges };
}

export async function exportFlowElementPng(el: HTMLElement, filename: string, bgColor: string): Promise<void> {
  const dataUrl = await toPng(el, {
    backgroundColor: bgColor,
    pixelRatio: 2,
    filter: (node) => {
      if (!(node instanceof HTMLElement)) return true;
      return !node.classList.contains('react-flow__controls') && !node.classList.contains('react-flow__minimap');
    },
  });
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename.endsWith('.png') ? filename : `${filename}.png`;
  a.click();
}

export async function exportFlowElementSvg(el: HTMLElement, filename: string, bgColor: string): Promise<void> {
  const dataUrl = await toSvg(el, {
    backgroundColor: bgColor,
    filter: (node) => {
      if (!(node instanceof HTMLElement)) return true;
      return !node.classList.contains('react-flow__controls') && !node.classList.contains('react-flow__minimap');
    },
  });
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename.endsWith('.svg') ? filename : `${filename}.svg`;
  a.click();
}
