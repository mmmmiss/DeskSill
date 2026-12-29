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

function safeDecodeURIComponent(str: string): string {
  try {
    return decodeURIComponent(str);
  } catch {
    return str;
  }
}

function encodeAssetPath(file: string): string {
  return file
    .split('/')
    .map((seg) => encodeURIComponent(seg).replace(/\(/g, '%28').replace(/\)/g, '%29'))
    .join('/');
}

/**
 * Rewrite local Markdown images referencing ./assets/... or assets/...
 * Supports both angle-bracketed <...> and balanced-parenthesis destinations.
 * Must run AFTER fenced & inline code protection.
 */
function rewriteLocalAssetImages(src: string): string {
  let out = '';
  let i = 0;
  while (i < src.length) {
    const start = src.indexOf('![', i);
    if (start === -1) {
      out += src.slice(i);
      break;
    }
    out += src.slice(i, start);

    // Find closing ']' for alt text
    let j = start + 2;
    let altClosed = false;
    while (j < src.length) {
      if (src[j] === '\\' && j + 1 < src.length) {
        j += 2;
        continue;
      }
      if (src[j] === ']') {
        altClosed = true;
        break;
      }
      if (src[j] === '\n') break;
      j++;
    }

    if (!altClosed || src[j + 1] !== '(') {
      out += '![';
      i = start + 2;
      continue;
    }

    const alt = src.slice(start + 2, j);
    const openParen = j + 1;

    // Locate matching closing ')' on the same line, supporting <...> and nested (...)
    let k = openParen + 1;
    let closeParen = -1;
    let inAngle = false;
    let parenDepth = 0;
    let inQuote: '"' | "'" | null = null;

    while (k < src.length && src[k] !== '\n') {
      const ch = src[k];
      if (ch === '\\' && k + 1 < src.length) {
        k += 2;
        continue;
      }
      if (inQuote) {
        if (ch === inQuote) inQuote = null;
        k++;
        continue;
      }
      if (inAngle) {
        if (ch === '>') inAngle = false;
        k++;
        continue;
      }
      if (ch === '<' && src.slice(openParen + 1, k).trim() === '') {
        inAngle = true;
        k++;
        continue;
      }
      if (ch === '"' || ch === "'") {
        inQuote = ch;
        k++;
        continue;
      }
      if (ch === '(') {
        parenDepth++;
        k++;
        continue;
      }
      if (ch === ')') {
        if (parenDepth === 0) {
          closeParen = k;
          break;
        }
        parenDepth--;
        k++;
        continue;
      }
      k++;
    }

    if (closeParen === -1) {
      out += '![';
      i = start + 2;
      continue;
    }

    const rawInner = src.slice(openParen + 1, closeParen).trim();
    let rawDest = rawInner;
    let titleSuffix = '';

    if (rawInner.startsWith('<')) {
      const endAngle = rawInner.indexOf('>');
      if (endAngle !== -1) {
        rawDest = rawInner.slice(1, endAngle).trim();
        titleSuffix = rawInner.slice(endAngle + 1);
      }
    } else {
      const titleMatch = rawInner.match(/^([\s\S]+?)(\s+(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'))$/);
      if (titleMatch) {
        rawDest = titleMatch[1].trim();
        titleSuffix = titleMatch[2];
      }
    }

    const assetMatch = rawDest.match(/^(?:\.\/)?assets\/(.+)$/);
    if (assetMatch) {
      const decodedFile = safeDecodeURIComponent(assetMatch[1].trim());
      out += `![${alt}](workbench-asset://assets/${encodeAssetPath(decodedFile)}${titleSuffix})`;
    } else {
      out += src.slice(start, closeParen + 1);
    }
    i = closeParen + 1;
  }
  return out;
}

const FORBIDDEN_HTML_TAGS = new Set([
  'SCRIPT',
  'IFRAME',
  'OBJECT',
  'EMBED',
  'APPLET',
  'BASE',
  'META',
  'LINK',
  'FORM',
]);

function isDangerousUri(value: string): boolean {
  const normalized = value.replace(/[\u0000-\u001f\u007f\s]+/g, '').toLowerCase();
  return (
    normalized.startsWith('javascript:') ||
    normalized.startsWith('vbscript:') ||
    normalized.startsWith('data:text/html')
  );
}

function findLeadingTaskCheckbox(li: Element): HTMLInputElement | null {
  for (const child of Array.from(li.childNodes)) {
    if (child.nodeType === 3) {
      if ((child.textContent || '').trim() === '') continue;
      return null;
    }
    if (child.nodeType === 1) {
      const el = child as Element;
      if (el.tagName === 'INPUT' && (el.getAttribute('type') || '').toLowerCase() === 'checkbox') {
        return el as HTMLInputElement;
      }
      if (el.tagName === 'P') {
        for (const pChild of Array.from(el.childNodes)) {
          if (pChild.nodeType === 3) {
            if ((pChild.textContent || '').trim() === '') continue;
            return null;
          }
          if (pChild.nodeType === 1) {
            const pEl = pChild as Element;
            if (pEl.tagName === 'INPUT' && (pEl.getAttribute('type') || '').toLowerCase() === 'checkbox') {
              return pEl as HTMLInputElement;
            }
            return null;
          }
        }
      }
      return null;
    }
  }
  return null;
}

function sanitizeAndTransformWithDom(html: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const body = doc.body;

  // 1) Sanitize dangerous elements & attributes
  const allElements = Array.from(body.querySelectorAll('*'));
  for (const el of allElements) {
    if (FORBIDDEN_HTML_TAGS.has(el.tagName.toUpperCase())) {
      el.remove();
      continue;
    }
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      if (name.startsWith('on') || name === 'srcdoc') {
        el.removeAttribute(attr.name);
        continue;
      }
      if (
        (name === 'href' || name === 'src' || name === 'xlink:href' || name === 'formaction' || name === 'action') &&
        isDangerousUri(attr.value)
      ) {
        el.removeAttribute(attr.name);
      }
    }
  }

  // 2) Transform GFM task lists bottom-up so nested <ul> lists stay completely intact
  const uls = Array.from(body.querySelectorAll('ul')).reverse();
  for (const ul of uls) {
    const directLis = Array.from(ul.children).filter((child) => child.tagName === 'LI');
    const matches = directLis.map((li) => ({ li, checkbox: findLeadingTaskCheckbox(li) }));
    if (!matches.some((m) => m.checkbox !== null)) continue;

    ul.setAttribute('data-type', 'taskList');
    for (const { li, checkbox } of matches) {
      if (!checkbox) continue;
      const checked = checkbox.hasAttribute('checked');
      const nextSib = checkbox.nextSibling;
      if (nextSib && nextSib.nodeType === 3 && nextSib.textContent) {
        nextSib.textContent = nextSib.textContent.replace(/^[ \t]+/, '');
      }
      checkbox.remove();

      li.setAttribute('data-type', 'taskItem');
      li.setAttribute('data-checked', String(checked));

      const label = doc.createElement('label');
      const input = doc.createElement('input');
      input.setAttribute('type', 'checkbox');
      if (checked) input.setAttribute('checked', 'checked');
      const span = doc.createElement('span');
      label.appendChild(input);
      label.appendChild(span);

      const contentDiv = doc.createElement('div');
      while (li.firstChild) {
        contentDiv.appendChild(li.firstChild);
      }
      li.appendChild(label);
      li.appendChild(contentDiv);
    }
  }

  return body.innerHTML;
}

function sanitizeHtmlFallback(html: string): string {
  let clean = html;
  clean = clean.replace(
    /<\s*(script|iframe|object|embed|applet|form)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi,
    ''
  );
  clean = clean.replace(/<\s*(script|iframe|object|embed|applet|base|meta|link)\b[^>]*\/?>/gi, '');
  clean = clean.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  clean = clean.replace(/\s+srcdoc\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  clean = clean.replace(
    /\s+(href|src|xlink:href|formaction|action)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi,
    (full, _attr, d1: string | undefined, d2: string | undefined, d3: string | undefined) => {
      const val = d1 ?? d2 ?? d3 ?? '';
      return isDangerousUri(val) ? '' : full;
    }
  );
  return clean;
}

function findMatchingCloseTag(html: string, tag: string, fromIndex: number): number {
  const re = new RegExp(`<(\\/)?${tag}\\b[^>]*>`, 'gi');
  re.lastIndex = fromIndex;
  let depth = 1;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    if (m[1]) {
      depth--;
      if (depth === 0) return m.index;
    } else if (!m[0].endsWith('/>')) {
      depth++;
    }
  }
  return -1;
}

function transformTaskListsFallback(html: string): string {
  let out = '';
  let i = 0;
  const openUlRe = /<ul\b([^>]*)>/gi;

  while (i < html.length) {
    openUlRe.lastIndex = i;
    const m = openUlRe.exec(html);
    if (!m) {
      out += html.slice(i);
      break;
    }
    const ulStart = m.index;
    const ulOpenEnd = ulStart + m[0].length;
    const ulCloseStart = findMatchingCloseTag(html, 'ul', ulOpenEnd);
    if (ulCloseStart === -1) {
      out += html.slice(i);
      break;
    }

    out += html.slice(i, ulStart);
    const innerRaw = html.slice(ulOpenEnd, ulCloseStart);
    const innerTransformed = transformTaskListsFallback(innerRaw);

    // Split direct <li> items at depth 0 inside this <ul>
    const items: Array<{ start: number; openTag: string; body: string; end: number }> = [];
    let scan = 0;
    while (scan < innerTransformed.length) {
      const liIdx = innerTransformed.indexOf('<li', scan);
      if (liIdx === -1) break;
      const openEnd = innerTransformed.indexOf('>', liIdx);
      if (openEnd === -1) break;
      const liClose = findMatchingCloseTag(innerTransformed, 'li', openEnd + 1);
      if (liClose === -1) break;
      items.push({
        start: liIdx,
        openTag: innerTransformed.slice(liIdx, openEnd + 1),
        body: innerTransformed.slice(openEnd + 1, liClose),
        end: liClose + '</li>'.length,
      });
      scan = liClose + '</li>'.length;
    }

    const checkboxRe = /^\s*(?:<p>\s*)?<input\b([^>]*)type=["']checkbox["']([^>]*)>\s*/i;
    const hasTaskItem = items.some((it) => checkboxRe.test(it.body));

    if (!hasTaskItem) {
      out += `<ul${m[1]}>${innerTransformed}</ul>`;
    } else {
      let rebuilt = '';
      let cursor = 0;
      for (const it of items) {
        rebuilt += innerTransformed.slice(cursor, it.start);
        const cbMatch = it.body.match(checkboxRe);
        if (cbMatch) {
          const checked = /\bchecked\b/i.test((cbMatch[1] || '') + (cbMatch[2] || ''));
          const startsWithP = /^\s*<p>/i.test(cbMatch[0]);
          const rest = (startsWithP ? '<p>' : '') + it.body.slice(cbMatch[0].length);
          rebuilt += `<li data-type="taskItem" data-checked="${checked}"><label><input type="checkbox"${
            checked ? ' checked="checked"' : ''
          }><span></span></label><div>${rest}</div></li>`;
        } else {
          rebuilt += `${it.openTag}${it.body}</li>`;
        }
        cursor = it.end;
      }
      rebuilt += innerTransformed.slice(cursor);
      out += `<ul data-type="taskList">${rebuilt}</ul>`;
    }

    i = ulCloseStart + '</ul>'.length;
  }

  return out;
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
 * Uses placeholders so code blocks are never corrupted by asset/math/wikilink/highlight passes.
 */
export function markdownToHtml(markdown: string): string {
  if (!markdown || !markdown.trim()) return '';

  const tokens: Array<{ key: string; html: string; isBlock?: boolean }> = [];
  const stash = (html: string, isBlock = false) => {
    const key = `@@WBTOKEN${tokens.length}@@`;
    tokens.push({ key, html, isBlock });
    return key;
  };

  let src = markdown;

  // 1) Protect fenced code blocks from asset/math/wikilink/highlight replacement
  const codeBlocks: string[] = [];
  src = src.replace(/```[\s\S]*?```/g, (block) => {
    const key = `@@WBCODE${codeBlocks.length}@@`;
    codeBlocks.push(block);
    return key;
  });

  // 2) Protect inline code
  const inlineCodes: string[] = [];
  src = src.replace(/`[^`\n]+`/g, (code) => {
    const key = `@@WBINLINE${inlineCodes.length}@@`;
    inlineCodes.push(code);
    return key;
  });

  // 3) Normalize local relative asset paths ./assets/xxx or assets/xxx -> workbench-asset://assets/xxx
  src = rewriteLocalAssetImages(src);

  // 4) Block math $$...$$
  src = src.replace(/\$\$([\s\S]+?)\$\$/g, (_m, tex: string) => {
    const rendered = renderLatexSafe(tex, true);
    const encoded = escapeHtmlAttr(tex.trim());
    return `\n\n${stash(`<div class="katex-block-wrapper" data-latex="${encoded}">${rendered}</div>`, true)}\n\n`;
  });

  // 5) Inline math $...$
  src = src.replace(/(^|[^\\$])\$([^\n$]+?)\$/g, (_m, prefix: string, tex: string) => {
    if (!tex.trim() || (/^\d/.test(tex.trim()) && tex.trim().length <= 3)) return _m;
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

  // 7) Highlight syntax ==text== -> <mark>text</mark> (skip === lines)
  src = src.replace(/(^|[^=])==([^=\n]+?)==(?!=)/g, (full, prefix: string, body: string) => {
    if (!body.trim()) return full;
    return `${prefix}<mark>${body}</mark>`;
  });

  // Restore code blocks & inline code before marked parses markdown
  src = src.replace(/@@WBINLINE(\d+)@@/g, (_m, i) => inlineCodes[Number(i)] ?? '');
  src = src.replace(/@@WBCODE(\d+)@@/g, (_m, i) => codeBlocks[Number(i)] ?? '');

  // Parse GFM with marked
  marked.setOptions({ gfm: true, breaks: false });
  let html = String(marked.parse(src));

  // Sanitize raw HTML from marked and convert GFM task lists safely (preserving nested lists)
  if (typeof DOMParser !== 'undefined') {
    html = sanitizeAndTransformWithDom(html);
  } else {
    html = transformTaskListsFallback(sanitizeHtmlFallback(html));
  }

  // Restore stashed HTML tokens (math & wikilinks); unwrap lone <p> around block math
  for (const tok of tokens) {
    if (tok.isBlock) {
      html = html.split(`<p>${tok.key}</p>`).join(tok.html);
    }
    html = html.split(tok.key).join(tok.html);
  }

  return html;
}

const turndown = new TurndownService({
  headingStyle: 'atx',
  codeBlockStyle: 'fenced',
  bulletListMarker: '-',
  emDelimiter: '*',
  blankReplacement: (_content, node) => {
    const el = node as HTMLElement;
    if (el && el.nodeType === 1 && typeof el.getAttribute === 'function') {
      const tex = el.getAttribute('data-latex');
      if (tex !== null) {
        if (el.nodeName === 'DIV') return `\n\n$$\n${tex}\n$$\n\n`;
        if (el.nodeName === 'SPAN') return `$${tex}$`;
      }
    }
    return (node as { isBlock?: boolean }).isBlock ? '\n\n' : '';
  },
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

// Preserve TipTap TaskList items (including nested task lists)
turndown.addRule('taskListItem', {
  filter: (node) =>
    node.nodeName === 'LI' && (node as HTMLElement).getAttribute('data-type') === 'taskItem',
  replacement: (content, node) => {
    const checked = (node as HTMLElement).getAttribute('data-checked') === 'true';
    const cleaned = content
      .replace(/^\n+|\n+$/g, '')
      .replace(/\n{2,}(?=(?:- |\* |\d+\. ))/g, '\n')
      .replace(/\n/g, '\n  ');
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

// Keep workbench-asset URLs portable as ./assets/encodedFilename
turndown.addRule('localAssetImg', {
  filter: (node) => node.nodeName === 'IMG',
  replacement: (_content, node) => {
    const el = node as HTMLImageElement;
    const alt = el.getAttribute('alt') || '';
    let src = el.getAttribute('src') || '';
    if (src.startsWith('workbench-asset://assets/')) {
      const file = safeDecodeURIComponent(src.replace('workbench-asset://assets/', ''));
      src = `./assets/${encodeAssetPath(file)}`;
    }
    return `![${alt}](${src})`;
  },
});

export function htmlToMarkdown(html: string): string {
  if (!html || html === '<p></p>') return '';
  const md = turndown.turndown(html);
  return md.replace(/\n{3,}/g, '\n\n').trim() + '\n';
}
