import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import JSZip from 'jszip';
import { closeDatabase, getDb, initDatabase } from './db/database';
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

function pathExistsOrSymlink(p: string): boolean {
  try {
    fs.lstatSync(p);
    return true;
  } catch {
    return false;
  }
}

function isSubPathContained(base: string, target: string, requireChild: boolean): boolean {
  const isWin = process.platform === 'win32';
  const cmpBase = isWin ? base.toLowerCase() : base;
  const cmpTarget = isWin ? target.toLowerCase() : target;
  const baseWithSep = cmpBase.endsWith(path.sep) ? cmpBase : cmpBase + path.sep;
  if (cmpTarget === cmpBase) {
    return !requireChild;
  }
  return cmpTarget.startsWith(baseWithSep);
}

export function resolveSafeSubPath(
  baseDir: string,
  relPath: string,
  options?: { requireChild?: boolean }
): string {
  const requireChild = Boolean(options?.requireChild);
  const normalizedBase = path.resolve(baseDir);
  const resolved = path.resolve(normalizedBase, relPath);
  if (!isSubPathContained(normalizedBase, resolved, requireChild)) {
    throw new Error(`Unsafe path detected: ${relPath}`);
  }

  if (fs.existsSync(normalizedBase)) {
    let realBase: string;
    try {
      realBase = fs.realpathSync(normalizedBase);
    } catch {
      realBase = normalizedBase;
    }

    let probe = resolved;
    const trailingSegments: string[] = [];
    while (!pathExistsOrSymlink(probe)) {
      const parent = path.dirname(probe);
      if (parent === probe) break;
      trailingSegments.unshift(path.basename(probe));
      probe = parent;
    }

    let realTarget: string;
    if (pathExistsOrSymlink(probe)) {
      try {
        const realAncestor = fs.realpathSync(probe);
        realTarget =
          trailingSegments.length > 0
            ? path.resolve(realAncestor, ...trailingSegments)
            : realAncestor;
      } catch {
        // Handle dangling symlink explicitly so it cannot escape baseDir
        try {
          const lst = fs.lstatSync(probe);
          if (lst.isSymbolicLink()) {
            const linkTarget = fs.readlinkSync(probe);
            let parentReal = path.dirname(probe);
            try {
              parentReal = fs.realpathSync(parentReal);
            } catch {
              // fallback to lexical parent
            }
            const resolvedLink = path.resolve(parentReal, linkTarget);
            realTarget =
              trailingSegments.length > 0
                ? path.resolve(resolvedLink, ...trailingSegments)
                : resolvedLink;
          } else {
            realTarget = resolved;
          }
        } catch {
          realTarget = resolved;
        }
      }
    } else {
      realTarget = resolved;
    }

    if (!isSubPathContained(realBase, realTarget, requireChild)) {
      throw new Error(`Unsafe symlink path detected: ${relPath}`);
    }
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

  let indexedNotes = 0;
  let indexedDiagrams = 0;

  db.transaction(() => {
    db.run('DELETE FROM notes_index');
    for (const full of mdFiles) {
      try {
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
        indexedNotes++;
      } catch (err) {
        console.warn('[workspace] Failed to index note file, skipping:', full, err);
      }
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
        indexedDiagrams++;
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
        indexedDiagrams++;
      } catch {
        // skip corrupted json
      }
    }
  });

  return { notes: indexedNotes, diagrams: indexedDiagrams };
}

export function initializeWorkspaceData(workspacePath: string): void {
  ensureWorkspaceDirs(workspacePath);
  const db = getDb();
  seedWorkspaceIfEmpty(workspacePath, db);
  reindexWorkspace(workspacePath);
}

const ALREADY_COMPRESSED_EXTS = new Set([
  '.mp4',
  '.webm',
  '.mov',
  '.mkv',
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  '.mp3',
  '.m4a',
  '.ogg',
  '.aac',
  '.zip',
  '.gz',
  '.7z',
]);

function createLazyFileStream(filePath: string): Readable {
  let inner: fs.ReadStream | null = null;
  let started = false;
  return new Readable({
    read() {
      if (started) {
        inner?.resume();
        return;
      }
      started = true;
      inner = fs.createReadStream(filePath);
      inner.on('data', (chunk) => {
        if (!this.push(chunk)) {
          inner?.pause();
        }
      });
      inner.on('end', () => {
        this.push(null);
      });
      inner.on('error', (err) => {
        this.destroy(err);
      });
    },
    destroy(err, callback) {
      if (inner) {
        inner.destroy();
        inner = null;
      }
      callback(err);
    },
  });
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
      if (entry.name.endsWith('.tmp') || entry.name.startsWith('.workbench-restore-tmp-')) continue;
      if (entry.isSymbolicLink()) continue;
      const full = path.join(absDir, entry.name);
      const zipPath = zipPrefix ? `${zipPrefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        zip.folder(zipPath);
        addDir(full, zipPath);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        const isCompressed = ALREADY_COMPRESSED_EXTS.has(ext);
        zip.file(zipPath, createLazyFileStream(full), {
          compression: isCompressed ? 'STORE' : 'DEFLATE',
          compressionOptions: isCompressed ? undefined : { level: 6 },
        });
        fileCount++;
      }
    }
  }

  addDir(workspacePath, '');
  fs.mkdirSync(path.dirname(targetZipPath), { recursive: true });
  const tmpZipPath = `${targetZipPath}.tmp-${process.pid}-${Date.now()}`;
  try {
    await pipeline(
      zip.generateNodeStream({ type: 'nodebuffer', streamFiles: true }),
      fs.createWriteStream(tmpZipPath)
    );
    fs.renameSync(tmpZipPath, targetZipPath);
  } catch (err) {
    try {
      fs.rmSync(tmpZipPath, { force: true });
    } catch {
      // ignore temp cleanup failure
    }
    throw err;
  }
  return { fileCount, sizeBytes: fs.statSync(targetZipPath).size };
}

const WORKSPACE_MANAGED_DIRS = [
  '.workbench',
  'notes',
  'mindmaps',
  'flowcharts',
  'assets',
  'plugins',
  'wallpapers',
  'sounds',
] as const;

function copyDirRecursive(srcDir: string, destDir: string): void {
  fs.mkdirSync(destDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const src = path.join(srcDir, entry.name);
    const dst = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(src, dst);
    } else {
      fs.copyFileSync(src, dst);
    }
  }
}

let isRestoringWorkspace = false;

function formatLocalDateStamp(d: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`;
}

function hasUnsafeZipPath(rawName: string): boolean {
  const normalized = rawName.replace(/\\/g, '/');
  if (!normalized) return false;
  if (normalized.includes('\0') || normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized)) {
    return true;
  }
  return normalized.split('/').some((seg) => seg === '..');
}

export const DEFAULT_MAX_RESTORE_ZIP_BYTES = 4 * 1024 * 1024 * 1024;
export const DEFAULT_MAX_RESTORE_ENTRIES = 20_000;
export const DEFAULT_MAX_RESTORE_SINGLE_FILE_BYTES = 1024 * 1024 * 1024;
export const DEFAULT_MAX_RESTORE_TOTAL_BYTES = 4 * 1024 * 1024 * 1024;

function assertSafeRawZipHeaders(
  zipBuf: Buffer,
  maxSingleFileBytes = DEFAULT_MAX_RESTORE_SINGLE_FILE_BYTES
): void {
  // Locate End of Central Directory (PK\x05\x06) to avoid false-positive signature matches inside compressed payloads
  let eocdOffset = -1;
  const minEocd = Math.max(0, zipBuf.length - 65557);
  for (let i = zipBuf.length - 22; i >= minEocd; i--) {
    if (
      zipBuf[i] === 0x50 &&
      zipBuf[i + 1] === 0x4b &&
      zipBuf[i + 2] === 0x05 &&
      zipBuf[i + 3] === 0x06
    ) {
      const commentLen = zipBuf.readUInt16LE(i + 20);
      if (i + 22 + commentLen === zipBuf.length) {
        eocdOffset = i;
        break;
      }
    }
  }

  let verifiedViaCentralDir = false;
  if (eocdOffset >= 0) {
    const cdSize = zipBuf.readUInt32LE(eocdOffset + 12);
    const cdOffset = zipBuf.readUInt32LE(eocdOffset + 16);
    if (
      cdOffset !== 0xffffffff &&
      cdSize !== 0xffffffff &&
      cdOffset + cdSize <= zipBuf.length
    ) {
      let offset = cdOffset;
      const cdEnd = cdOffset + cdSize;
      while (offset + 46 <= cdEnd) {
        if (
          zipBuf[offset] !== 0x50 ||
          zipBuf[offset + 1] !== 0x4b ||
          zipBuf[offset + 2] !== 0x01 ||
          zipBuf[offset + 3] !== 0x02
        ) {
          break;
        }
        verifiedViaCentralDir = true;
        const uncompressedSize = zipBuf.readUInt32LE(offset + 24);
        if (uncompressedSize !== 0xffffffff && uncompressedSize > maxSingleFileBytes) {
          throw new Error('备份包解压体积超过安全上限，疑似异常压缩包');
        }
        const nameLen = zipBuf.readUInt16LE(offset + 28);
        const extraLen = zipBuf.readUInt16LE(offset + 30);
        const commentLen = zipBuf.readUInt16LE(offset + 32);
        const localHeaderOffset = zipBuf.readUInt32LE(offset + 42);

        if (nameLen > 0 && offset + 46 + nameLen <= cdEnd) {
          const cdName = zipBuf
            .subarray(offset + 46, offset + 46 + nameLen)
            .toString('utf-8')
            .replace(/\\/g, '/');
          if (hasUnsafeZipPath(cdName)) {
            throw new Error(`备份包包含非法路径：${cdName}`);
          }
        }

        // Also validate the referenced Local File Header (PK\x03\x04)
        if (
          localHeaderOffset + 30 <= zipBuf.length &&
          zipBuf[localHeaderOffset] === 0x50 &&
          zipBuf[localHeaderOffset + 1] === 0x4b &&
          zipBuf[localHeaderOffset + 2] === 0x03 &&
          zipBuf[localHeaderOffset + 3] === 0x04
        ) {
          const lfNameLen = zipBuf.readUInt16LE(localHeaderOffset + 26);
          if (lfNameLen > 0 && localHeaderOffset + 30 + lfNameLen <= zipBuf.length) {
            const lfName = zipBuf
              .subarray(localHeaderOffset + 30, localHeaderOffset + 30 + lfNameLen)
              .toString('utf-8')
              .replace(/\\/g, '/');
            if (hasUnsafeZipPath(lfName)) {
              throw new Error(`备份包包含非法路径：${lfName}`);
            }
          }
        }

        offset += 46 + nameLen + extraLen + commentLen;
      }
    }
  }

  // Fallback: walk local file headers sequentially from offset 0 (e.g., ZIP64 or non-standard EOCD)
  if (!verifiedViaCentralDir) {
    let pos = 0;
    const VALID_METHODS = new Set([0, 8, 9, 12, 14]);
    while (pos + 30 <= zipBuf.length) {
      if (
        zipBuf[pos] !== 0x50 ||
        zipBuf[pos + 1] !== 0x4b ||
        zipBuf[pos + 2] !== 0x03 ||
        zipBuf[pos + 3] !== 0x04
      ) {
        break;
      }
      const version = zipBuf.readUInt16LE(pos + 4);
      const flags = zipBuf.readUInt16LE(pos + 6);
      const method = zipBuf.readUInt16LE(pos + 8);
      const compSize = zipBuf.readUInt32LE(pos + 18);
      const nameLen = zipBuf.readUInt16LE(pos + 26);
      const extraLen = zipBuf.readUInt16LE(pos + 28);
      if (version > 63 || !VALID_METHODS.has(method) || nameLen === 0 || pos + 30 + nameLen > zipBuf.length) {
        break;
      }
      const rawEntryName = zipBuf
        .subarray(pos + 30, pos + 30 + nameLen)
        .toString('utf-8')
        .replace(/\\/g, '/');
      if (hasUnsafeZipPath(rawEntryName)) {
        throw new Error(`备份包包含非法路径：${rawEntryName}`);
      }
      if ((flags & 0x08) !== 0) {
        throw new Error('备份包格式异常：缺少有效的中央目录校验信息');
      }
      if (compSize === 0xffffffff) {
        break;
      }
      pos += 30 + nameLen + extraLen + compSize;
    }
  }
}

function makeRestoreTempDir(workspacePath: string, suffix: string): string {
  try {
    fs.mkdirSync(workspacePath, { recursive: true });
    return fs.mkdtempSync(path.join(workspacePath, `.workbench-restore-tmp-${suffix}-`));
  } catch {
    return fs.mkdtempSync(path.join(os.tmpdir(), `desksill-restore-${suffix}-`));
  }
}

function moveDirSafe(srcDir: string, destDir: string): void {
  try {
    fs.renameSync(srcDir, destDir);
  } catch {
    copyDirRecursive(srcDir, destDir);
    fs.rmSync(srcDir, { recursive: true, force: true });
  }
}

export async function restoreWorkspaceZip(
  workspacePath: string,
  zipFilePath: string,
  options?: {
    preBackupDir?: string;
    maxZipBytes?: number;
    maxEntries?: number;
    maxSingleFileBytes?: number;
    maxTotalBytes?: number;
  }
): Promise<{
  ok: true;
  restoredFiles: number;
  preBackupPath: string;
  notes: number;
  diagrams: number;
}> {
  if (isRestoringWorkspace) {
    throw new Error('正在执行工作区恢复，请等待当前恢复完成');
  }
  isRestoringWorkspace = true;

  const maxZipBytes = options?.maxZipBytes ?? DEFAULT_MAX_RESTORE_ZIP_BYTES;
  const maxEntries = options?.maxEntries ?? DEFAULT_MAX_RESTORE_ENTRIES;
  const maxSingleFileBytes = options?.maxSingleFileBytes ?? DEFAULT_MAX_RESTORE_SINGLE_FILE_BYTES;
  const maxTotalBytes = options?.maxTotalBytes ?? DEFAULT_MAX_RESTORE_TOTAL_BYTES;

  try {
    if (!fs.existsSync(zipFilePath)) {
      throw new Error('备份文件不存在');
    }
    const zipStat = fs.statSync(zipFilePath);
    if (!zipStat.isFile() || zipStat.size < 22) {
      throw new Error('所选文件不是有效的 ZIP 压缩包');
    }
    if (zipStat.size > maxZipBytes) {
      throw new Error('备份包体积超过安全上限');
    }
    const zipBuf = fs.readFileSync(zipFilePath);
    if (zipBuf.length < 22 || zipBuf[0] !== 0x50 || zipBuf[1] !== 0x4b) {
      throw new Error('所选文件不是有效的 ZIP 压缩包');
    }

    // Validate Central Directory & Local File Headers before JSZip normalization
    assertSafeRawZipHeaders(zipBuf, maxSingleFileBytes);

    const zip = await JSZip.loadAsync(zipBuf);
    const rawNames = Object.keys(zip.files).filter((name) => {
      const clean = name.replace(/\\/g, '/');
      return (
        !clean.startsWith('__MACOSX/') &&
        !clean.endsWith('.tmp') &&
        !clean.includes('.workbench-restore-tmp-')
      );
    });

    // Detect optional single top-level wrapper folder (e.g., "PersonalWorkbench/")
    let stripPrefix = '';
    const topSegments = new Set(
      rawNames
        .map((n) => n.replace(/\\/g, '/').replace(/^\/+/, '').split('/')[0])
        .filter(Boolean)
    );
    if (topSegments.size === 1) {
      const onlyTop = Array.from(topSegments)[0];
      if (!WORKSPACE_MANAGED_DIRS.includes(onlyTop as (typeof WORKSPACE_MANAGED_DIRS)[number])) {
        stripPrefix = `${onlyTop}/`;
      }
    }

    const normalizedEntries: Array<{ relPath: string; zipName: string; directory: boolean }> = [];
    let hasRecognizedMarker = false;
    for (const zipName of rawNames) {
      const entry = zip.files[zipName];
      let rel = zipName.replace(/\\/g, '/').replace(/^\/+/, '');
      if (stripPrefix && rel.startsWith(stripPrefix)) {
        rel = rel.slice(stripPrefix.length);
      }
      rel = rel.replace(/\/+$/, '');
      if (!rel) continue;
      if (hasUnsafeZipPath(rel)) {
        throw new Error(`备份包包含非法路径：${rel}`);
      }
      const firstSeg = rel.split('/')[0];
      if (!entry.dir && WORKSPACE_MANAGED_DIRS.includes(firstSeg as (typeof WORKSPACE_MANAGED_DIRS)[number])) {
        hasRecognizedMarker = true;
      }
      normalizedEntries.push({ relPath: rel, zipName, directory: entry.dir });
    }

    if (!hasRecognizedMarker || normalizedEntries.length === 0) {
      throw new Error('该 ZIP 不是有效的 DeskSill 工作区备份包');
    }
    if (normalizedEntries.length > maxEntries) {
      throw new Error('备份包文件数量超过安全上限');
    }

    // Stage extraction inside workspace (same volume) first so entire ZIP is validated before touching live data
    const stamp = formatLocalDateStamp();
    const stagingDir = makeRestoreTempDir(workspacePath, 'stage');
    const preBackupDir =
      options?.preBackupDir ?? path.join(path.dirname(workspacePath), 'DeskSill-恢复前备份');
    const preBackupPath = path.join(preBackupDir, `恢复前自动备份-${stamp}.zip`);

    let restoredFiles = 0;
    let totalExtractedBytes = 0;
    try {
      for (const item of normalizedEntries) {
        const dest = resolveSafeSubPath(stagingDir, item.relPath, { requireChild: true });
        if (item.directory) {
          fs.mkdirSync(dest, { recursive: true });
          continue;
        }
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        let entryBytes = 0;
        const byteLimitTransform = new Transform({
          transform(chunk, _enc, cb) {
            const len = Buffer.isBuffer(chunk) ? chunk.length : Buffer.byteLength(chunk);
            entryBytes += len;
            totalExtractedBytes += len;
            if (entryBytes > maxSingleFileBytes || totalExtractedBytes > maxTotalBytes) {
              cb(new Error('备份包解压体积超过安全上限，疑似异常压缩包'));
              return;
            }
            cb(null, chunk);
          },
        });
        await pipeline(
          zip.files[item.zipName].nodeStream('nodebuffer'),
          byteLimitTransform,
          fs.createWriteStream(dest)
        );
        restoredFiles++;
      }

      // Create automatic safety backup of current workspace before swapping
      await exportWorkspaceZip(workspacePath, preBackupPath);

      // Release SQLite handle before replacing .workbench/workbench.sqlite
      closeDatabase();

      // Swap managed directories safely on same volume
      const rollbackDir = makeRestoreTempDir(workspacePath, 'rollback');
      let rollbackCleanupAllowed = false;
      try {
        for (const dirName of WORKSPACE_MANAGED_DIRS) {
          const liveDir = path.join(workspacePath, dirName);
          const backupLiveDir = path.join(rollbackDir, dirName);
          if (fs.existsSync(liveDir)) {
            moveDirSafe(liveDir, backupLiveDir);
          }
          const stagedSub = path.join(stagingDir, dirName);
          if (fs.existsSync(stagedSub)) {
            moveDirSafe(stagedSub, liveDir);
          }
        }

        ensureWorkspaceDirs(workspacePath);
        await initDatabase(workspacePath);
        const indexed = reindexWorkspace(workspacePath);
        rollbackCleanupAllowed = true;
        return {
          ok: true,
          restoredFiles,
          preBackupPath,
          notes: indexed.notes,
          diagrams: indexed.diagrams,
        };
      } catch (swapErr) {
        // Roll back to pre-restore state on any failure; keep rollbackDir until rollback succeeds
        try {
          closeDatabase();
        } catch {
          // ignore
        }
        try {
          for (const dirName of WORKSPACE_MANAGED_DIRS) {
            const liveDir = path.join(workspacePath, dirName);
            const backupLiveDir = path.join(rollbackDir, dirName);
            if (fs.existsSync(liveDir)) {
              fs.rmSync(liveDir, { recursive: true, force: true });
            }
            if (fs.existsSync(backupLiveDir)) {
              moveDirSafe(backupLiveDir, liveDir);
            }
          }
          ensureWorkspaceDirs(workspacePath);
          await initDatabase(workspacePath);
          reindexWorkspace(workspacePath);
          rollbackCleanupAllowed = true;
        } catch (rollbackErr) {
          console.error('[workspace] Rollback after failed restore encountered error:', rollbackErr);
        }
        throw swapErr;
      } finally {
        if (rollbackCleanupAllowed) {
          try {
            fs.rmSync(rollbackDir, { recursive: true, force: true });
          } catch {
            // ignore rollback dir cleanup failure
          }
        }
      }
    } finally {
      try {
        fs.rmSync(stagingDir, { recursive: true, force: true });
      } catch {
        // ignore staging dir cleanup failure
      }
    }
  } finally {
    isRestoringWorkspace = false;
  }
}
