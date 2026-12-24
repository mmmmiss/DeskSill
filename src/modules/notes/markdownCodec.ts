import { marked } from 'marked';
import TurndownService from 'turndown';
import { gfm } from 'turndown-plugin-gfm';
import katex from 'katex';

export interface HeadingItem {
  level: number;
  text: string;
  index: number;
}

export interface ParsedWikiLink {
  raw: string;
  target: string;
  label: string;
  kind: 'note' | 'mindmap' | 'flowchart';
  id: string;
}

export function parseWikiLinkTarget(rawInside: string): ParsedWikiLink {
  const trimmed = rawInside.trim();
  const [targetPart, labelPart] = trimmed.split('|');
  const target = (targetPart || '').trim();
  const explicitLabel = (labelPart || '').trim();

  if (target.startsWith('mindmap:')) {
    const id = target.slice('mindmap:'.length).trim();
    return {
      raw: trimmed,
      target,
      label: explicitLabel || `导图:${id}`,
      kind: 'mindmap',
      id,
    };
  }
  if (target.startsWith('flowchart:')) {
    const id = target.slice('flowchart:'.length).trim();
    return {
      raw: trimmed,
      target,
      label: explicitLabel || `流程图:${id}`,
      kind: 'flowchart',
      id,
    };
  }
  return {
    raw: trimmed,
    target,
    label: explicitLabel || target,
    kind: 'note',
    id: target,
  };
}

export function extractHeadings(markdown: string): HeadingItem[] {
  const lines = markdown.split(/\r?\n/);
  const headings: HeadingItem[] = [];
  let inCode = false;
  let index = 0;

  for (const line of lines) {
    if (line.trim().startsWith('```')) {
      inCode = !inCode;
      continue;
    }
    if (inCode) continue;
    const m = line.match(/^(#{1,4})\s+(.+)$/);
    if (m) {
      headings.push({
        level: m[1].length,
        text: m[2].replace(/[*_`~]/g, '').trim(),
        index: index++,
      });
    }
  }
  return headings;
}

export function extractOutgoingLinks(markdown: string): ParsedWikiLink[] {
  const out: ParsedWikiLink[] = [];
  const seen = new Set<string>();
  const re = /\[\[([^\[\]]+?)\]\]/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(markdown)) !== null) {
    const parsed = parseWikiLinkTarget(match[1]);
    if (!seen.has(parsed.target)) {
      seen.add(parsed.target);
      out.push(parsed);
    }
  }
  return out;
}

function escapeHtmlAttr(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function renderLatexSafe(tex: string, displayMode: boolean): string {
  try {
    return katex.renderToString(tex.trim(), {
      displayMode,
      throwOnError: false,
      strict: false,
    });
  } catch {
    return escapeHtmlAttr(tex);
  }
}

/**
 * Convert raw Markdown -> TipTap compatible HTML.
 * Uses placeholders so code blocks are never corrupted by wikilink/math passes.
 */
export function markdownToHtml(markdown: string): string {
  if (!markdown || !markdown.trim()) return '';

  const tokens: Array<{ key: string; html: string }> = [];
  const stash = (html: string) => {
    const key = `@@WBTOKEN${tokens.length}@@`;
    tokens.push({ key, html });
    return key;
  };

  let src = markdown;

  // 1) Normalize local relative asset paths ./assets/xxx or assets/xxx -> workbench-asset://assets/xxx
  src = src.replace(/!\[([^\]]*)\]\((?:\.\/)?assets\/([^)]+)\)/g, (_m, alt, file) => {
    return `![${alt}](workbench-asset://assets/${encodeURIComponent(decodeURIComponent(file.trim()))})`;
  });

  // 2) Protect fenced code blocks from math/wikilink replacement
  const codeBlocks: string[] = [];
  src = src.replace(/```[\s\S]*?```/g, (block) => {
    const key = `@@WBCODE${codeBlocks.length}@@`;
    codeBlocks.push(block);
    return key;
  });

  // 3) Protect inline code
  const inlineCodes: string[] = [];
  src = src.replace(/`[^`\n]+`/g, (code) => {
    const key = `@@WBINLINE${inlineCodes.length}@@`;
    inlineCodes.push(code);
    return key;
  });

  // 4) Block math $$...$$
  src = src.replace(/\$\$([\s\S]+?)\$\$/g, (_m, tex: string) => {
    const rendered = renderLatexSafe(tex, true);
    const encoded = escapeHtmlAttr(tex.trim());
    return `\n\n${stash(`<div class="katex-block-wrapper" data-latex="${encoded}">${rendered}</div>`)}\n\n`;
  });

  // 5) Inline math $...$
  src = src.replace(/(^|[^\\$])\$([^\n$]+?)\$/g, (_m, prefix: string, tex: string) => {
    if (!tex.trim() || /^\d/.test(tex.trim()) && tex.trim().length <= 3) return _m;
    const rendered = renderLatexSafe(tex, false);
    const encoded = escapeHtmlAttr(tex.trim());
    return `${prefix}${stash(`<span class="katex-inline-wrapper" data-latex="${encoded}">${rendered}</span>`)}`;
  });

  // 6) Wikilinks [[...]] -> clickable pill anchor
  src = src.replace(/\[\[([^\[\]]+?)\]\]/g, (_m, inside: string) => {
    const parsed = parseWikiLinkTarget(inside);
    const icon = parsed.kind === 'mindmap' ? '🧠 ' : parsed.kind === 'flowchart' ? '🔀 ' : '📄 ';
    return stash(
      `<a class="wikilink-pill" data-wikilink="${escapeHtmlAttr(parsed.raw)}" href="#wikilink">${icon}${escapeHtmlAttr(parsed.label)}</a>`
    );
  });

  // Restore code blocks & inline code before marked parses markdown
  src = src.replace(/@@WBINLINE(\d+)@@/g, (_m, i) => inlineCodes[Number(i)] ?? '');
  src = src.replace(/@@WBCODE(\d+)@@/g, (_m, i) => codeBlocks[Number(i)] ?? '');

  // Parse GFM with marked
  marked.setOptions({ gfm: true, breaks: false });
  let html = String(marked.parse(src));

  // Restore stashed HTML tokens (math & wikilinks)
  for (const tok of tokens) {
    html = html.split(tok.key).join(tok.html);
  }

  // Convert marked GFM task list HTML into TipTap TaskList/TaskItem format
  html = html.replace(
    /<ul>([\s\S]*?)<\/ul>/g,
    (full, inner: string) => {
      if (!/<input[^>]*type="checkbox"/i.test(inner)) return full;
      const converted = inner.replace(
        /<li>\s*<input([^>]*)type="checkbox"([^>]*)>\s*/gi,
        (_lm, a1: string, a2: string) => {
          const checked = /checked/i.test(a1 + a2);
          return `<li data-type="taskItem" data-checked="${checked}"><label><input type="checkbox"${checked ? ' checked="checked"' : ''}><span></span></label><div>`;
        }
      );
      const closed = converted.replace(/<\/li>/g, '</div></li>');
      return `<ul data-type="taskList">${closed}</ul>`;
    }
  );

  return html;
}

const turndown = new TurndownService({
  headingStyle: 'atx',
  codeBlockStyle: 'fenced',
  bulletListMarker: '-',
  emDelimiter: '*',
});

turndown.use(gfm);

// Preserve wikilinks back to [[target|label]]
turndown.addRule('wikilinkPill', {
  filter: (node) =>
    node.nodeName === 'A' &&
    (node as HTMLElement).getAttribute('data-wikilink') !== null,
  replacement: (_content, node) => {
    const raw = (node as HTMLElement).getAttribute('data-wikilink') || '';
    return `[[${raw}]]`;
  },
});

// Preserve TipTap TaskList items
turndown.addRule('taskListItem', {
  filter: (node) =>
    node.nodeName === 'LI' && (node as HTMLElement).getAttribute('data-type') === 'taskItem',
  replacement: (content, node) => {
    const checked = (node as HTMLElement).getAttribute('data-checked') === 'true';
    const cleaned = content.replace(/^\n+|\n+$/g, '').replace(/\n/g, '\n  ');
    return `- [${checked ? 'x' : ' '}] ${cleaned}\n`;
  },
});

// Preserve block math
turndown.addRule('katexBlock', {
  filter: (node) =>
    node.nodeName === 'DIV' && (node as HTMLElement).getAttribute('data-latex') !== null,
  replacement: (_content, node) => {
    const tex = (node as HTMLElement).getAttribute('data-latex') || '';
    return `\n\n$$\n${tex}\n$$\n\n`;
  },
});

// Preserve inline math
turndown.addRule('katexInline', {
  filter: (node) =>
    node.nodeName === 'SPAN' && (node as HTMLElement).getAttribute('data-latex') !== null,
  replacement: (_content, node) => {
    const tex = (node as HTMLElement).getAttribute('data-latex') || '';
    return `$${tex}$`;
  },
});

// Normalize highlight <mark>
turndown.addRule('markHighlight', {
  filter: ['mark'],
  replacement: (content) => `==${content}==`,
});

// Keep workbench-asset URLs portable as ./assets/filename
turndown.addRule('localAssetImg', {
  filter: (node) => node.nodeName === 'IMG',
  replacement: (_content, node) => {
    const el = node as HTMLImageElement;
    const alt = el.getAttribute('alt') || '';
    let src = el.getAttribute('src') || '';
    if (src.startsWith('workbench-asset://assets/')) {
      const file = decodeURIComponent(src.replace('workbench-asset://assets/', ''));
      src = `./assets/${file}`;
    }
    return `![${alt}](${src})`;
  },
});

export function htmlToMarkdown(html: string): string {
  if (!html || html === '<p></p>') return '';
  const md = turndown.turndown(html);
  return md.replace(/\n{3,}/g, '\n\n').trim() + '\n';
}
