import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { normalizeRelPath, resolveSafeSubPath, sanitizeFileName } from '../workspace';

/** Folder paths are always relative to the kind's own workspace directory. */
export function normalizeFolderPath(raw: string, allowRoot = false): string {
  if (typeof raw !== 'string') throw new Error('文件夹路径无效');
  const value = raw.trim().replace(/\\/g, '/');
  if (!value && allowRoot) return '';
  if (!value || value.startsWith('/') || /^[a-z]:/i.test(value)) throw new Error('文件夹路径无效');
  const parts = value.split('/');
  if (parts.some((p) => !p.trim() || p.trim() === '.' || p.trim() === '..')) {
    throw new Error('文件夹路径无效');
  }
  return parts.join('/');
}

export function listKnowledgeFolders(root: string): string[] {
  const folders: string[] = [];
  const walk = (dir: string) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.') || !entry.isDirectory()) continue;
      const full = path.join(dir, entry.name);
      folders.push(normalizeRelPath(path.relative(root, full)));
      walk(full);
    }
  };
  walk(root);
  return folders.sort((a, b) => a.localeCompare(b, 'zh-CN'));
}

export function createKnowledgeFolder(root: string, raw: string): string {
  const relative = normalizeFolderPath(raw)
    .split('/')
    .map((part) => sanitizeFileName(part.trim()))
    .join('/');
  // Reserved UI filter identifier, not a real user folder.
  if (relative === '__ALL__') throw new Error('该名称为保留名称');
  const full = resolveSafeSubPath(root, relative, { requireChild: true });
  fs.mkdirSync(full, { recursive: true });
  return relative;
}

export function resolveKnowledgeFolder(root: string, folder: string): string {
  const relative = normalizeFolderPath(folder, true);
  const full = resolveSafeSubPath(root, relative);
  if (!fs.existsSync(full) || !fs.lstatSync(full).isDirectory()) {
    throw new Error('目标文件夹不存在');
  }
  return full;
}

const OS_JUNK_FILES = new Set(['.DS_Store', 'Thumbs.db', 'desktop.ini']);

/** Deliberately use non-recursive removal, including when contents are unknown to DeskSill. */
export function deleteKnowledgeFolder(root: string, folder: string): void {
  const relative = normalizeFolderPath(folder);
  const full = resolveSafeSubPath(root, relative, { requireChild: true });
  if (!fs.existsSync(full) || !fs.lstatSync(full).isDirectory()) throw new Error('文件夹不存在');
  const entries = fs.readdirSync(full);
  const nonJunk = entries.filter((name) => !OS_JUNK_FILES.has(name));
  if (nonJunk.length > 0) throw new Error('文件夹非空，请先移动或删除其中的文档及子文件夹');
  for (const name of entries) {
    const entryPath = path.join(full, name);
    if (fs.lstatSync(entryPath).isFile()) {
      fs.unlinkSync(entryPath);
    } else {
      throw new Error('文件夹非空，请先移动或删除其中的文档及子文件夹');
    }
  }
  fs.rmdirSync(full);
}

export function folderOfRelativePath(relative: string): string {
  const dir = path.posix.dirname(normalizeRelPath(relative));
  return dir === '.' ? '' : dir;
}

/** Rename the directory and its dependent indexes together. No merging/overwriting. */
export function renameKnowledgeFolder(
  root: string, folder: string, newName: string,
  updateIndexes: (oldFolder: string, newFolder: string) => void,
): string {
  const oldFolder = normalizeFolderPath(folder);
  const oldFull = resolveKnowledgeFolder(root, oldFolder);
  const name = typeof newName === 'string' ? newName.trim() : '';
  if (!name || sanitizeFileName(name) !== name || name === '.' || name === '..') {
    throw new Error('请输入有效的文件夹名称（不能包含路径分隔符或非法字符）');
  }
  const parent = folderOfRelativePath(oldFolder);
  const newFolder = parent ? `${parent}/${name}` : name;
  if (newFolder === '__ALL__') throw new Error('该名称为保留名称');
  if (newFolder === oldFolder) return oldFolder;
  const newFull = resolveSafeSubPath(root, newFolder, { requireChild: true });
  let existing: fs.Stats | undefined;
  try { existing = fs.lstatSync(newFull); } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
  }
  // Case-only renames on case-insensitive filesystems need an intermediate name.
  const sameDirectory = Boolean(existing?.isDirectory() &&
    fs.realpathSync(newFull) === fs.realpathSync(oldFull) &&
    !fs.readdirSync(path.dirname(oldFull)).includes(name));
  if (existing && !sameDirectory) throw new Error('目标已存在同名文件夹或文件');
  const rename = (from: string, to: string) => {
    if (!sameDirectory) { fs.renameSync(from, to); return; }
    const temporary = path.join(path.dirname(from), `.rename-${crypto.randomUUID()}`);
    fs.renameSync(from, temporary);
    try { fs.renameSync(temporary, to); }
    catch (err) { fs.renameSync(temporary, from); throw err; }
  };
  rename(oldFull, newFull);
  try { updateIndexes(oldFolder, newFolder); }
  catch (err) { rename(newFull, oldFull); throw err; }
  return newFolder;
}
