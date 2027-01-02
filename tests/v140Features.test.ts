import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import { afterEach, describe, expect, it } from 'vitest';
import { closeDatabase, getDb, initDatabase } from '../electron/db/database';
import { readNoteDetailFromDisk, renameNoteFile, saveNoteWithConflictCheck } from '../electron/ipc/notes.ipc';
import {
  buildCatalogMirrorUrls,
  fetchOfficialPluginCatalog,
  installOfficialCatalogPlugin,
  parseOfficialPluginCatalog,
} from '../electron/plugins/pluginCatalog';
import {
  listInstalledPlugins,
  pluginKvGet,
  pluginKvSet,
  uninstallPlugin,
} from '../electron/plugins/pluginManager';
import {
  ensureWorkspaceDirs,
  exportWorkspaceZip,
  reindexWorkspace,
  restoreWorkspaceZip,
} from '../electron/workspace';

const tempDirs: string[] = [];

function makeTempDir(prefix = 'desksill-v140-'): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  closeDatabase();
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('v1.4.0 official plugin catalog & safe uninstall', () => {
  it('builds prioritized China mirror URLs and parses valid registry payloads safely', () => {
    const urls = buildCatalogMirrorUrls('registry.json', 'registry');
    expect(urls.length).toBeGreaterThanOrEqual(5);
    expect(urls[0].url).toContain('fastly.jsdelivr.net');
    expect(urls[urls.length - 1].url).toContain('raw.githubusercontent.com');

    const parsed = parseOfficialPluginCatalog({
      plugins: [
        {
          id: 'vocab-notebook',
          name: '生词本',
          version: '2.2.0',
          description: '背词工具',
          zipPath: 'dist/vocab-notebook.zip',
          permissions: ['storage', 'toast', 'openExternal', 'hack:bad'],
          sha256: 'a'.repeat(64),
        },
        {
          id: '../evil',
          name: 'Bad',
          version: '1.0.0',
          zipPath: '../evil.zip',
        },
      ],
    });
    expect(parsed).toHaveLength(1);
    expect(parsed[0].id).toBe('vocab-notebook');
    expect(parsed[0].permissions).toEqual(['storage', 'toast', 'openExternal']);
  });

  it('fetches local official plugin catalog, installs with SHA-256 verification, upgrades preserving KV, and rejects tampered SHA-256', async () => {
    const officialRepoDir = path.resolve('e:/Antigravity/DeskSill-Plugins');
    if (!fs.existsSync(path.join(officialRepoDir, 'registry.json'))) {
      return;
    }

    const ws = makeTempDir();
    await initDatabase(ws);
    ensureWorkspaceDirs(ws);

    const catalog = await fetchOfficialPluginCatalog({ localCatalogDir: officialRepoDir });
    expect(catalog.ok).toBe(true);
    expect(catalog.plugins.length).toBe(6);
    expect(catalog.plugins.some((p) => p.id === 'ebbinghaus-flashcards')).toBe(true);
    expect(catalog.plugins.some((p) => p.id === 'daily-micro-habits')).toBe(true);

    const vocab = catalog.plugins.find((p) => p.id === 'vocab-notebook')!;
    expect(vocab).toBeTruthy();

    // Tampered SHA-256 must be rejected
    const badInstall = await installOfficialCatalogPlugin(
      ws,
      { id: vocab.id, zipPath: vocab.zipPath, sha256: '0'.repeat(64) },
      { localCatalogDir: officialRepoDir }
    );
    expect(badInstall.ok).toBe(false);

    // Valid install succeeds
    const goodInstall = await installOfficialCatalogPlugin(
      ws,
      { id: vocab.id, zipPath: vocab.zipPath, sha256: vocab.sha256 },
      { localCatalogDir: officialRepoDir }
    );
    expect(goodInstall.ok).toBe(true);
    expect(listInstalledPlugins(ws, []).some((p) => p.manifest.id === 'vocab-notebook')).toBe(true);

    // Persist KV data, re-install (upgrade), and ensure KV data is 100% preserved
    pluginKvSet('vocab-notebook', 'v2_progress', { serendipity: { s: 4, d: 999999 } });
    const upgradeInstall = await installOfficialCatalogPlugin(
      ws,
      { id: vocab.id, zipPath: vocab.zipPath, sha256: vocab.sha256 },
      { localCatalogDir: officialRepoDir }
    );
    expect(upgradeInstall.ok).toBe(true);
    expect(pluginKvGet('vocab-notebook', 'v2_progress')).toEqual({
      serendipity: { s: 4, d: 999999 },
    });

    // Safe uninstall preserves KV by default; purgeData clears it
    uninstallPlugin(ws, 'vocab-notebook', { purgeData: false });
    expect(pluginKvGet('vocab-notebook', 'v2_progress')).toEqual({
      serendipity: { s: 4, d: 999999 },
    });
    uninstallPlugin(ws, 'vocab-notebook', { purgeData: true });
    expect(pluginKvGet('vocab-notebook', 'v2_progress')).toBeUndefined();
  });
});

describe('v1.4.0 workspace ZIP backup & restore', () => {
  it('exports full workspace ZIP, restores notes + SQLite + KV accurately, and creates pre-restore safety backup', async () => {
    const parentDir = makeTempDir('desksill-restore-');
    const ws = path.join(parentDir, 'workspace');
    const backupZip = path.join(parentDir, 'backup.zip');
    const preBackupDir = path.join(parentDir, 'pre-backups');

    ensureWorkspaceDirs(ws);
    await initDatabase(ws);
    const notePath = path.join(ws, 'notes', '核心笔记.md');
    fs.writeFileSync(notePath, '---\ntitle: 核心笔记\n---\n\n原始内容 v1', 'utf-8');
    getDb().run(
      `INSERT INTO todos (title, status, created_at, updated_at) VALUES (?, 'todo', ?, ?)`,
      ['保留的待办', '2026-12-29T00:00:00Z', '2026-12-29T00:00:00Z'],
      true
    );
    pluginKvSet('exam-countdown', 'events', [{ id: 'e1', title: '考研' }]);
    reindexWorkspace(ws);

    const exported = await exportWorkspaceZip(ws, backupZip);
    expect(exported.fileCount).toBeGreaterThanOrEqual(2);
    expect(fs.existsSync(backupZip)).toBe(true);

    // Mutate workspace after backup
    fs.writeFileSync(notePath, '---\ntitle: 核心笔记\n---\n\n被改坏的内容', 'utf-8');
    getDb().run('DELETE FROM todos', [], true);
    pluginKvSet('exam-countdown', 'events', []);

    // Restore from backup ZIP
    const restored = await restoreWorkspaceZip(ws, backupZip, { preBackupDir });
    expect(restored.ok).toBe(true);
    expect(restored.restoredFiles).toBeGreaterThanOrEqual(2);
    expect(fs.existsSync(restored.preBackupPath)).toBe(true);

    // Verify restored content & DB & KV
    expect(fs.readFileSync(notePath, 'utf-8')).toContain('原始内容 v1');
    const todos = getDb().all<{ title: string }>('SELECT title FROM todos');
    expect(todos.map((t) => t.title)).toEqual(['保留的待办']);
    expect(pluginKvGet('exam-countdown', 'events')).toEqual([{ id: 'e1', title: '考研' }]);
  });

  it('rejects zip-slip and non-DeskSill ZIP archives without damaging live data', async () => {
    const parentDir = makeTempDir('desksill-badzip-');
    const ws = path.join(parentDir, 'workspace');
    ensureWorkspaceDirs(ws);
    await initDatabase(ws);

    const evilZip = new JSZip();
    evilZip.file('AA/escape.txt', 'bad');
    evilZip.file('notes/a.md', 'hello');
    const evilBuf = await evilZip.generateAsync({ type: 'nodebuffer' });
    // Mutate raw header filename bytes from "AA/escape.txt" to "../escape.txt" (true zip-slip test)
    const patched = Buffer.from(evilBuf);
    let idx = patched.indexOf(Buffer.from('AA/escape.txt'));
    while (idx !== -1) {
      Buffer.from('../escape.txt').copy(patched, idx);
      idx = patched.indexOf(Buffer.from('AA/escape.txt'), idx + 1);
    }
    const evilPath = path.join(parentDir, 'evil.zip');
    fs.writeFileSync(evilPath, patched);

    await expect(restoreWorkspaceZip(ws, evilPath)).rejects.toThrow('非法路径');

    const randomZip = new JSZip();
    randomZip.file('random.txt', 'not a backup');
    const randomPath = path.join(parentDir, 'random.zip');
    fs.writeFileSync(randomPath, await randomZip.generateAsync({ type: 'nodebuffer' }));

    await expect(restoreWorkspaceZip(ws, randomPath)).rejects.toThrow('有效的 DeskSill 工作区备份');
  });

  it('rejects zip-bomb payloads mid-stream and excessive entry counts without touching live data', async () => {
    const parentDir = makeTempDir('desksill-zipbomb-');
    const ws = path.join(parentDir, 'workspace');
    ensureWorkspaceDirs(ws);
    await initDatabase(ws);
    const liveNote = path.join(ws, 'notes', 'keep.md');
    fs.writeFileSync(liveNote, '---\ntitle: keep\n---\n\nsafe', 'utf-8');

    const bombZip = new JSZip();
    bombZip.file('notes/bomb.md', Buffer.alloc(256 * 1024, 0x41));
    const bombPath = path.join(parentDir, 'bomb.zip');
    fs.writeFileSync(
      bombPath,
      await bombZip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' })
    );

    await expect(
      restoreWorkspaceZip(ws, bombPath, { maxTotalBytes: 32 * 1024 })
    ).rejects.toThrow('超过安全上限');
    expect(fs.readFileSync(liveNote, 'utf-8')).toContain('safe');

    const manyZip = new JSZip();
    for (let i = 0; i < 6; i++) {
      manyZip.file(`notes/n${i}.md`, 'hi');
    }
    const manyPath = path.join(parentDir, 'many.zip');
    fs.writeFileSync(manyPath, await manyZip.generateAsync({ type: 'nodebuffer' }));
    await expect(restoreWorkspaceZip(ws, manyPath, { maxEntries: 3 })).rejects.toThrow(
      '文件数量超过安全上限'
    );
    expect(fs.readFileSync(liveNote, 'utf-8')).toContain('safe');
  });

  it('skips symlinks during streamed export when supported by the OS', async () => {
    const parentDir = makeTempDir('desksill-symlink-');
    const ws = path.join(parentDir, 'workspace');
    const outsideDir = path.join(parentDir, 'outside');
    const backupZip = path.join(parentDir, 'backup.zip');
    ensureWorkspaceDirs(ws);
    await initDatabase(ws);
    fs.mkdirSync(outsideDir, { recursive: true });
    fs.writeFileSync(path.join(outsideDir, 'secret.txt'), 'nope', 'utf-8');
    fs.writeFileSync(path.join(ws, 'notes', 'real.md'), '---\ntitle: real\n---\n\nok', 'utf-8');

    let symlinkCreated = false;
    try {
      fs.symlinkSync(outsideDir, path.join(ws, 'notes', 'linked-dir'), 'junction');
      symlinkCreated = true;
    } catch {
      symlinkCreated = false;
    }

    const exported = await exportWorkspaceZip(ws, backupZip);
    expect(exported.fileCount).toBeGreaterThanOrEqual(2);
    const loaded = await JSZip.loadAsync(fs.readFileSync(backupZip));
    if (symlinkCreated) {
      expect(Object.keys(loaded.files).some((k) => k.includes('secret.txt'))).toBe(false);
    }
    expect(Object.keys(loaded.files).some((k) => k.endsWith('real.md'))).toBe(true);
  });
});

describe('custom YAML frontmatter preservation & BOM handling', () => {
  it('preserves custom frontmatter keys across save, conflict copy, and rename', async () => {
    const ws = makeTempDir('desksill-fm-');
    ensureWorkspaceDirs(ws);
    await initDatabase(ws);
    const notesRoot = path.join(ws, 'notes');
    const filePath = path.join(notesRoot, 'ObsidianShared.md');

    const bomContent =
      '\uFEFF---\n' +
      'title: ObsidianShared\n' +
      'tags: ["笔记"]\n' +
      'aliases: ["别名A", "别名B"]\n' +
      'author: "Alice"\n' +
      'status: "draft"\n' +
      'rating: 5\n' +
      'published: false\n' +
      '---\n\n正文第一版';
    fs.writeFileSync(filePath, bomContent, 'utf-8');

    const opened = readNoteDetailFromDisk(notesRoot, 'ObsidianShared.md');
    expect(opened.frontmatter.author).toBe('Alice');
    expect(opened.frontmatter.aliases).toEqual(['别名A', '别名B']);
    expect(opened.content).toBe('\n正文第一版');

    // Normal save preserves extra frontmatter
    const saved = saveNoteWithConflictCheck(notesRoot, {
      path: 'ObsidianShared.md',
      title: 'ObsidianShared',
      tags: ['笔记', '更新'],
      content: '正文第二版',
      baseHash: opened.contentHash,
    });
    expect(saved.conflict).toBe(false);
    const afterSave = readNoteDetailFromDisk(notesRoot, 'ObsidianShared.md');
    expect(afterSave.frontmatter.aliases).toEqual(['别名A', '别名B']);
    expect(afterSave.frontmatter.author).toBe('Alice');
    expect(afterSave.frontmatter.status).toBe('draft');
    expect(afterSave.frontmatter.rating).toBe(5);
    expect(afterSave.frontmatter.published).toBe(false);

    // Conflict copy preserves extra frontmatter
    const copy = saveNoteWithConflictCheck(notesRoot, {
      path: 'ObsidianShared.md',
      title: 'ObsidianShared',
      tags: ['笔记'],
      content: '冲突正文',
      saveAsConflictCopy: true,
    });
    expect(copy.frontmatter.author).toBe('Alice');
    expect(copy.frontmatter.aliases).toEqual(['别名A', '别名B']);

    // Rename preserves extra frontmatter
    const renamed = renameNoteFile(notesRoot, 'ObsidianShared.md', 'RenamedShared');
    expect(renamed.path).toBe('RenamedShared.md');
    const afterRename = readNoteDetailFromDisk(notesRoot, 'RenamedShared.md');
    expect(afterRename.frontmatter.aliases).toEqual(['别名A', '别名B']);
    expect(afterRename.frontmatter.author).toBe('Alice');
    expect(afterRename.frontmatter.status).toBe('draft');
    expect(afterRename.frontmatter.rating).toBe(5);
    expect(afterRename.frontmatter.published).toBe(false);
  });
});

describe('v1.4.0 note external-edit conflict protection', () => {
  it('detects external disk modifications without overwriting and supports conflict copy or force overwrite', async () => {
    const ws = makeTempDir('desksill-note-conflict-');
    ensureWorkspaceDirs(ws);
    await initDatabase(ws);
    const notesRoot = path.join(ws, 'notes');

    // Initial save
    const initial = saveNoteWithConflictCheck(notesRoot, {
      path: '双端同步测试.md',
      title: '双端同步测试',
      tags: ['同步'],
      content: '第一版内容',
    });
    expect(initial.conflict).toBe(false);
    expect(initial.contentHash).toBeTruthy();

    const opened = readNoteDetailFromDisk(notesRoot, '双端同步测试.md');
    expect(opened.contentHash).toBe(initial.contentHash);

    // Simulate another device syncing a newer version directly to disk
    const fullDiskPath = path.join(notesRoot, '双端同步测试.md');
    fs.writeFileSync(
      fullDiskPath,
      '---\ntitle: 双端同步测试\ntags:\n  - 同步\n---\n\n另一台设备修改后的内容',
      'utf-8'
    );

    // Local save with stale baseHash must NOT overwrite disk!
    const conflictRes = saveNoteWithConflictCheck(notesRoot, {
      path: '双端同步测试.md',
      title: '双端同步测试',
      tags: ['同步'],
      content: '本机编辑的新内容',
      baseHash: opened.contentHash,
    });
    expect(conflictRes.conflict).toBe(true);
    expect(conflictRes.diskNote?.content).toContain('另一台设备修改后的内容');
    expect(fs.readFileSync(fullDiskPath, 'utf-8')).toContain('另一台设备修改后的内容');

    // Save local edits as conflict copy preserves BOTH versions
    const copyRes = saveNoteWithConflictCheck(notesRoot, {
      path: '双端同步测试.md',
      title: '双端同步测试',
      tags: ['同步'],
      content: '本机编辑的新内容',
      saveAsConflictCopy: true,
    });
    expect(copyRes.path).toContain('冲突副本');
    expect(copyRes.content).toBe('本机编辑的新内容');
    expect(fs.readFileSync(fullDiskPath, 'utf-8')).toContain('另一台设备修改后的内容');

    // Force overwrite succeeds cleanly
    const forced = saveNoteWithConflictCheck(notesRoot, {
      path: '双端同步测试.md',
      title: '双端同步测试',
      tags: ['同步'],
      content: '手动合并后的最终内容',
      baseHash: opened.contentHash,
      forceOverwrite: true,
    });
    expect(forced.conflict).toBe(false);
    expect(fs.readFileSync(fullDiskPath, 'utf-8')).toContain('手动合并后的最终内容');
  });
});
