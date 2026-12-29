import type { MindMapNode } from '../../types/workbench';
import type { ComputedMindMapLayout } from './layoutEngine';

export function mindMapToMarkdown(root: MindMapNode, depth = 0): string {
  const lines: string[] = [];
  if (depth === 0) {
    lines.push(`# ${root.text}`);
  } else if (depth === 1) {
    lines.push(`\n## ${root.text}`);
  } else {
    const indent = '  '.repeat(depth - 2);
    lines.push(`${indent}- ${root.text}`);
  }
  for (const ch of root.children || []) {
    lines.push(mindMapToMarkdown(ch, depth + 1));
  }
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() + (depth === 0 ? '\n' : '');
}

let seq = 1;
function uid(): string {
  return `n-${Date.now().toString(36)}-${seq++}`;
}

export function markdownToMindMap(md: string, fallbackTitle = '导入的思维导图'): MindMapNode {
  const lines = md
    .split(/\r?\n/)
    .map((l) => l.replace(/\t/g, '  '))
    .filter((l) => l.trim().length > 0);

  const root: MindMapNode = { id: 'root', text: fallbackTitle, children: [] };
  const stack: Array<{ level: number; node: MindMapNode }> = [{ level: 0, node: root }];
  let currentHeadingLevel = 0;

  for (const rawLine of lines) {
    const headingMatch = rawLine.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2].trim();
      if (level === 1 && stack.length === 1 && root.children.length === 0) {
        root.text = text;
        currentHeadingLevel = 1;
        continue;
      }
      currentHeadingLevel = level;
      const node: MindMapNode = { id: uid(), text, children: [] };
      while (stack.length > 1 && stack[stack.length - 1].level >= level) {
        stack.pop();
      }
      stack[stack.length - 1].node.children.push(node);
      stack.push({ level, node });
      continue;
    }

    const listMatch = rawLine.match(/^(\s*)(?:[-*+]|\d+\.)\s+(.+)$/);
    if (listMatch) {
      const indentLevel = Math.floor(listMatch[1].length / 2);
      const level = Math.max(1, currentHeadingLevel + 1 + indentLevel);
      const text = listMatch[2].replace(/^\[[ xX]\]\s*/, '').trim();
      const node: MindMapNode = { id: uid(), text, children: [] };
      while (stack.length > 1 && stack[stack.length - 1].level >= level) {
        stack.pop();
      }
      stack[stack.length - 1].node.children.push(node);
      stack.push({ level, node });
      continue;
    }

    // Plain line attaches as level 1 child
    const node: MindMapNode = { id: uid(), text: rawLine.trim(), children: [] };
    root.children.push(node);
  }

  return root;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function exportMindMapToSvgString(layout: ComputedMindMapLayout, dark = false): string {
  const { bounds, edges, nodes } = layout;
  const bg = dark ? '#0f1117' : '#ffffff';
  const nodeBg = dark ? '#1e2230' : '#ffffff';
  const textColor = dark ? '#eef0f6' : '#171a23';

  const edgeSvg = edges
    .map((e) => `<path d="${e.path}" fill="none" stroke="${e.color}" stroke-width="2.2" stroke-linecap="round" />`)
    .join('\n');

  const nodeSvg = nodes
    .map((b, idx) => {
      const isRoot = b.depth === 0;
      const fill = isRoot ? b.branchColor : nodeBg;
      const stroke = b.branchColor;
      const txtFill = isRoot ? '#ffffff' : textColor;
      const fontSize = isRoot ? 15 : b.depth === 1 ? 13 : 12;
      const fontWeight = isRoot ? 700 : b.depth === 1 ? 600 : 400;
      const clipId = `mm-clip-${idx}`;
      return `
        <g transform="translate(${b.x}, ${b.y})">
          <defs><clipPath id="${clipId}"><rect x="6" y="0" width="${Math.max(10, b.width - 12)}" height="${b.height}" /></clipPath></defs>
          <rect width="${b.width}" height="${b.height}" rx="${isRoot ? 12 : 9}" fill="${fill}" stroke="${stroke}" stroke-width="${isRoot ? 0 : 1.5}" />
          <text clip-path="url(#${clipId})" x="${b.width / 2}" y="${b.height / 2 + fontSize * 0.35}" text-anchor="middle" fill="${txtFill}" font-family="Microsoft YaHei, PingFang SC, sans-serif" font-size="${fontSize}" font-weight="${fontWeight}">${escapeXml(b.node.text)}</text>
        </g>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${bounds.width}" height="${bounds.height}" viewBox="${bounds.minX} ${bounds.minY} ${bounds.width} ${bounds.height}">
  <rect x="${bounds.minX}" y="${bounds.minY}" width="${bounds.width}" height="${bounds.height}" fill="${bg}" />
  ${edgeSvg}
  ${nodeSvg}
</svg>`;
}

export async function downloadMindMapPng(layout: ComputedMindMapLayout, filename: string, dark = false): Promise<void> {
  const svgStr = exportMindMapToSvgString(layout, dark);
  const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = (e) => reject(e);
      img.src = url;
    });
    const maxDim = Math.max(1, layout.bounds.width, layout.bounds.height);
    const scale = Math.min(2, 12000 / maxDim);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(layout.bounds.width * scale));
    canvas.height = Math.max(1, Math.round(layout.bounds.height * scale));
    const ctx = canvas.getContext('2d')!;
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0);

    const pngUrl = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = pngUrl;
    a.download = filename.endsWith('.png') ? filename : `${filename}.png`;
    a.click();
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function downloadTextFile(content: string, filename: string, mime = 'image/svg+xml'): void {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
