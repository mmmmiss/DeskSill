import type { MindMapLayout, MindMapNode, MindMapTheme } from '../../types/workbench';

export interface LayoutNodeBox {
  id: string;
  node: MindMapNode;
  parentId: string | null;
  depth: number;
  side: 'left' | 'right' | 'center';
  x: number; // left
  y: number; // top
  width: number;
  height: number;
  hiddenChildCount: number;
  branchColor: string;
}

export interface LayoutEdge {
  fromId: string;
  toId: string;
  path: string;
  color: string;
}

export interface ComputedMindMapLayout {
  nodes: LayoutNodeBox[];
  edges: LayoutEdge[];
  bounds: { minX: number; minY: number; maxX: number; maxY: number; width: number; height: number };
}

export const MINDMAP_PALETTES: Record<MindMapTheme, string[]> = {
  indigo: ['#4f46e5', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6'],
  emerald: ['#059669', '#0d9488', '#2563eb', '#d97706', '#65a30d', '#7c3aed'],
  amber: ['#d97706', '#ea580c', '#0284c7', '#16a34a', '#e11d48', '#4f46e5'],
  slate: ['#475569', '#3b82f6', '#10b981', '#6366f1', '#f59e0b', '#64748b'],
};

export function countDescendants(node: MindMapNode): number {
  let c = 0;
  for (const ch of node.children || []) {
    c += 1 + countDescendants(ch);
  }
  return c;
}

function estimateNodeSize(text: string, depth: number): { width: number; height: number } {
  const clean = text || ' ';
  let visualUnits = 0;
  for (const ch of clean) {
    visualUnits += /[\u4e00-\u9fff]/.test(ch) ? 1.85 : 1;
  }
  if (depth === 0) {
    return {
      width: Math.max(138, Math.min(320, Math.round(visualUnits * 9.5 + 48))),
      height: 50,
    };
  }
  if (depth === 1) {
    return {
      width: Math.max(106, Math.min(280, Math.round(visualUnits * 8.4 + 34))),
      height: 38,
    };
  }
  return {
    width: Math.max(88, Math.min(260, Math.round(visualUnits * 7.8 + 26))),
    height: 32,
  };
}

const H_GAP = 54;
const V_GAP = 16;
const ORG_H_GAP = 26;
const ORG_V_GAP = 56;

export function computeMindMapLayout(
  root: MindMapNode,
  layout: MindMapLayout,
  theme: MindMapTheme
): ComputedMindMapLayout {
  const palette = MINDMAP_PALETTES[theme] || MINDMAP_PALETTES.indigo;
  const nodes: LayoutNodeBox[] = [];
  const edges: LayoutEdge[] = [];

  if (layout === 'org') {
    const measureSubtreeWidth = (node: MindMapNode, depth: number, visited = new Set<string>()): number => {
      if (visited.has(node.id)) return estimateNodeSize(node.text, depth).width;
      visited.add(node.id);
      const sz = estimateNodeSize(node.text, depth);
      if (node.collapsed || !node.children?.length) return sz.width;
      const childrenW =
        node.children.reduce((acc, ch) => acc + measureSubtreeWidth(ch, depth + 1, visited), 0) +
        ORG_H_GAP * (node.children.length - 1);
      return Math.max(sz.width, childrenW);
    };

    const placeOrg = (
      node: MindMapNode,
      depth: number,
      centerX: number,
      topY: number,
      parentBox: LayoutNodeBox | null,
      branchColor: string,
      visited = new Set<string>()
    ) => {
      if (visited.has(node.id)) return;
      visited.add(node.id);
      const sz = estimateNodeSize(node.text, depth);
      const box: LayoutNodeBox = {
        id: node.id,
        node,
        parentId: parentBox?.id ?? null,
        depth,
        side: 'center',
        x: centerX - sz.width / 2,
        y: topY,
        width: sz.width,
        height: sz.height,
        hiddenChildCount: node.collapsed ? countDescendants(node) : 0,
        branchColor: node.color || branchColor,
      };
      nodes.push(box);

      if (parentBox) {
        const x1 = parentBox.x + parentBox.width / 2;
        const y1 = parentBox.y + parentBox.height;
        const x2 = box.x + box.width / 2;
        const y2 = box.y;
        const midY = (y1 + y2) / 2;
        edges.push({
          fromId: parentBox.id,
          toId: box.id,
          path: `M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`,
          color: box.branchColor,
        });
      }

      if (!node.collapsed && node.children?.length) {
        const widths = node.children.map((ch) => measureSubtreeWidth(ch, depth + 1));
        const totalW = widths.reduce((a, b) => a + b, 0) + ORG_H_GAP * (widths.length - 1);
        let curX = centerX - totalW / 2;
        node.children.forEach((ch, idx) => {
          const w = widths[idx];
          const color = depth === 0 ? palette[idx % palette.length] : box.branchColor;
          placeOrg(ch, depth + 1, curX + w / 2, topY + sz.height + ORG_V_GAP, box, color, visited);
          curX += w + ORG_H_GAP;
        });
      }
    };

    placeOrg(root, 0, 0, 0, null, palette[0]);
  } else {
    // Horizontal logic (all right) or classic mindmap (balanced left + right)
    const measureSubtreeHeight = (node: MindMapNode, depth: number, visited = new Set<string>()): number => {
      if (visited.has(node.id)) return estimateNodeSize(node.text, depth).height;
      visited.add(node.id);
      const sz = estimateNodeSize(node.text, depth);
      if (node.collapsed || !node.children?.length) return sz.height;
      const childrenH =
        node.children.reduce((acc, ch) => acc + measureSubtreeHeight(ch, depth + 1, visited), 0) +
        V_GAP * (node.children.length - 1);
      return Math.max(sz.height, childrenH);
    };

    const placeHorizontal = (
      node: MindMapNode,
      depth: number,
      side: 'left' | 'right',
      anchorX: number,
      centerY: number,
      parentBox: LayoutNodeBox,
      branchColor: string,
      visited = new Set<string>()
    ) => {
      if (visited.has(node.id)) return;
      visited.add(node.id);
      const sz = estimateNodeSize(node.text, depth);
      const x = side === 'right' ? anchorX : anchorX - sz.width;
      const y = centerY - sz.height / 2;
      const box: LayoutNodeBox = {
        id: node.id,
        node,
        parentId: parentBox.id,
        depth,
        side,
        x,
        y,
        width: sz.width,
        height: sz.height,
        hiddenChildCount: node.collapsed ? countDescendants(node) : 0,
        branchColor: node.color || branchColor,
      };
      nodes.push(box);

      const x1 = side === 'right' ? parentBox.x + parentBox.width : parentBox.x;
      const y1 = parentBox.y + parentBox.height / 2;
      const x2 = side === 'right' ? box.x : box.x + box.width;
      const y2 = box.y + box.height / 2;
      const dx = (x2 - x1) * 0.55;
      edges.push({
        fromId: parentBox.id,
        toId: box.id,
        path: `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`,
        color: box.branchColor,
      });

      if (!node.collapsed && node.children?.length) {
        const heights = node.children.map((ch) => measureSubtreeHeight(ch, depth + 1));
        const totalH = heights.reduce((a, b) => a + b, 0) + V_GAP * (heights.length - 1);
        let curY = centerY - totalH / 2;
        node.children.forEach((ch, idx) => {
          const h = heights[idx];
          const nextAnchorX = side === 'right' ? box.x + box.width + H_GAP : box.x - H_GAP;
          placeHorizontal(ch, depth + 1, side, nextAnchorX, curY + h / 2, box, box.branchColor, visited);
          curY += h + V_GAP;
        });
      }
    };

    const rootSz = estimateNodeSize(root.text, 0);
    const rootBox: LayoutNodeBox = {
      id: root.id,
      node: root,
      parentId: null,
      depth: 0,
      side: 'center',
      x: -rootSz.width / 2,
      y: -rootSz.height / 2,
      width: rootSz.width,
      height: rootSz.height,
      hiddenChildCount: root.collapsed ? countDescendants(root) : 0,
      branchColor: palette[0],
    };
    nodes.push(rootBox);

    if (!root.collapsed && root.children?.length) {
      const rightChildren: Array<{ node: MindMapNode; color: string }> = [];
      const leftChildren: Array<{ node: MindMapNode; color: string }> = [];

      root.children.forEach((ch, idx) => {
        const color = ch.color || palette[idx % palette.length];
        if (layout === 'logic' || idx % 2 === 0) {
          rightChildren.push({ node: ch, color });
        } else {
          leftChildren.push({ node: ch, color });
        }
      });

      const placeGroup = (group: Array<{ node: MindMapNode; color: string }>, side: 'left' | 'right') => {
        if (group.length === 0) return;
        const heights = group.map((g) => measureSubtreeHeight(g.node, 1));
        const totalH = heights.reduce((a, b) => a + b, 0) + V_GAP * (heights.length - 1);
        let curY = -totalH / 2;
        group.forEach((g, i) => {
          const h = heights[i];
          const anchorX = side === 'right' ? rootBox.x + rootBox.width + H_GAP : rootBox.x - H_GAP;
          placeHorizontal(g.node, 1, side, anchorX, curY + h / 2, rootBox, g.color);
          curY += h + V_GAP;
        });
      };

      placeGroup(rightChildren, 'right');
      placeGroup(leftChildren, 'left');
    }
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const b of nodes) {
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.width);
    maxY = Math.max(maxY, b.y + b.height);
  }
  const pad = 60;
  return {
    nodes,
    edges,
    bounds: {
      minX: minX - pad,
      minY: minY - pad,
      maxX: maxX + pad,
      maxY: maxY + pad,
      width: maxX - minX + pad * 2,
      height: maxY - minY + pad * 2,
    },
  };
}
