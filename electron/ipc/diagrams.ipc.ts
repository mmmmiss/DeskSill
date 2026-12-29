import fs from 'node:fs';
import path from 'node:path';
import { ipcMain } from 'electron';
import { getDb } from '../db/database';
import { writeFileAtomicSync } from '../utils/atomicWrite';
import { normalizeRelPath, resolveSafeSubPath, sanitizeFileName } from '../workspace';

function countMindMapNodes(node: unknown): number {
  if (!node || typeof node !== 'object') return 0;
  const n = node as { children?: unknown[] };
  let count = 1;
  if (Array.isArray(n.children)) {
    for (const c of n.children) count += countMindMapNodes(c);
  }
  return count;
}

interface RawDiagramRow {
  id: string;
  kind: 'mindmap' | 'flowchart';
  title: string;
  path: string;
  tags_json: string;
  item_count: number;
  updated_at: string;
  created_at: string;
}

export function registerDiagramsIpc(getWorkspacePath: () => string): void {
  const dirFor = (kind: 'mindmap' | 'flowchart') =>
    path.join(getWorkspacePath(), kind === 'mindmap' ? 'mindmaps' : 'flowcharts');

  const extFor = (kind: 'mindmap' | 'flowchart') =>
    kind === 'mindmap' ? '.mindmap.json' : '.flowchart.json';

  function findDiagramFile(kind: 'mindmap' | 'flowchart', id: string): string {
    const dbRow = getDb().get<{ path: string }>(
      'SELECT path FROM diagrams_index WHERE id = ? AND kind = ?',
      [id, kind]
    );
    if (dbRow) {
      const candidate = resolveSafeSubPath(getWorkspacePath(), dbRow.path);
      if (fs.existsSync(candidate)) return candidate;
    }
    const safeId = sanitizeFileName(id);
    const direct = path.join(dirFor(kind), `${safeId}${extFor(kind)}`);
    if (fs.existsSync(direct)) return direct;

    // Fallback scan
    const dir = dirFor(kind);
    if (fs.existsSync(dir)) {
      for (const f of fs.readdirSync(dir)) {
        if (!f.endsWith(extFor(kind))) continue;
        const full = path.join(dir, f);
        try {
          const parsed = JSON.parse(fs.readFileSync(full, 'utf-8'));
          if (parsed.id === id) return full;
        } catch {
          // ignore
        }
      }
    }
    throw new Error(`Diagram not found: ${kind}:${id}`);
  }

  ipcMain.handle('diagrams:list', (_e, kind?: 'mindmap' | 'flowchart') => {
    const db = getDb();
    const rows = kind
      ? db.all<RawDiagramRow>('SELECT * FROM diagrams_index WHERE kind = ? ORDER BY updated_at DESC', [kind])
      : db.all<RawDiagramRow>('SELECT * FROM diagrams_index ORDER BY updated_at DESC');
    return rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      title: r.title,
      path: r.path,
      tags: (() => {
        try {
          return JSON.parse(r.tags_json || '[]');
        } catch {
          return [];
        }
      })(),
      item_count: Number(r.item_count || 0),
      updated_at: r.updated_at,
      created_at: r.created_at,
    }));
  });

  ipcMain.handle('diagrams:getMindMap', (_e, id: string) => {
    const full = findDiagramFile('mindmap', id);
    return JSON.parse(fs.readFileSync(full, 'utf-8'));
  });

  ipcMain.handle('diagrams:saveMindMap', (_e, doc: Record<string, unknown>) => {
    const id = sanitizeFileName(String(doc.id || `mm-${Date.now()}`));
    const now = new Date().toISOString();
    const nextDoc = {
      ...doc,
      id,
      kind: 'mindmap',
      title: String(doc.title || '未命名导图').trim() || '未命名导图',
      tags: Array.isArray(doc.tags) ? doc.tags : [],
      createdAt: String(doc.createdAt || now),
      updatedAt: now,
    };
    const dir = dirFor('mindmap');
    fs.mkdirSync(dir, { recursive: true });
    const full = path.join(dir, `${id}.mindmap.json`);
    let previousPath: string | null = null;
    try {
      previousPath = findDiagramFile('mindmap', id);
    } catch {
      previousPath = null;
    }
    writeFileAtomicSync(full, JSON.stringify(nextDoc, null, 2));
    if (previousPath && path.resolve(previousPath) !== path.resolve(full) && fs.existsSync(previousPath)) {
      try {
        fs.unlinkSync(previousPath);
      } catch {
        // ignore cleanup
      }
    }

    const rel = normalizeRelPath(path.relative(getWorkspacePath(), full));
    getDb().run(
      `INSERT OR REPLACE INTO diagrams_index (id, kind, title, path, tags_json, item_count, updated_at, created_at)
       VALUES (?, 'mindmap', ?, ?, ?, ?, ?, ?)`,
      [
        id,
        nextDoc.title,
        rel,
        JSON.stringify(nextDoc.tags),
        countMindMapNodes(doc.root),
        nextDoc.updatedAt,
        nextDoc.createdAt,
      ],
      true
    );
    return nextDoc;
  });

  ipcMain.handle('diagrams:getFlowchart', (_e, id: string) => {
    const full = findDiagramFile('flowchart', id);
    return JSON.parse(fs.readFileSync(full, 'utf-8'));
  });

  ipcMain.handle('diagrams:saveFlowchart', (_e, doc: Record<string, unknown>) => {
    const id = sanitizeFileName(String(doc.id || `fc-${Date.now()}`));
    const now = new Date().toISOString();
    const nextDoc = {
      ...doc,
      id,
      kind: 'flowchart',
      title: String(doc.title || '未命名流程图').trim() || '未命名流程图',
      tags: Array.isArray(doc.tags) ? doc.tags : [],
      nodes: Array.isArray(doc.nodes) ? doc.nodes : [],
      edges: Array.isArray(doc.edges) ? doc.edges : [],
      createdAt: String(doc.createdAt || now),
      updatedAt: now,
    };
    const dir = dirFor('flowchart');
    fs.mkdirSync(dir, { recursive: true });
    const full = path.join(dir, `${id}.flowchart.json`);
    let previousPath: string | null = null;
    try {
      previousPath = findDiagramFile('flowchart', id);
    } catch {
      previousPath = null;
    }
    writeFileAtomicSync(full, JSON.stringify(nextDoc, null, 2));
    if (previousPath && path.resolve(previousPath) !== path.resolve(full) && fs.existsSync(previousPath)) {
      try {
        fs.unlinkSync(previousPath);
      } catch {
        // ignore cleanup
      }
    }

    const rel = normalizeRelPath(path.relative(getWorkspacePath(), full));
    getDb().run(
      `INSERT OR REPLACE INTO diagrams_index (id, kind, title, path, tags_json, item_count, updated_at, created_at)
       VALUES (?, 'flowchart', ?, ?, ?, ?, ?, ?)`,
      [
        id,
        nextDoc.title,
        rel,
        JSON.stringify(nextDoc.tags),
        nextDoc.nodes.length,
        nextDoc.updatedAt,
        nextDoc.createdAt,
      ],
      true
    );
    return nextDoc;
  });

  ipcMain.handle('diagrams:remove', (_e, kind: 'mindmap' | 'flowchart', id: string) => {
    try {
      const full = findDiagramFile(kind, id);
      if (fs.existsSync(full)) fs.unlinkSync(full);
    } catch {
      // ignore missing file
    }
    getDb().run('DELETE FROM diagrams_index WHERE id = ? AND kind = ?', [id, kind], true);
  });
}
