import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeDatabase, getDb, initDatabase } from '../electron/db/database';
import { registerDiagramsIpc } from '../electron/ipc/diagrams.ipc';
import { registerNotesIpc } from '../electron/ipc/notes.ipc';
import { ensureWorkspaceDirs, exportWorkspaceZip, restoreWorkspaceZip, reindexWorkspace } from '../electron/workspace';
import { createKnowledgeFolder, deleteKnowledgeFolder, listKnowledgeFolders, renameKnowledgeFolder } from '../electron/utils/knowledgeFolders';
import { ALL_KNOWLEDGE_FOLDERS, KnowledgeFolders, knowledgeFolderSelection, matchesKnowledgeFolder, rebaseKnowledgePath, visibleKnowledgeFolders, readKnowledgeDocumentDrag, startKnowledgeDocumentDrag } from '../src/components/common/KnowledgeFolders';

const { handlers } = vi.hoisted(() => ({
  handlers: new Map<string, (...args: any[]) => any>(),
}));
vi.mock('electron', () => ({ ipcMain: { handle: (name: string, fn: (...args: any[]) => any) => handlers.set(name, fn) } }));
const invoke = (channel: string, ...args: any[]) => handlers.get(channel)!(null, ...args);

let workspace: string;
beforeEach(async () => {
  workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'desksill-knowledge-'));
  ensureWorkspaceDirs(workspace);
  await initDatabase(workspace);
  registerNotesIpc(() => workspace);
  registerDiagramsIpc(() => workspace);
});
afterEach(() => {
  closeDatabase();
  fs.rmSync(workspace, { recursive: true, force: true });
  handlers.clear();
});

describe('knowledge folder organization', () => {
  it('creates nested and empty folders, validates paths, and only removes empty real folders', () => {
    const root = path.join(workspace, 'notes');
    expect(createKnowledgeFolder(root, '学习/算法')).toBe('学习/算法');
    createKnowledgeFolder(root, '归档');
    expect(listKnowledgeFolders(root)).toEqual(expect.arrayContaining(['学习', '学习/算法', '归档']));
    expect(() => createKnowledgeFolder(root, '../escape')).toThrow();
    expect(() => deleteKnowledgeFolder(root, '')).toThrow();
    expect(() => deleteKnowledgeFolder(root, '学习')).toThrow(/非空/);
    fs.writeFileSync(path.join(root, '学习/算法', 'external.txt'), 'keep me');
    expect(() => deleteKnowledgeFolder(root, '学习/算法')).toThrow(/非空/);
    expect(fs.readFileSync(path.join(root, '学习/算法', 'external.txt'), 'utf8')).toBe('keep me');
    deleteKnowledgeFolder(root, '归档');
    expect(listKnowledgeFolders(root)).not.toContain('归档');
  });

  it('moves notes without changing bytes, keeps todo links, and rejects collisions', () => {
    invoke('notes:createFolder', '学习');
    invoke('notes:createFolder', '归档');
    const note = invoke('notes:create', { title: '知识点', folder: '学习', content: '# 内容', tags: ['测试'] });
    const original = fs.readFileSync(path.join(workspace, 'notes', note.path));
    getDb().run("INSERT INTO todos (title,linked_note_path,created_at,updated_at) VALUES ('task', ?, 'now', 'now')", [note.path]);
    expect(() => invoke('notes:deleteFolder', '学习')).toThrow(/非空/);
    const moved = invoke('notes:move', note.path, '归档');
    expect(moved.folder).toBe('归档');
    expect(moved.title).toBe(note.title);
    expect(moved.content).toBe(note.content);
    expect(fs.readFileSync(path.join(workspace, 'notes', moved.path))).toEqual(original);
    expect(fs.existsSync(path.join(workspace, 'notes', note.path))).toBe(false);
    expect(getDb().get<{linked_note_path: string}>('SELECT linked_note_path FROM todos')?.linked_note_path).toBe(moved.path);
    expect(invoke('notes:list').map((n: any) => n.path)).toEqual([moved.path]);
    const collision = invoke('notes:create', { title: '知识点', folder: '学习', content: '另一个文件' });
    expect(() => invoke('notes:move', collision.path, '归档')).toThrow(/同名/);
    expect(invoke('notes:get', collision.path).content).toBe('另一个文件');
    invoke('notes:remove', collision.path);
    invoke('notes:deleteFolder', '学习');
    expect(invoke('notes:listFolders')).toEqual(['归档']);
  });

  for (const kind of ['mindmap', 'flowchart'] as const) {
    it(`keeps ${kind} in its selected folder after autosave, move, reindex and deletion`, () => {
      const rootName = kind === 'mindmap' ? 'mindmaps' : 'flowcharts';
      const saveChannel = kind === 'mindmap' ? 'diagrams:saveMindMap' : 'diagrams:saveFlowchart';
      const getChannel = kind === 'mindmap' ? 'diagrams:getMindMap' : 'diagrams:getFlowchart';
      invoke('diagrams:createFolder', kind, '学习/专题');
      invoke('diagrams:createFolder', kind, '归档');
      const doc = invoke(saveChannel, { id: `${kind}-1`, title: '专题', root: {id:'root', text:'主题', children:[]}, nodes:[], edges:[] }, '学习/专题');
      const original = invoke('diagrams:list', kind)[0];
      expect(original.folder).toBe('学习/专题');
      expect(original.path).toBe(`${rootName}/学习/专题/${doc.id}.${kind}.json`);
      invoke(saveChannel, { ...doc, title: '编辑后' });
      expect(invoke('diagrams:list', kind)[0].path).toBe(original.path);
      expect(invoke(getChannel, doc.id).title).toBe('编辑后');
      expect(() => invoke('diagrams:deleteFolder', kind, '学习/专题')).toThrow(/非空/);
      invoke('diagrams:move', kind, doc.id, '归档');
      invoke(saveChannel, { ...doc, title: '移动后编辑' });
      expect(invoke('diagrams:list', kind)[0].folder).toBe('归档');
      expect(fs.existsSync(path.join(workspace, original.path))).toBe(false);
      reindexWorkspace(workspace);
      expect(invoke('diagrams:list', kind)[0].id).toBe(doc.id);
      expect(invoke('diagrams:list', kind)[0].folder).toBe('归档');
      expect(invoke(getChannel, doc.id).title).toBe('移动后编辑');
      invoke('diagrams:deleteFolder', kind, '学习/专题');
      invoke('diagrams:deleteFolder', kind, '学习');
      invoke('diagrams:remove', kind, doc.id);
      invoke('diagrams:deleteFolder', kind, '归档');
      expect(invoke('diagrams:list', kind)).toEqual([]);
      expect(invoke('diagrams:listFolders', kind)).toEqual([]);
    });
  }

  it('preserves empty knowledge folders through workspace backup and restore', async () => {
    invoke('notes:createFolder', '空笔记目录');
    invoke('diagrams:createFolder', 'mindmap', '空导图目录/子目录');
    invoke('diagrams:createFolder', 'flowchart', '空流程目录');
    const zip = path.join(workspace, 'backup.zip');
    await exportWorkspaceZip(workspace, zip);
    fs.rmdirSync(path.join(workspace, 'notes', '空笔记目录'));
    fs.rmdirSync(path.join(workspace, 'mindmaps', '空导图目录', '子目录'));
    fs.rmdirSync(path.join(workspace, 'flowcharts', '空流程目录'));
    await restoreWorkspaceZip(workspace, zip, { preBackupDir: path.join(workspace, 'restore-safety') });
    expect(invoke('notes:listFolders')).toContain('空笔记目录');
    expect(invoke('diagrams:listFolders', 'mindmap')).toContain('空导图目录/子目录');
    expect(invoke('diagrams:listFolders', 'flowchart')).toContain('空流程目录');
  });

  it('filters root, nested folders, and similarly named sibling folders independently', () => {
    expect(matchesKnowledgeFolder('', ALL_KNOWLEDGE_FOLDERS)).toBe(true);
    expect(matchesKnowledgeFolder('学习/专题', '学习')).toBe(true);
    expect(matchesKnowledgeFolder('学习资料', '学习')).toBe(false);
    expect(matchesKnowledgeFolder('学习', '')).toBe(false);
    expect(matchesKnowledgeFolder('', '')).toBe(true);
  });

  it('renames a populated nested note folder, preserves bytes and todo links, and saves into the new path', () => {
    const root = path.join(workspace, 'notes');
    const originalFolder = '学习_📝';
    invoke('notes:createFolder', `${originalFolder}/专题/空目录`);
    const top = invoke('notes:create', { title: '顶层', folder: originalFolder, content: '顶层内容' });
    const child = invoke('notes:create', { title: '子笔记', folder: `${originalFolder}/专题`, content: '子内容', tags: ['测试'] });
    const sibling = invoke('notes:create', { title: '其它', folder: `${originalFolder}备份`, content: '保持不变' });
    const rootNote = invoke('notes:create', { title: '根目录', folder: '', content: '保持不变' });
    const oldBytes = fs.readFileSync(path.join(root, child.path));
    getDb().run("INSERT INTO todos (title,linked_note_path,created_at,updated_at) VALUES ('task', ?, 'now', 'now')", [child.path]);
    expect(invoke('notes:renameFolder', originalFolder, '归档')).toBe('归档');
    expect(invoke('notes:listFolders')).toEqual(expect.arrayContaining(['归档', '归档/专题', '归档/专题/空目录', `${originalFolder}备份`]));
    expect(fs.existsSync(path.join(root, originalFolder))).toBe(false);
    const newChild = rebaseKnowledgePath(child.path, originalFolder, '归档');
    const newTop = rebaseKnowledgePath(top.path, originalFolder, '归档');
    expect(fs.readFileSync(path.join(root, newChild))).toEqual(oldBytes);
    expect(invoke('notes:list').map((n: any) => n.path)).toEqual(expect.arrayContaining([newChild, newTop, sibling.path, rootNote.path]));
    expect(invoke('notes:list').find((n: any) => n.path === newTop).folder).toBe('归档');
    expect(invoke('notes:list').find((n: any) => n.path === newChild).folder).toBe('归档/专题');
    expect(getDb().get<{linked_note_path: string}>('SELECT linked_note_path FROM todos')?.linked_note_path).toBe(newChild);
    expect(invoke('notes:save', { path: newChild, content: '重命名后编辑', baseHash: child.contentHash }).conflict).toBe(false);
    expect(invoke('notes:get', newChild).content).toBe('重命名后编辑');
    expect(fs.existsSync(path.join(root, originalFolder))).toBe(false);
    expect(() => invoke('notes:renameFolder', '归档', `${originalFolder}备份`)).toThrow(/同名/);
    expect(() => invoke('notes:renameFolder', '归档', '../escape')).toThrow();
    expect(() => invoke('notes:renameFolder', '', 'root')).toThrow();
    expect(() => invoke('notes:renameFolder', '归档', '__ALL__')).toThrow();
    reindexWorkspace(workspace);
    expect(invoke('notes:get', newChild).content).toBe('重命名后编辑');
  });

  it('renames a subfolder under its existing parent, and rolls the directory back if index updating fails', () => {
    const root = path.join(workspace, 'notes');
    createKnowledgeFolder(root, '父级/子级/空目录');
    fs.writeFileSync(path.join(root, '父级/子级', 'external.txt'), 'preserve');
    expect(() => renameKnowledgeFolder(root, '父级/子级', '新名称', () => { throw new Error('index failed'); })).toThrow('index failed');
    expect(fs.readFileSync(path.join(root, '父级/子级/external.txt'), 'utf8')).toBe('preserve');
    expect(fs.existsSync(path.join(root, '父级/新名称'))).toBe(false);
    expect(invoke('notes:renameFolder', '父级/子级', '新名称')).toBe('父级/新名称');
    expect(fs.existsSync(path.join(root, '父级/新名称/空目录'))).toBe(true);
  });

  for (const kind of ['mindmap', 'flowchart'] as const) {
    it(`renames a populated ${kind} folder without changing diagram IDs or subsequent save locations`, () => {
      const channel = kind === 'mindmap' ? 'diagrams:saveMindMap' : 'diagrams:saveFlowchart';
      const get = kind === 'mindmap' ? 'diagrams:getMindMap' : 'diagrams:getFlowchart';
      invoke('diagrams:createFolder', kind, '项目/子目录');
      invoke('diagrams:createFolder', kind, '项目备份');
      const doc = invoke(channel, { id: `${kind}-rename`, title: '保持身份', root: {id:'root', text:'主题', children:[]}, nodes:[], edges:[] }, '项目/子目录');
      invoke(channel, { ...doc, id: `${kind}-sibling` }, '项目备份');
      const oldPath = invoke('diagrams:list', kind).find((n: any) => n.id === doc.id).path;
      expect(invoke('diagrams:renameFolder', kind, '项目', '归档')).toBe('归档');
      expect(() => invoke('diagrams:renameFolder', kind, '归档', '项目备份')).toThrow(/同名/);
      invoke(channel, { ...doc, title: '重命名后编辑' });
      const rows = invoke('diagrams:list', kind);
      expect(rows.find((n: any) => n.id === doc.id).folder).toBe('归档/子目录');
      expect(rows.find((n: any) => n.id === `${kind}-sibling`).folder).toBe('项目备份');
      expect(fs.existsSync(path.join(workspace, oldPath))).toBe(false);
      reindexWorkspace(workspace);
      expect(invoke(get, doc.id).title).toBe('重命名后编辑');
      expect(invoke('diagrams:list', kind).find((n: any) => n.id === doc.id).folder).toBe('归档/子目录');
    });
  }

  it('shows a hierarchical tree, collapses only the selected branch and rebases exact paths', () => {
    const folders = ['a/b/c', 'ab', 'a', 'ab/y', 'a/b', 'a/d'];
    expect(visibleKnowledgeFolders(folders, new Set())).toEqual(['a', 'a/b', 'a/b/c', 'a/d', 'ab', 'ab/y']);
    expect(visibleKnowledgeFolders(folders, new Set(['a/b']))).toEqual(['a', 'a/b', 'a/d', 'ab', 'ab/y']);
    expect(visibleKnowledgeFolders(folders, new Set(['a']))).toEqual(['a', 'ab', 'ab/y']);
    expect(rebaseKnowledgePath('a/b/c', 'a/b', 'a/new')).toBe('a/new/c');
    expect(rebaseKnowledgePath('ab/y', 'a', 'renamed')).toBe('ab/y');
    expect(rebaseKnowledgePath('a', 'a', 'renamed')).toBe('renamed');
  });

  it('accepts only valid drag payloads belonging to the current knowledge module', () => {
    const values = new Map<string, string>();
    const transfer = { effectAllowed: '', setData: (type: string, data: string) => values.set(type, data), getData: (type: string) => values.get(type) ?? '' };
    startKnowledgeDocumentDrag({dataTransfer: transfer} as unknown as React.DragEvent, 'notes', 'a/一.md', 'a');
    expect(transfer.effectAllowed).toBe('move');
    expect(readKnowledgeDocumentDrag(transfer as unknown as DataTransfer, 'notes')).toEqual({id: 'a/一.md', folder: 'a'});
    expect(readKnowledgeDocumentDrag(transfer as unknown as DataTransfer, 'mindmap')).toBeNull();
    values.set('application/x-desksill-knowledge-notes', JSON.stringify({folder: 'a'}));
    expect(readKnowledgeDocumentDrag(transfer as unknown as DataTransfer, 'notes')).toBeNull();
  });


  it('shows only the all-documents row for an empty folder tree, never a virtual root', () => {
    for (const [scope, allLabel] of [['notes', '全部笔记'], ['mindmap', '全部导图'], ['flowchart', '全部流程图']] as const) {
      const html = renderToStaticMarkup(createElement(KnowledgeFolders, {
        scope, allLabel, folders: [], documentFolders: ['', ''], activeFolder: ALL_KNOWLEDGE_FOLDERS,
        onSelect: () => {}, onCreate: async () => {}, onDelete: async () => {},
        onRename: async () => '', onMoveDocument: async () => {},
      }));
      expect(html).toContain(`aria-label="${allLabel}"`);
      expect(html).not.toContain('根目录');
      expect(html).not.toContain('未分类');
      expect(html.match(/<button\b/g)).toHaveLength(2); // all + new folder
    }
    expect(visibleKnowledgeFolders([''], new Set())).toEqual([]);
    expect(knowledgeFolderSelection('')).toBe(ALL_KNOWLEDGE_FOLDERS);
    expect(knowledgeFolderSelection('学习')).toBe('学习');
  });

  it('creates unclassified documents without making folders and can move documents out of folders', () => {
    const note = invoke('notes:create', { title: '未分类笔记', folder: '', content: '内容' });
    expect(note.folder).toBe('');
    expect(invoke('notes:listFolders')).toEqual([]);
    invoke('notes:createFolder', '我的目录');
    const classified = invoke('notes:move', note.path, '我的目录');
    const restored = invoke('notes:move', classified.path, '');
    expect(restored.path).toBe(note.path);
    expect(restored.content).toBe('内容');
    expect(knowledgeFolderSelection(restored.folder)).toBe(ALL_KNOWLEDGE_FOLDERS);
    for (const kind of ['mindmap', 'flowchart'] as const) {
      const channel = kind === 'mindmap' ? 'diagrams:saveMindMap' : 'diagrams:saveFlowchart';
      const doc = invoke(channel, { id: `${kind}-unclassified`, title: '未分类图表', root: { id: 'root', text: '主题', children: [] }, nodes: [], edges: [] });
      expect(invoke('diagrams:listFolders', kind)).toEqual([]);
      invoke('diagrams:createFolder', kind, '我的目录');
      invoke('diagrams:move', kind, doc.id, '我的目录');
      invoke('diagrams:move', kind, doc.id, '');
      invoke(channel, { ...doc, title: '移出后保存' });
      const row = invoke('diagrams:list', kind)[0];
      expect(row.folder).toBe('');
      expect(row.title).toBe('移出后保存');
      expect(knowledgeFolderSelection(row.folder)).toBe(ALL_KNOWLEDGE_FOLDERS);
    }
  });

});
