import { describe, expect, it } from 'vitest';
import type { Edge, Node } from '@xyflow/react';
import { sanitizeFileName } from '../electron/workspace';
import { escapeLikePattern } from '../electron/ipc/search.ipc';
import { autoLayoutFlow, inlineCssVarsTemporarily } from '../src/modules/flowchart/flowLayout';

describe('filename sanitization hardening (Windows safety)', () => {
  it('prefixes Windows reserved device names', () => {
    expect(sanitizeFileName('CON')).toBe('_CON');
    expect(sanitizeFileName('nul')).toBe('_nul');
    expect(sanitizeFileName('COM1')).toBe('_COM1');
    expect(sanitizeFileName('lpt9')).toBe('_lpt9');
  });

  it('strips illegal characters, leading/trailing dots, and handles empty input', () => {
    expect(sanitizeFileName('a/b:c*d?e<f>g|h')).toBe('a-b-c-d-e-f-g-h');
    expect(sanitizeFileName('...notes...   ')).toBe('notes');
    expect(sanitizeFileName('   ...   ')).toBe('未命名');
    expect(sanitizeFileName('')).toBe('未命名');
  });
});

describe('SQL LIKE wildcard escaping', () => {
  it('escapes %, _, and backslash', () => {
    expect(escapeLikePattern('100%_test\\path')).toBe('100\\%\\_test\\\\path');
    expect(escapeLikePattern('normal query')).toBe('normal query');
  });
});

describe('flowchart autoLayoutFlow edge cases', () => {
  it('handles empty canvas and group-only canvas without crashing', () => {
    const emptyRes = autoLayoutFlow([], [], 'TB');
    expect(emptyRes.nodes).toEqual([]);
    expect(emptyRes.edges).toEqual([]);

    const groupOnly: Node[] = [
      { id: 'g1', type: 'group', position: { x: 10, y: 20 }, data: { label: '分组' } },
    ];
    const groupRes = autoLayoutFlow(groupOnly, [], 'LR');
    expect(groupRes.nodes).toHaveLength(1);
    expect(groupRes.nodes[0].position).toEqual({ x: 10, y: 20 });
  });

  it('ignores edges attached to group or missing nodes during dagre layout', () => {
    const nodes: Node[] = [
      { id: 'g1', type: 'group', position: { x: 0, y: 0 }, data: { label: '分组' } },
      { id: 'n1', type: 'process', position: { x: 0, y: 0 }, data: { label: 'A' } },
      { id: 'n2', type: 'decision', position: { x: 0, y: 0 }, data: { label: 'B' } },
    ];
    const edges: Edge[] = [
      { id: 'e1', source: 'n1', target: 'n2' },
      { id: 'e2', source: 'n1', target: 'g1' },
      { id: 'e3', source: 'n2', target: 'missing-node' },
    ];
    const res = autoLayoutFlow(nodes, edges, 'TB');
    expect(res.nodes).toHaveLength(3);
    for (const n of res.nodes) {
      expect(Number.isFinite(n.position.x)).toBe(true);
      expect(Number.isFinite(n.position.y)).toBe(true);
    }
  });

  it('temporarily inlines SVG CSS variables and restores originals without mutating permanently', () => {
    const attrs = new Map<string, string>([
      ['fill', 'var(--bg-card)'],
      ['stroke', 'var(--border-strong, #cbd5e1)'],
    ]);
    const fakeEl = {
      getAttribute: (k: string) => attrs.get(k) ?? null,
      setAttribute: (k: string, v: string) => {
        attrs.set(k, v);
      },
    };
    const fakeRoot = {
      querySelectorAll: () => [fakeEl],
    } as unknown as ParentNode;

    const vars: Record<string, string> = { '--bg-card': '#1e293b' };
    const restore = inlineCssVarsTemporarily(fakeRoot, (name) => vars[name] || '');
    expect(attrs.get('fill')).toBe('#1e293b');
    expect(attrs.get('stroke')).toBe('#cbd5e1');

    restore();
    expect(attrs.get('fill')).toBe('var(--bg-card)');
    expect(attrs.get('stroke')).toBe('var(--border-strong, #cbd5e1)');

    // Idempotent second restore
    restore();
    expect(attrs.get('fill')).toBe('var(--bg-card)');
  });
});
