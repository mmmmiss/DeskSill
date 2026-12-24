import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import { getDb } from './db/database';
import { parseMarkdownFile } from './utils/markdownMeta';
import { seedWorkspaceIfEmpty } from './utils/seedData';

export function ensureWorkspaceDirs(workspacePath: string): void {
  const dirs = [
    workspacePath,
    path.join(workspacePath, '.workbench'),
    path.join(workspacePath, 'notes'),
    path.join(workspacePath, 'mindmaps'),
    path.join(workspacePath, 'flowcharts'),
    path.join(workspacePath, 'assets'),
    path.join(workspacePath, 'plugins'),
    path.join(workspacePath, 'wallpapers'),
    path.join(workspacePath, 'sounds'),
  ];
  for (const dir of dirs) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function normalizeRelPath(p: string): string {
  return p.replace(/\\/g, '/').replace(/^\/+/, '');
}

export function resolveSafeSubPath(baseDir: string, relPath: string): string {
  const normalizedBase = path.resolve(baseDir);
  const resolved = path.resolve(normalizedBase, relPath);
  if (resolved !== normalizedBase && !resolved.startsWith(normalizedBase + path.sep)) {
    throw new Error(`Unsafe path detected: ${relPath}`);
  }
  return resolved;
}

const WINDOWS_RESERVED_NAME_RE = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

export function sanitizeFileName(name: string): string {
  let cleaned = name
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '')
    .replace(/[. ]+$/g, '')
    .slice(0, 100)
    .replace(/[. ]+$/g, '');
  if (!cleaned) return '未命名';
  if (WINDOWS_RESERVED_NAME_RE.test(cleaned)) {
    cleaned = `_${cleaned}`;
  }
  return cleaned;
}

function walkFiles(dir: string, exts: string[]): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, exts));
    } else if (exts.some((ext) => entry.name.toLowerCase().endsWith(ext))) {
      results.push(full);
    }
  }
  return results;
}

function countMindMapNodes(node: unknown): number {
  if (!node || typeof node !== 'object') return 0;
  const n = node as { children?: unknown[] };
  let count = 1;
  if (Array.isArray(n.children)) {
    for (const child of n.children) count += countMindMapNodes(child);
  }
  return count;
}

export function reindexWorkspace(workspacePath: string): { notes: number; diagrams: number } {
  ensureWorkspaceDirs(workspacePath);
  const db = getDb();
  const notesRoot = path.join(workspacePath, 'notes');
  const mindmapsRoot = path.join(workspacePath, 'mindmaps');
  const flowchartsRoot = path.join(workspacePath, 'flowcharts');

  const mdFiles = walkFiles(notesRoot, ['.md']);
  const mmFiles = walkFiles(mindmapsRoot, ['.mindmap.json']);
  const fcFiles = walkFiles(flowchartsRoot, ['.flowchart.json']);

  db.transaction(() => {
    db.run('DELETE FROM notes_index');
    for (const full of mdFiles) {
      const rel = normalizeRelPath(path.relative(notesRoot, full));
      const stat = fs.statSync(full);
      const raw = fs.readFileSync(full, 'utf-8');
      const baseTitle = path.basename(full, '.md');
      const parsed = parseMarkdownFile(raw, baseTitle);
      const folder = normalizeRelPath(path.dirname(rel));
      const safeFolder = folder === '.' ? '' : folder;
      const createdAt = parsed.createdAt || stat.birthtime.toISOString();
      const updatedAt = parsed.updatedAt || stat.mtime.toISOString();

      db.run(
        `INSERT OR REPLACE INTO notes_index
         (path, title, folder, tags_json, pinned, excerpt, word_count, links_json, updated_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          rel,
          parsed.title,
          safeFolder,
          JSON.stringify(parsed.tags),
          parsed.pinned ? 1 : 0,
          parsed.excerpt,
          parsed.wordCount,
          JSON.stringify(parsed.links),
          updatedAt,
          createdAt,
        ]
      );
    }

    db.run('DELETE FROM diagrams_index');
    for (const full of mmFiles) {
      try {
        const raw = JSON.parse(fs.readFileSync(full, 'utf-8'));
        const stat = fs.statSync(full);
        const rel = normalizeRelPath(path.relative(workspacePath, full));
        const id = String(raw.id || path.basename(full, '.mindmap.json'));
        db.run(
          `INSERT OR REPLACE INTO diagrams_index
           (id, kind, title, path, tags_json, item_count, updated_at, created_at)
           VALUES (?, 'mindmap', ?, ?, ?, ?, ?, ?)`,
          [
            id,
            String(raw.title || '未命名导图'),
            rel,
            JSON.stringify(Array.isArray(raw.tags) ? raw.tags : []),
            countMindMapNodes(raw.root),
            String(raw.updatedAt || stat.mtime.toISOString()),
            String(raw.createdAt || stat.birthtime.toISOString()),
          ]
        );
      } catch {
        // skip corrupted json
      }
    }

    for (const full of fcFiles) {
      try {
        const raw = JSON.parse(fs.readFileSync(full, 'utf-8'));
        const stat = fs.statSync(full);
        const rel = normalizeRelPath(path.relative(workspacePath, full));
        const id = String(raw.id || path.basename(full, '.flowchart.json'));
        const nodeCount = Array.isArray(raw.nodes) ? raw.nodes.length : 0;
        db.run(
          `INSERT OR REPLACE INTO diagrams_index
           (id, kind, title, path, tags_json, item_count, updated_at, created_at)
           VALUES (?, 'flowchart', ?, ?, ?, ?, ?, ?)`,
          [
            id,
            String(raw.title || '未命名流程图'),
            rel,
            JSON.stringify(Array.isArray(raw.tags) ? raw.tags : []),
            nodeCount,
            String(raw.updatedAt || stat.mtime.toISOString()),
            String(raw.createdAt || stat.birthtime.toISOString()),
          ]
        );
      } catch {
        // skip corrupted json
      }
    }
  });

  return { notes: mdFiles.length, diagrams: mmFiles.length + fcFiles.length };
}

export function initializeWorkspaceData(workspacePath: string): void {
  ensureWorkspaceDirs(workspacePath);
  const db = getDb();
  seedWorkspaceIfEmpty(workspacePath, db);
  reindexWorkspace(workspacePath);
}

export async function exportWorkspaceZip(
  workspacePath: string,
  targetZipPath: string
): Promise<{ fileCount: number; sizeBytes: number }> {
  getDb().persistNow();
  const zip = new JSZip();
  let fileCount = 0;

  function addDir(absDir: string, zipPrefix: string) {
    if (!fs.existsSync(absDir)) return;
    const entries = fs.readdirSync(absDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name.endsWith('.tmp')) continue;
      const full = path.join(absDir, entry.name);
      const zipPath = zipPrefix ? `${zipPrefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        addDir(full, zipPath);
      } else {
        zip.file(zipPath, fs.readFileSync(full));
        fileCount++;
      }
    }
  }

  addDir(workspacePath, '');
  const buf = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
  fs.mkdirSync(path.dirname(targetZipPath), { recursive: true });
  fs.writeFileSync(targetZipPath, buf);
  return { fileCount, sizeBytes: buf.length };
}
