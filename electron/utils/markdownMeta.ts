export interface ParsedMarkdownFile {
  frontmatter: Record<string, unknown>;
  body: string;
  title: string;
  tags: string[];
  pinned: boolean;
  createdAt?: string;
  updatedAt?: string;
  links: string[];
  excerpt: string;
  wordCount: number;
}

function unquote(val: string): string {
  const trimmed = val.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).replace(/\\"/g, '"').replace(/\\'/g, "'");
  }
  return trimmed;
}

function parseSimpleYaml(yamlText: string): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  const lines = yamlText.split(/\r?\n/);
  let currentArrayKey: string | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    if (currentArrayKey && line.startsWith('- ')) {
      const arr = (result[currentArrayKey] as unknown[]) || [];
      arr.push(unquote(line.slice(2)));
      result[currentArrayKey] = arr;
      continue;
    }
    currentArrayKey = null;

    const colonIdx = line.indexOf(':');
    if (colonIdx <= 0) continue;
    const key = line.slice(0, colonIdx).trim();
    const rawVal = line.slice(colonIdx + 1).trim();

    if (!rawVal) {
      result[key] = [];
      currentArrayKey = key;
    } else if (rawVal === 'true') {
      result[key] = true;
    } else if (rawVal === 'false') {
      result[key] = false;
    } else if (rawVal.startsWith('[') && rawVal.endsWith(']')) {
      const inner = rawVal.slice(1, -1).trim();
      result[key] = inner
        ? inner
            .split(',')
            .map((item) => unquote(item))
            .filter(Boolean)
        : [];
    } else if (/^-?\d+(\.\d+)?$/.test(rawVal)) {
      result[key] = Number(rawVal);
    } else {
      result[key] = unquote(rawVal);
    }
  }
  return result;
}

export function serializeFrontmatter(meta: {
  title: string;
  tags: string[];
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
}): string {
  const escapedTitle = meta.title.replace(/"/g, '\\"');
  const tagsYaml =
    meta.tags.length > 0
      ? `[${meta.tags.map((t) => `"${t.replace(/"/g, '\\"')}"`).join(', ')}]`
      : '[]';
  return [
    '---',
    `title: "${escapedTitle}"`,
    `tags: ${tagsYaml}`,
    `pinned: ${meta.pinned ? 'true' : 'false'}`,
    `created_at: "${meta.createdAt}"`,
    `updated_at: "${meta.updatedAt}"`,
    '---',
    '',
  ].join('\n');
}

export function extractWikiLinks(content: string): string[] {
  const links = new Set<string>();
  const re = /\[\[([^\[\]]+?)\]\]/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(content)) !== null) {
    const raw = match[1].trim();
    if (!raw) continue;
    const target = raw.split('|')[0].trim();
    if (target) links.add(target);
  }
  return Array.from(links);
}

export function extractExcerpt(content: string, maxLen = 140): string {
  const plain = content
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\$\$[\s\S]*?\$\$/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, t, label) => label || t)
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_~`>-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return plain.length > maxLen ? `${plain.slice(0, maxLen)}…` : plain;
}

export function countWords(content: string): number {
  const cjk = (content.match(/[\u4e00-\u9fff]/g) || []).length;
  const latin = (content.replace(/[\u4e00-\u9fff]/g, ' ').match(/[A-Za-z0-9_]+/g) || []).length;
  return cjk + latin;
}

export function parseMarkdownFile(raw: string, fallbackTitle: string): ParsedMarkdownFile {
  let frontmatter: Record<string, unknown> = {};
  let body = raw;

  const fmMatch = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (fmMatch) {
    frontmatter = parseSimpleYaml(fmMatch[1]);
    body = raw.slice(fmMatch[0].length);
  }

  let title = typeof frontmatter.title === 'string' && frontmatter.title.trim()
    ? frontmatter.title.trim()
    : '';
  if (!title) {
    const h1 = body.match(/^#\s+(.+)$/m);
    title = h1 ? h1[1].trim() : fallbackTitle;
  }

  const tags = Array.isArray(frontmatter.tags)
    ? frontmatter.tags.map((t) => String(t).trim()).filter(Boolean)
    : typeof frontmatter.tags === 'string' && frontmatter.tags.trim()
      ? frontmatter.tags.split(',').map((t) => t.trim()).filter(Boolean)
      : [];

  const pinned = Boolean(frontmatter.pinned);
  const createdAt = typeof frontmatter.created_at === 'string' ? frontmatter.created_at : undefined;
  const updatedAt = typeof frontmatter.updated_at === 'string' ? frontmatter.updated_at : undefined;

  return {
    frontmatter,
    body,
    title,
    tags,
    pinned,
    createdAt,
    updatedAt,
    links: extractWikiLinks(body),
    excerpt: extractExcerpt(body),
    wordCount: countWords(body),
  };
}
