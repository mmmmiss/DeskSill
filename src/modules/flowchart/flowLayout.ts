import dagre from '@dagrejs/dagre';
import { toPng, toSvg } from 'html-to-image';
import { getNodesBounds, getViewportForBounds, type Edge, type Node } from '@xyflow/react';

export function inlineCssVarsTemporarily(
  root: ParentNode,
  getVarValue: (name: string) => string = (name) =>
    getComputedStyle(document.documentElement).getPropertyValue(name).trim()
): () => void {
  const resolveVar = (val: string | null): string | null => {
    if (!val || !val.includes('var(')) return val;
    return val.replace(/var\((--[^,)]+)(?:,\s*([^)]+))?\)/g, (_m, name, fallback) => {
      const resolved = getVarValue(String(name).trim());
      return resolved || (fallback ? String(fallback).trim() : '#64748b');
    });
  };
  const saved: Array<{ el: Element; attr: string; prev: string }> = [];
  root.querySelectorAll('svg *').forEach((el) => {
    for (const attr of ['fill', 'stroke', 'color']) {
      const v = el.getAttribute(attr);
      if (v && v.includes('var(')) {
        const next = resolveVar(v);
        if (next && next !== v) {
          saved.push({ el, attr, prev: v });
          el.setAttribute(attr, next);
        }
      }
    }
  });
  let restored = false;
  return () => {
    if (restored) return;
    restored = true;
    for (let i = saved.length - 1; i >= 0; i--) {
      const item = saved[i];
      item.el.setAttribute(item.attr, item.prev);
    }
  };
}

function getExportTarget(el: HTMLElement, nodes: Node[]): {
  target: HTMLElement;
  width: number;
  height: number;
  style?: Record<string, string>;
} {
  const viewportEl = el.querySelector('.react-flow__viewport') as HTMLElement | null;
  if (!viewportEl || nodes.length === 0) {
    return { target: el, width: Math.max(300, el.clientWidth), height: Math.max(200, el.clientHeight) };
  }
  const bounds = getNodesBounds(nodes);
  const pad = 48;
  const width = Math.max(400, Math.ceil(bounds.width + pad * 2));
  const height = Math.max(300, Math.ceil(bounds.height + pad * 2));
  const vp = getViewportForBounds(bounds, width, height, 0.2, 2, pad / Math.max(width, height));
  return {
    target: viewportEl,
    width,
    height,
    style: {
      width: `${width}px`,
      height: `${height}px`,
      transform: `translate(${vp.x}px, ${vp.y}px) scale(${vp.zoom})`,
      transformOrigin: '0 0',
    },
  };
}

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

export async function exportFlowElementPng(
  el: HTMLElement,
  filename: string,
  bgColor: string,
  nodes: Node[] = []
): Promise<void> {
  const { target, width, height, style } = getExportTarget(el, nodes);
  const restore = inlineCssVarsTemporarily(el);
  let dataUrl: string;
  try {
    dataUrl = await toPng(target, {
      backgroundColor: bgColor,
      width,
      height,
      style,
      pixelRatio: Math.min(2, 12000 / Math.max(1, width, height)),
      filter: (node) => {
        if (!(node instanceof HTMLElement)) return true;
        return !node.classList.contains('react-flow__controls') && !node.classList.contains('react-flow__minimap');
      },
    });
  } finally {
    restore();
  }
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename.endsWith('.png') ? filename : `${filename}.png`;
  a.click();
}

export async function exportFlowElementSvg(
  el: HTMLElement,
  filename: string,
  bgColor: string,
  nodes: Node[] = []
): Promise<void> {
  const { target, width, height, style } = getExportTarget(el, nodes);
  const restore = inlineCssVarsTemporarily(el);
  let dataUrl: string;
  try {
    dataUrl = await toSvg(target, {
      backgroundColor: bgColor,
      width,
      height,
      style,
      filter: (node) => {
        if (!(node instanceof HTMLElement)) return true;
        return !node.classList.contains('react-flow__controls') && !node.classList.contains('react-flow__minimap');
      },
    });
  } finally {
    restore();
  }
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename.endsWith('.svg') ? filename : `${filename}.svg`;
  a.click();
}
