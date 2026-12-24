import { describe, expect, it } from 'vitest';
import { extractWikiLinks, parseMarkdownFile, serializeFrontmatter } from '../electron/utils/markdownMeta';
import { extractHeadings, extractOutgoingLinks, parseWikiLinkTarget } from '../src/modules/notes/markdownCodec';

describe('Markdown metadata & wikilink parsing', () => {
  it('round-trips frontmatter and extracts tags, title, links', () => {
    const raw =
      serializeFrontmatter({
        title: '数据结构总结',
        tags: ['算法', '复盘'],
        pinned: true,
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-24T00:00:00.000Z',
      }) + '# 数据结构总结\n\n参考 [[康奈尔笔记法实践]] 和 [[mindmap:demo-1|导图一]]。';

    const parsed = parseMarkdownFile(raw, 'fallback');
    expect(parsed.title).toBe('数据结构总结');
    expect(parsed.tags).toEqual(['算法', '复盘']);
    expect(parsed.pinned).toBe(true);
    expect(parsed.links).toEqual(['康奈尔笔记法实践', 'mindmap:demo-1']);
  });

  it('extracts headings and distinguishes note / mindmap / flowchart links', () => {
    const md = '# 一级\n\n## 二级\n\n```md\n# 代码里不算标题\n```\n\n[[A笔记]] [[mindmap:m1|我的导图]] [[flowchart:f1|流程图]]';
    const headings = extractHeadings(md);
    expect(headings.map((h) => h.text)).toEqual(['一级', '二级']);

    const out = extractOutgoingLinks(md);
    expect(out.map((l) => l.kind)).toEqual(['note', 'mindmap', 'flowchart']);
    expect(parseWikiLinkTarget('flowchart:abc|登录流程').id).toBe('abc');
    expect(extractWikiLinks(md).length).toBe(3);
  });
});
