import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ipcMain } from 'electron';
import { getDb } from '../db/database';
import { writeFileAtomicSync } from '../utils/atomicWrite';
import { parseMarkdownFile, serializeFrontmatter } from '../utils/markdownMeta';
import { normalizeRelPath, resolveSafeSubPath, sanitizeFileName } from '../workspace';
import { createKnowledgeFolder, deleteKnowledgeFolder, listKnowledgeFolders, renameKnowledgeFolder, resolveKnowledgeFolder } from '../utils/knowledgeFolders';

export function computeNoteHash(raw: string): string {
  return crypto.createHash('sha256').update(raw, 'utf-8').digest('hex');
}

function formatConflictStamp(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

interface RawNoteRow {
  path: string;
  title: string;
  folder: string;
  tags_json: string;
  pinned: number;
  excerpt: string;
  word_count: number;
  links_json: string;
  updated_at: string;
  created_at: string;
}

function hydrateNoteMeta(row: RawNoteRow) {
  let tags: string[] = [];
  let links: string[] = [];
  try {
    tags = JSON.parse(row.tags_json || '[]');
  } catch {
    tags = [];
  }
  try {
    links = JSON.parse(row.links_json || '[]');
  } catch {
    links = [];
  }
  return {
    path: row.path,
    title: row.title,
    folder: row.folder,
    tags,
    pinned: Number(row.pinned) === 1,
    excerpt: row.excerpt,
    word_count: Number(row.word_count || 0),
    links,
    updated_at: row.updated_at,
    created_at: row.created_at,
  };
}

export function upsertNoteIndexRecord(relPath: string, fullPath: string, raw: string) {
  const db = getDb();
  const stat = fs.statSync(fullPath);
  const parsed = parseMarkdownFile(raw, path.basename(fullPath, '.md'));
  const folderRaw = normalizeRelPath(path.dirname(relPath));
  const folder = folderRaw === '.' ? '' : folderRaw;
  const createdAt = parsed.createdAt || stat.birthtime.toISOString();
  const updatedAt = parsed.updatedAt || stat.mtime.toISOString();

  db.run(
    `INSERT OR REPLACE INTO notes_index
     (path, title, folder, tags_json, pinned, excerpt, word_count, links_json, updated_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      relPath,
      parsed.title,
      folder,
      JSON.stringify(parsed.tags),
      parsed.pinned ? 1 : 0,
      parsed.excerpt,
      parsed.wordCount,
      JSON.stringify(parsed.links),
      updatedAt,
      createdAt,
    ],
    true
  );

  return {
    path: relPath,
    title: parsed.title,
    folder,
    tags: parsed.tags,
    pinned: parsed.pinned,
    excerpt: parsed.excerpt,
    word_count: parsed.wordCount,
    links: parsed.links,
    updated_at: updatedAt,
    created_at: createdAt,
    content: parsed.body,
    frontmatter: parsed.frontmatter,
    contentHash: computeNoteHash(raw),
    mtimeMs: stat.mtimeMs,
  };
}

export function readNoteDetailFromDisk(notesRootDir: string, relPath: string) {
  const cleanRel = normalizeRelPath(relPath);
  const full = resolveSafeSubPath(notesRootDir, cleanRel);
  if (!fs.existsSync(full)) {
    throw new Error(`Note not found: ${cleanRel}`);
  }
  const raw = fs.readFileSync(full, 'utf-8');
  const stat = fs.statSync(full);
  const parsed = parseMarkdownFile(raw, path.basename(full, '.md'));
  const folderRaw = normalizeRelPath(path.dirname(cleanRel));
  return {
    path: cleanRel,
    title: parsed.title,
    folder: folderRaw === '.' ? '' : folderRaw,
    tags: parsed.tags,
    pinned: parsed.pinned,
    excerpt: parsed.excerpt,
    word_count: parsed.wordCount,
    links: parsed.links,
    updated_at: parsed.updatedAt || stat.mtime.toISOString(),
    created_at: parsed.createdAt || stat.birthtime.toISOString(),
    content: parsed.body,
    frontmatter: parsed.frontmatter,
    contentHash: computeNoteHash(raw),
    mtimeMs: stat.mtimeMs,
  };
}

export function saveNoteWithConflictCheck(
  notesRootDir: string,
  payload: {
    path: string;
    title?: string;
    tags?: string[];
    pinned?: boolean;
    content: string;
    baseHash?: string;
    forceOverwrite?: boolean;
    saveAsConflictCopy?: boolean;
  }
) {
  const relPath = normalizeRelPath(payload.path);
  const fullPath = resolveSafeSubPath(notesRootDir, relPath);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });

  const now = new Date().toISOString();

  // Save local edits as an independent conflict copy without touching original file
  if (payload.saveAsConflictCopy) {
    const dir = path.dirname(fullPath);
    const stem = path.basename(fullPath, '.md');
    const stamp = formatConflictStamp();
    const baseCopyName = `${sanitizeFileName(stem)}-冲突副本-${stamp}`;
    let fileName = `${baseCopyName}.md`;
    let counter = 1;
    while (fs.existsSync(path.join(dir, fileName))) {
      fileName = `${baseCopyName}-${counter++}.md`;
    }
    const copyFullPath = path.join(dir, fileName);
    const copyRelPath = normalizeRelPath(path.relative(notesRootDir, copyFullPath));
    const baseTitle = (payload.title || stem).trim() || '未命名笔记';
    let existingFrontmatter: Record<string, unknown> = {};
    if (fs.existsSync(fullPath)) {
      try {
        const diskRaw = fs.readFileSync(fullPath, 'utf-8');
        existingFrontmatter = parseMarkdownFile(diskRaw, stem).frontmatter;
      } catch {
        existingFrontmatter = {};
      }
    }
    const rawCopy =
      serializeFrontmatter({
        title: `${baseTitle} 冲突副本`,
        tags: payload.tags ?? [],
        pinned: false,
        createdAt: now,
        updatedAt: now,
        extra: existingFrontmatter,
      }) + (payload.content ?? '');
    writeFileAtomicSync(copyFullPath, rawCopy);
    return {
      ...upsertNoteIndexRecord(copyRelPath, copyFullPath, rawCopy),
      conflict: false as const,
      diskNote: undefined,
    };
  }

  let existingParsed = {
    title: path.basename(fullPath, '.md'),
    tags: [] as string[],
    pinned: false,
    createdAt: now,
    frontmatter: {} as Record<string, unknown>,
  };

  if (fs.existsSync(fullPath)) {
    const diskRaw = fs.readFileSync(fullPath, 'utf-8');
    const diskHash = computeNoteHash(diskRaw);
    if (payload.baseHash && !payload.forceOverwrite && diskHash !== payload.baseHash) {
      const diskNote = upsertNoteIndexRecord(relPath, fullPath, diskRaw);
      return {
        ...diskNote,
        conflict: true as const,
        diskNote,
      };
    }
    const old = parseMarkdownFile(diskRaw, path.basename(fullPath, '.md'));
    existingParsed = {
      title: old.title,
      tags: old.tags,
      pinned: old.pinned,
      createdAt: old.createdAt || now,
      frontmatter: old.frontmatter,
    };
  }

  const raw =
    serializeFrontmatter({
      title: (payload.title ?? existingParsed.title).trim() || '未命名笔记',
      tags: payload.tags ?? existingParsed.tags,
      pinned: payload.pinned ?? existingParsed.pinned,
      createdAt: existingParsed.createdAt,
      updatedAt: now,
      extra: existingParsed.frontmatter,
    }) + (payload.content ?? '');

  writeFileAtomicSync(fullPath, raw);
  return {
    ...upsertNoteIndexRecord(relPath, fullPath, raw),
    conflict: false as const,
    diskNote: undefined,
  };
}

export function renameNoteFile(root: string, oldPath: string, newTitleOrPath: string) {
  const oldRel = normalizeRelPath(oldPath);
  const oldFull = resolveSafeSubPath(root, oldRel);
  if (!fs.existsSync(oldFull)) throw new Error(`Note not found: ${oldRel}`);
  const trimmedTarget = String(newTitleOrPath || '').trim();
  if (!trimmedTarget) throw new Error('新名称不能为空');

  const raw = fs.readFileSync(oldFull, 'utf-8');
  const parsed = parseMarkdownFile(raw, path.basename(oldFull, '.md'));

  let targetRel: string;
  if (newTitleOrPath.includes('/') || newTitleOrPath.endsWith('.md')) {
    const normalized = normalizeRelPath(newTitleOrPath);
    targetRel = normalized.endsWith('.md') ? normalized : `${normalized}.md`;
  } else {
    const dir = path.dirname(oldRel);
    const safeName = `${sanitizeFileName(newTitleOrPath)}.md`;
    targetRel = normalizeRelPath(dir === '.' ? safeName : `${dir}/${safeName}`);
  }

  const newFull = resolveSafeSubPath(root, targetRel);
  fs.mkdirSync(path.dirname(newFull), { recursive: true });
  if (newFull !== oldFull && fs.existsSync(newFull)) {
    throw new Error('目标路径已存在同名笔记');
  }

  const newTitle = path.basename(targetRel, '.md');
  const now = new Date().toISOString();
  const updatedRaw =
    serializeFrontmatter({
      title: newTitle,
      tags: parsed.tags,
      pinned: parsed.pinned,
      createdAt: parsed.createdAt || now,
      updatedAt: now,
      extra: parsed.frontmatter,
    }) + parsed.body;

  writeFileAtomicSync(newFull, updatedRaw);
  if (newFull !== oldFull) {
    fs.unlinkSync(oldFull);
    getDb().run('DELETE FROM notes_index WHERE path = ?', [oldRel], true);
  }
  return upsertNoteIndexRecord(targetRel, newFull, updatedRaw);
}

/** Move without changing the note's title, content, frontmatter or filename. */
export function moveNoteToFolder(root: string, relPath: string, folder: string) {
  const oldRel = normalizeRelPath(relPath);
  const oldFull = resolveSafeSubPath(root, oldRel, { requireChild: true });
  if (!oldRel.toLowerCase().endsWith('.md') || !fs.existsSync(oldFull) || !fs.lstatSync(oldFull).isFile()) {
    throw new Error('笔记不存在');
  }
  const destination = resolveKnowledgeFolder(root, folder);
  const newFull = resolveSafeSubPath(root, path.relative(root, path.join(destination, path.basename(oldFull))), { requireChild: true });
  const newRel = normalizeRelPath(path.relative(root, newFull));
  if (newFull === oldFull) return readNoteDetailFromDisk(root, oldRel);
  if (fs.existsSync(newFull)) throw new Error('目标文件夹已存在同名笔记');
  const raw = fs.readFileSync(oldFull, 'utf-8');
  const db = getDb();
  fs.renameSync(oldFull, newFull);
  try {
    return db.transaction(() => {
      const saved = upsertNoteIndexRecord(newRel, newFull, raw);
      db.run('DELETE FROM notes_index WHERE path = ?', [oldRel]);
      db.run('UPDATE todos SET linked_note_path = ? WHERE linked_note_path = ?', [newRel, oldRel]);
      return saved;
    });
  } catch (err) {
    fs.renameSync(newFull, oldFull);
    throw err;
  }
}

export function renameNoteFolder(root: string, folder: string, name: string): string {
  return renameKnowledgeFolder(root, folder, name, (oldFolder, newFolder) => {
    const db = getDb();
    const prefix = `${oldFolder}/`;
    const newPrefix = `${newFolder}/`;
    db.transaction(() => {
      // Exact path-segment matching (not LIKE, so % and _ cannot match siblings).
      db.run(`UPDATE notes_index SET path = ? || substr(path, length(?) + 1),
        folder = ? || substr(folder, length(?) + 1)
        WHERE substr(path, 1, length(?)) = ?`,
      [newPrefix, prefix, newFolder, oldFolder, prefix, prefix]);
      db.run(`UPDATE todos SET linked_note_path = ? || substr(linked_note_path, length(?) + 1)
        WHERE substr(linked_note_path, 1, length(?)) = ?`, [newPrefix, prefix, prefix, prefix]);
    });
  });
}

export function registerNotesIpc(getWorkspacePath: () => string): void {
  const notesRoot = () => path.join(getWorkspacePath(), 'notes');
  const assetsRoot = () => path.join(getWorkspacePath(), 'assets');

  function upsertNoteIndex(relPath: string, fullPath: string, raw: string) {
    return upsertNoteIndexRecord(relPath, fullPath, raw);
  }

  ipcMain.handle('notes:list', () => {
    const rows = getDb().all<RawNoteRow>(
      'SELECT * FROM notes_index ORDER BY pinned DESC, updated_at DESC'
    );
    return rows.map(hydrateNoteMeta);
  });

  ipcMain.handle('notes:listFolders', () => listKnowledgeFolders(notesRoot()));
  ipcMain.handle('notes:createFolder', (_e, folderPath: string) => createKnowledgeFolder(notesRoot(), folderPath));
  ipcMain.handle('notes:renameFolder', (_e, folder: string, name: string) => renameNoteFolder(notesRoot(), folder, name));
  ipcMain.handle('notes:deleteFolder', (_e, folderPath: string) => deleteKnowledgeFolder(notesRoot(), folderPath));
  ipcMain.handle('notes:move', (_e, relPath: string, folder: string) => moveNoteToFolder(notesRoot(), relPath, folder));

  ipcMain.handle('notes:get', (_e, relPath: string) => {
    return readNoteDetailFromDisk(notesRoot(), relPath);
  });

  ipcMain.handle(
    'notes:create',
    (
      _e,
      payload: {
        folder?: string;
        title: string;
        tags?: string[];
        content: string;
      }
    ) => {
      const root = notesRoot();
      const folder = normalizeRelPath(payload.folder || '');
      const dir = folder ? resolveSafeSubPath(root, folder) : root;
      fs.mkdirSync(dir, { recursive: true });

      const baseName = sanitizeFileName(payload.title || '新建笔记');
      let fileName = `${baseName}.md`;
      let counter = 1;
      while (fs.existsSync(path.join(dir, fileName))) {
        fileName = `${baseName}-${counter++}.md`;
      }
      const fullPath = path.join(dir, fileName);
      const relPath = normalizeRelPath(path.relative(root, fullPath));
      const now = new Date().toISOString();
      const raw =
        serializeFrontmatter({
          title: payload.title.trim() || baseName,
          tags: payload.tags || [],
          pinned: false,
          createdAt: now,
          updatedAt: now,
        }) + (payload.content || '');
      writeFileAtomicSync(fullPath, raw);
      return upsertNoteIndex(relPath, fullPath, raw);
    }
  );

  ipcMain.handle(
    'notes:save',
    (
      _e,
      payload: {
        path: string;
        title?: string;
        tags?: string[];
        pinned?: boolean;
        content: string;
        baseHash?: string;
        forceOverwrite?: boolean;
        saveAsConflictCopy?: boolean;
      }
    ) => {
      return saveNoteWithConflictCheck(notesRoot(), payload);
    }
  );

  ipcMain.handle('notes:rename', (_e, oldPath: string, newTitleOrPath: string) => {
    return renameNoteFile(notesRoot(), oldPath, newTitleOrPath);
  });

  ipcMain.handle('notes:remove', (_e, relPath: string) => {
    const cleanRel = normalizeRelPath(relPath);
    const full = resolveSafeSubPath(notesRoot(), cleanRel);
    if (fs.existsSync(full)) fs.unlinkSync(full);
    getDb().run('DELETE FROM notes_index WHERE path = ?', [cleanRel], true);
  });

  ipcMain.handle('notes:getBacklinks', (_e, notePath: string, title: string) => {
    const db = getDb();
    const rows = db.all<RawNoteRow>('SELECT path, title, links_json, excerpt FROM notes_index WHERE path != ?', [
      normalizeRelPath(notePath),
    ]);
    const cleanTitle = title.trim().toLowerCase();
    const cleanBase = path.basename(notePath, '.md').toLowerCase();
    const cleanRelNoExt = normalizeRelPath(notePath).replace(/\.md$/i, '').toLowerCase();

    const matches = [];
    for (const row of rows) {
      let links: string[] = [];
      try {
        links = JSON.parse(row.links_json || '[]');
      } catch {
        continue;
      }
      const hit = links.some((l) => {
        const norm = l.trim().toLowerCase().replace(/\.md$/i, '');
        return norm === cleanTitle || norm === cleanBase || norm === cleanRelNoExt;
      });
      if (hit) {
        matches.push({
          sourcePath: row.path,
          sourceTitle: row.title,
          snippet: row.excerpt,
        });
      }
    }
    return matches;
  });

  ipcMain.handle('notes:saveAsset', (_e, payload: { filename: string; base64: string }) => {
    const dir = assetsRoot();
    fs.mkdirSync(dir, { recursive: true });
    const rawExt = (path.extname(payload.filename || '.png') || '.png').toLowerCase();
    const ALLOWED_ASSET_EXTS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp']);
    const ext = ALLOWED_ASSET_EXTS.has(rawExt) ? rawExt : '.png';
    const safeStem = sanitizeFileName(path.basename(payload.filename || 'image', rawExt));
    const uniqueName = `${Date.now()}-${safeStem}${ext}`;
    const fullPath = path.join(dir, uniqueName);
    const cleaned = String(payload.base64 || '').replace(/^data:[^;]+;base64,/, '');
    writeFileAtomicSync(fullPath, Buffer.from(cleaned, 'base64'));
    return {
      relativePath: `assets/${uniqueName}`,
      assetUrl: `workbench-asset://assets/${encodeURIComponent(uniqueName)}`,
    };
  });
}
