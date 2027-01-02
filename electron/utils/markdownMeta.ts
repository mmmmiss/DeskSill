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

function escapeYamlString(val: string): string {
  return String(val)
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n');
}

function unquote(val: string): string {
  const trimmed = val.trim();
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    const inner = trimmed.slice(1, -1);
    return inner.replace(/\\(.)/g, (_match, ch: string) => {
      if (ch === 'n') return '\n';
      if (ch === 'r') return '\r';
      if (ch === 't') return '\t';
      if (ch === '"') return '"';
      if (ch === '\\') return '\\';
      return ch;
    });
  }
  if (trimmed.length >= 2 && trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return trimmed.slice(1, -1).replace(/''/g, "'").replace(/\\'/g, "'");
  }
  return trimmed;
}

function parseInlineYamlArray(inner: string): string[] {
  const items: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  let escaped = false;

  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (quote === '"') {
      current += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        quote = null;
      }
      continue;
    }
    if (quote === "'") {
      current += ch;
      if (ch === "'") {
        if (inner[i + 1] === "'") {
          current += "'";
          i++;
        } else {
          quote = null;
        }
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === ',') {
      const val = unquote(current);
      if (val) items.push(val);
      current = '';
      continue;
    }
    current += ch;
  }

  const tail = unquote(current);
  if (tail) items.push(tail);
  return items;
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
      result[key] = inner ? parseInlineYamlArray(inner) : [];
    } else if (/^-?\d+(\.\d+)?$/.test(rawVal)) {
      result[key] = Number(rawVal);
    } else {
      result[key] = unquote(rawVal);
    }
  }
  return result;
}

const MANAGED_FRONTMATTER_KEYS = new Set([
  'title',
  'tags',
  'pinned',
  'created_at',
  'updated_at',
]);

function serializeYamlScalar(val: unknown): string {
  if (typeof val === 'boolean') return val ? 'true' : 'false';
  if (typeof val === 'number' && Number.isFinite(val)) return String(val);
  if (val === null || val === undefined) return '""';
  return `"${escapeYamlString(String(val))}"`;
}

export function serializeFrontmatter(meta: {
  title: string;
  tags: string[];
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
  extra?: Record<string, unknown>;
}): string {
  const escapedTitle = escapeYamlString(meta.title);
  const tagsYaml =
    meta.tags.length > 0
      ? `[${meta.tags.map((t) => `"${escapeYamlString(t)}"`).join(', ')}]`
      : '[]';
  const lines = [
    '---',
    `title: "${escapedTitle}"`,
    `tags: ${tagsYaml}`,
    `pinned: ${meta.pinned ? 'true' : 'false'}`,
    `created_at: "${escapeYamlString(meta.createdAt)}"`,
    `updated_at: "${escapeYamlString(meta.updatedAt)}"`,
  ];

  if (meta.extra && typeof meta.extra === 'object') {
    for (const [key, value] of Object.entries(meta.extra)) {
      if (MANAGED_FRONTMATTER_KEYS.has(key) || value === undefined) continue;
      if (!/^[A-Za-z0-9_\-\u4e00-\u9fff]+$/.test(key)) continue;
      if (Array.isArray(value)) {
        const arrYaml =
          value.length > 0
            ? `[${value.map((item) => serializeYamlScalar(item)).join(', ')}]`
            : '[]';
        lines.push(`${key}: ${arrYaml}`);
      } else if (typeof value === 'object' && value !== null) {
        lines.push(`${key}: "${escapeYamlString(JSON.stringify(value))}"`);
      } else {
        lines.push(`${key}: ${serializeYamlScalar(value)}`);
      }
    }
  }

  lines.push('---', '');
  return lines.join('\n');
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
  const normalizedRaw = raw.replace(/^\uFEFF/, '');
  let frontmatter: Record<string, unknown> = {};
  let body = normalizedRaw;

  const fmMatch = normalizedRaw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (fmMatch) {
    frontmatter = parseSimpleYaml(fmMatch[1]);
    body = normalizedRaw.slice(fmMatch[0].length);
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
