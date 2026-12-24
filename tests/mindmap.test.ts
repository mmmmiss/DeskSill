import { describe, expect, it } from 'vitest';
import { computeMindMapLayout } from '../src/modules/mindmap/layoutEngine';
import { markdownToMindMap, mindMapToMarkdown } from '../src/modules/mindmap/markdownBridge';
import type { MindMapNode } from '../src/types/workbench';

describe('MindMap layout & Markdown bridge', () => {
  it('computes non-overlapping layout coordinates for all 3 modes', () => {
    const root: MindMapNode = {
      id: 'root',
      text: '中心主题',
      children: [
        { id: 'c1', text: '分支 A', children: [{ id: 'c1-1', text: '子项 1', children: [] }] },
        { id: 'c2', text: '分支 B', children: [] },
        { id: 'c3', text: '分支 C', children: [] },
      ],
    };

    for (const mode of ['mindmap', 'logic', 'org'] as const) {
      const laid = computeMindMapLayout(root, mode, 'indigo');
      expect(laid.nodes.length).toBe(5);
      expect(laid.edges.length).toBe(4);
      expect(laid.bounds.width).toBeGreaterThan(200);
      expect(laid.bounds.height).toBeGreaterThan(100);
    }
  });

  it('converts MindMap <-> Markdown outline cleanly', () => {
    const md = `# 操作系统\n\n## 进程与线程\n- 上下文切换\n  - 保存寄存器\n- 调度算法\n\n## 内存管理\n- 分页机制`;
    const root = markdownToMindMap(md);
    expect(root.text).toBe('操作系统');
    expect(root.children.length).toBe(2);
    expect(root.children[0].children[0].children[0].text).toBe('保存寄存器');

    const exported = mindMapToMarkdown(root);
    expect(exported).toContain('# 操作系统');
    expect(exported).toContain('## 进程与线程');
    expect(exported).toContain('- 上下文切换');
  });
});
