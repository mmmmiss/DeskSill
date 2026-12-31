import fs from 'node:fs';
import path from 'node:path';
import { ipcMain } from 'electron';
import { getDb } from '../db/database';
import { writeFileAtomicSync } from '../utils/atomicWrite';
import { normalizeRelPath, resolveSafeSubPath, sanitizeFileName } from '../workspace';
import { createKnowledgeFolder, deleteKnowledgeFolder, folderOfRelativePath, listKnowledgeFolders, renameKnowledgeFolder, resolveKnowledgeFolder } from '../utils/knowledgeFolders';
import type { DiagramKind } from '../../src/types/workbench';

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

function diagramDir(workspace: string, kind: DiagramKind): string {
  if (kind !== 'mindmap' && kind !== 'flowchart') throw new Error('无效的图表类型');
  return path.join(workspace, kind === 'mindmap' ? 'mindmaps' : 'flowcharts');
}

function diagramExt(kind: DiagramKind): string {
  return kind === 'mindmap' ? '.mindmap.json' : '.flowchart.json';
}

export function findDiagramFile(workspace: string, kind: DiagramKind, id: string): string | null {
  const root = diagramDir(workspace, kind);
  const ext = diagramExt(kind);
  const row = getDb().get<{ path: string }>('SELECT path FROM diagrams_index WHERE id = ? AND kind = ?', [id, kind]);
  if (row) {
    const relative = path.relative(root, resolveSafeSubPath(workspace, row.path));
    const full = resolveSafeSubPath(root, relative, { requireChild: true });
    if (full.endsWith(ext) && fs.existsSync(full) && fs.lstatSync(full).isFile()) return full;
  }
  // Support diagrams moved manually while the app is closed or externally.
  function scan(dir: string): string | null {
    if (!fs.existsSync(dir)) return null;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        const found = scan(full);
        if (found) return found;
      } else if (entry.isFile() && entry.name.endsWith(ext)) {
        try {
          if (JSON.parse(fs.readFileSync(full, 'utf-8')).id === id) return full;
        } catch { /* ignore invalid documents */ }
      }
    }
    return null;
  }
  return scan(root);
}

function requireDiagramFile(workspace: string, kind: DiagramKind, id: string): string {
  const full = findDiagramFile(workspace, kind, id);
  if (!full) throw new Error(`Diagram not found: ${kind}:${id}`);
  return full;
}

/** Existing documents keep their real file location on autosave. Folder is only
 * used when creating a new document. Moves are explicit, with stable diagram IDs. */
export function diagramSavePath(workspace: string, kind: DiagramKind, id: string, folder = ''): string {
  const existing = findDiagramFile(workspace, kind, id);
  if (existing) return existing;
  const root = diagramDir(workspace, kind);
  fs.mkdirSync(root, { recursive: true });
  const dir = resolveKnowledgeFolder(root, folder);
  const target = resolveSafeSubPath(root, path.relative(root, path.join(dir, `${sanitizeFileName(id)}${diagramExt(kind)}`)), { requireChild: true });
  if (fs.existsSync(target)) throw new Error('目标已存在同名图表');
  return target;
}

export function moveDiagramToFolder(workspace: string, kind: DiagramKind, id: string, folder: string): string {
  const root = diagramDir(workspace, kind);
  const source = requireDiagramFile(workspace, kind, id);
  const destination = resolveKnowledgeFolder(root, folder);
  const target = resolveSafeSubPath(root, path.relative(root, path.join(destination, path.basename(source))), { requireChild: true });
  if (source === target) return normalizeRelPath(path.relative(workspace, target));
  if (fs.existsSync(target)) throw new Error('目标文件夹已存在同名图表');
  fs.renameSync(source, target);
  const relative = normalizeRelPath(path.relative(workspace, target));
  try {
    getDb().run('UPDATE diagrams_index SET path = ? WHERE id = ? AND kind = ?', [relative, id, kind], true);
  } catch (err) {
    fs.renameSync(target, source);
    throw err;
  }
  return relative;
}

export function renameDiagramFolder(workspace: string, kind: DiagramKind, folder: string, name: string): string {
  const root = diagramDir(workspace, kind);
  return renameKnowledgeFolder(root, folder, name, (oldFolder, newFolder) => {
    const rootPrefix = normalizeRelPath(path.relative(workspace, root));
    const prefix = `${rootPrefix}/${oldFolder}/`;
    const newPrefix = `${rootPrefix}/${newFolder}/`;
    const db = getDb();
    db.transaction(() => {
      db.run(`UPDATE diagrams_index SET path = ? || substr(path, length(?) + 1)
        WHERE kind = ? AND substr(path, 1, length(?)) = ?`, [newPrefix, prefix, kind, prefix, prefix]);
    });
  });
}

export function registerDiagramsIpc(getWorkspacePath: () => string): void {
  const dirFor = (kind: DiagramKind) => diagramDir(getWorkspacePath(), kind);
  ipcMain.handle('diagrams:listFolders', (_e, kind: DiagramKind) => listKnowledgeFolders(dirFor(kind)));
  ipcMain.handle('diagrams:createFolder', (_e, kind: DiagramKind, folder: string) => createKnowledgeFolder(dirFor(kind), folder));
  ipcMain.handle('diagrams:renameFolder', (_e, kind: DiagramKind, folder: string, name: string) => renameDiagramFolder(getWorkspacePath(), kind, folder, name));
  ipcMain.handle('diagrams:deleteFolder', (_e, kind: DiagramKind, folder: string) => deleteKnowledgeFolder(dirFor(kind), folder));
  ipcMain.handle('diagrams:move', (_e, kind: DiagramKind, id: string, folder: string) => moveDiagramToFolder(getWorkspacePath(), kind, id, folder));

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
      folder: folderOfRelativePath(normalizeRelPath(path.relative(dirFor(r.kind), resolveSafeSubPath(getWorkspacePath(), r.path)))),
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
    const full = requireDiagramFile(getWorkspacePath(), 'mindmap', id);
    return JSON.parse(fs.readFileSync(full, 'utf-8'));
  });

  ipcMain.handle('diagrams:saveMindMap', (_e, doc: Record<string, unknown>, folder?: string) => {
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
    const full = diagramSavePath(getWorkspacePath(), 'mindmap', id, folder);
    writeFileAtomicSync(full, JSON.stringify(nextDoc, null, 2));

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
    const full = requireDiagramFile(getWorkspacePath(), 'flowchart', id);
    return JSON.parse(fs.readFileSync(full, 'utf-8'));
  });

  ipcMain.handle('diagrams:saveFlowchart', (_e, doc: Record<string, unknown>, folder?: string) => {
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
    const full = diagramSavePath(getWorkspacePath(), 'flowchart', id, folder);
    writeFileAtomicSync(full, JSON.stringify(nextDoc, null, 2));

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
      const full = requireDiagramFile(getWorkspacePath(), kind, id);
      if (fs.existsSync(full)) fs.unlinkSync(full);
    } catch {
      // ignore missing file
    }
    getDb().run('DELETE FROM diagrams_index WHERE id = ? AND kind = ?', [id, kind], true);
  });
}
