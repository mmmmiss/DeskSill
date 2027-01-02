import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, FileText, Folder, FolderOpen, FolderPlus, Pencil, Trash2 } from 'lucide-react';
import { Modal } from './Modal';
import { WbSelect } from './WbSelect';
import { isImeComposing } from '../../core/ime';

export const ALL_KNOWLEDGE_FOLDERS = '__ALL__';

// Unclassified documents appear in the all-documents view, not a virtual root row.
export function knowledgeFolderSelection(folder: string): string {
  return folder || ALL_KNOWLEDGE_FOLDERS;
}

export function matchesKnowledgeFolder(folder: string, filter: string): boolean {
  return filter === ALL_KNOWLEDGE_FOLDERS ||
    (filter === '' ? folder === '' : folder === filter || folder.startsWith(`${filter}/`));
}

export type KnowledgeScope = 'notes' | 'mindmap' | 'flowchart';

export function rebaseKnowledgePath(value: string, oldFolder: string, newFolder: string): string {
  return value === oldFolder || value.startsWith(`${oldFolder}/`)
    ? newFolder + value.slice(oldFolder.length) : value;
}

function parentFolder(folder: string): string {
  return folder.includes('/') ? folder.slice(0, folder.lastIndexOf('/')) : '';
}

export function visibleKnowledgeFolders(folders: string[], collapsed: ReadonlySet<string>): string[] {
  const children = new Map<string, string[]>();
  for (const folder of new Set(folders)) {
    if (!folder) continue;
    const parent = parentFolder(folder);
    const siblings = children.get(parent) ?? [];
    siblings.push(folder);
    children.set(parent, siblings);
  }
  const visible: string[] = [];
  const walk = (parent: string) => {
    for (const folder of (children.get(parent) ?? []).sort((a, b) => a.localeCompare(b, 'zh-CN'))) {
      visible.push(folder);
      if (!collapsed.has(folder)) walk(folder);
    }
  };
  walk('');
  return visible;
}

const dragMime = (scope: KnowledgeScope) => `application/x-desksill-knowledge-${scope}`;
interface DraggedKnowledgeDocument { id: string; folder: string }

export function startKnowledgeDocumentDrag(event: React.DragEvent, scope: KnowledgeScope, id: string, folder: string) {
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData(dragMime(scope), JSON.stringify({ id, folder }));
}

export function readKnowledgeDocumentDrag(transfer: DataTransfer, scope: KnowledgeScope): DraggedKnowledgeDocument | null {
  try {
    const data = JSON.parse(transfer.getData(dragMime(scope)));
    if (typeof data.id === 'string' && data.id && typeof data.folder === 'string') return data;
  } catch { /* Ignore unrelated or malformed drags. */ }
  return null;
}

interface KnowledgeFoldersProps {
  scope: KnowledgeScope;
  folders: string[];
  documentFolders: string[];
  activeFolder: string;
  allLabel: string;
  onSelect: (folder: string) => void;
  onCreate: (folder: string) => Promise<void>;
  onDelete: (folder: string) => Promise<void>;
  onRename: (folder: string, name: string) => Promise<string>;
  onMoveDocument: (id: string, folder: string) => Promise<void>;
}

export const KnowledgeFolders: React.FC<KnowledgeFoldersProps> = ({
  scope, folders, documentFolders, activeFolder, allLabel, onSelect, onCreate, onDelete, onRename, onMoveDocument,
}) => {
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [parent, setParent] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [renameTarget, setRenameTarget] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [dropError, setDropError] = useState('');
  const [busy, setBusy] = useState(false);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const droppingRef = useRef(false);
  const storageKey = `desksill:knowledge-folders:collapsed:${scope}`;
  const [collapsed, setCollapsed] = useState<Set<string>>(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
      return new Set(Array.isArray(saved) ? saved.filter((item): item is string => typeof item === 'string') : []);
    } catch { return new Set(); }
  });
  useEffect(() => {
    try { localStorage.setItem(storageKey, JSON.stringify([...collapsed])); } catch { /* optional UI preference */ }
  }, [collapsed, storageKey]);
  useEffect(() => {
    // Selecting a folder through a create, rename or move reveals all of its ancestors.
    setCollapsed((previous) => {
      const next = new Set(previous);
      let parent = parentFolder(activeFolder);
      while (parent) { next.delete(parent); parent = parentFolder(parent); }
      return next.size === previous.size ? previous : next;
    });
  }, [activeFolder]);
  useEffect(() => {
    const clear = () => setDropTarget(null);
    window.addEventListener('dragend', clear);
    return () => window.removeEventListener('dragend', clear);
  }, []);
  const close = () => {
    if (busy) return;
    setCreating(false);
    setDeleteTarget(null);
    setRenameTarget(null);
    setError('');
  };
  const startCreation = () => {
    setName('');
    setParent(folders.includes(activeFolder) ? activeFolder : '');
    setError('');
    setCreating(true);
  };
  const create = async () => {
    if (!name.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      await onCreate(parent ? `${parent}/${name.trim()}` : name.trim());
      setCreating(false);
    } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(false); }
  };
  const remove = async () => {
    if (!deleteTarget || busy) return;
    setBusy(true);
    setError('');
    try {
      await onDelete(deleteTarget);
      setCollapsed((previous) => new Set([...previous].filter((f) => f !== deleteTarget && !f.startsWith(`${deleteTarget}/`))));
      setDeleteTarget(null);
    } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(false); }
  };
  const startRename = (folder: string) => {
    setName(folder.split('/').at(-1) ?? folder);
    setError('');
    setRenameTarget(folder);
  };
  const rename = async () => {
    if (!renameTarget || !name.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      const renamed = await onRename(renameTarget, name.trim());
      setCollapsed((previous) => new Set([...previous].map((f) => rebaseKnowledgePath(f, renameTarget, renamed))));
      setRenameTarget(null);
    } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(false); }
  };
  const toggleCollapsed = (folder: string) => {
    if (!collapsed.has(folder) && activeFolder.startsWith(`${folder}/`)) onSelect(folder);
    setCollapsed((previous) => {
      const next = new Set(previous);
      if (next.has(folder)) next.delete(folder); else next.add(folder);
      return next;
    });
  };
  const selectClass = (folder: string, dropFolder = folder) =>
    `rounded-lg text-xs transition ${dropTarget === dropFolder ? 'bg-primary-soft ring-1 ring-inset ring-primary text-primary' : activeFolder === folder ? 'bg-primary-soft text-primary font-medium' : 'text-txt-secondary hover:bg-hover'}`;
  const count = (folder: string) => documentFolders.filter((d) => matchesKnowledgeFolder(d, folder)).length;
  const deleteCount = deleteTarget ? count(deleteTarget) : 0;
  const hasChildren = Boolean(deleteTarget && folders.some((f) => f.startsWith(`${deleteTarget}/`)));
  const dropProps = (folder: string) => ({
    onDragOver: (event: React.DragEvent) => {
      if (droppingRef.current || !event.dataTransfer.types.includes(dragMime(scope))) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      setDropTarget(folder);
    },
    onDragLeave: (event: React.DragEvent) => {
      if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
      setDropTarget((current) => current === folder ? null : current);
    },
    onDrop: async (event: React.DragEvent) => {
      if (!event.dataTransfer.types.includes(dragMime(scope))) return;
      event.preventDefault();
      event.stopPropagation();
      setDropTarget(null);
      const dragged = readKnowledgeDocumentDrag(event.dataTransfer, scope);
      if (!dragged || dragged.folder === folder || droppingRef.current) return;
      droppingRef.current = true;
      setDropError('');
      try { await onMoveDocument(dragged.id, folder); }
      catch (err) { setDropError(err instanceof Error ? err.message : String(err)); }
      finally { droppingRef.current = false; }
    },
  });

  return (
    <div className="space-y-0.5">
      <div className="flex items-center justify-between px-2 pb-1">
        <span className="text-[11px] font-medium text-txt-muted">文件夹</span>
        <button type="button" title="新建文件夹" aria-label="新建文件夹" onClick={startCreation}
          className="p-1 rounded-md text-txt-secondary hover:bg-hover hover:text-primary">
          <FolderPlus className="w-4 h-4" />
        </button>
      </div>
      {dropError && <div role="alert" className="flex gap-1 items-start px-2 py-1 text-xs text-danger"><span className="flex-1 break-all">移动失败：{dropError}</span><button type="button" aria-label="关闭移动错误" onClick={() => setDropError('')}>×</button></div>}
      <button type="button" onClick={() => onSelect(ALL_KNOWLEDGE_FOLDERS)} {...dropProps('')}
        aria-label={allLabel} title="查看全部文档；将文档拖入此处可移出文件夹"
        className={`w-full flex items-center justify-between px-2 py-1.5 ${selectClass(ALL_KNOWLEDGE_FOLDERS, '')}`}>
        <span className="flex items-center gap-1.5"><FileText className="w-3.5 h-3.5" /> {dropTarget === '' ? '移出文件夹' : allLabel}</span>
        <span className="text-[10px] opacity-70">{documentFolders.length}</span>
      </button>
      {visibleKnowledgeFolders(folders, collapsed).map((folder) => {
        const parts = folder.split('/');
        const expandable = folders.some((f) => parentFolder(f) === folder);
        const isCollapsed = collapsed.has(folder);
        const FolderIcon = activeFolder === folder || (expandable && !isCollapsed) ? FolderOpen : Folder;
        return (
          <div key={folder} {...dropProps(folder)} className={`group flex items-center gap-0.5 ${selectClass(folder)}`}
            style={{ paddingLeft: 4 + Math.min(parts.length - 1, 4) * 9 }}>
            {expandable ? <button type="button" title={`${isCollapsed ? '展开' : '折叠'}文件夹：${folder}`}
              aria-label={`${isCollapsed ? '展开' : '折叠'}文件夹：${folder}`} aria-expanded={!isCollapsed}
              onClick={() => toggleCollapsed(folder)} className="shrink-0 rounded p-0.5 hover:bg-hover">
              {isCollapsed ? <ChevronRight className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            </button> : <span className="w-4 shrink-0" />}
            <button type="button" title={folder} onClick={() => onSelect(folder)}
              className="min-w-0 flex-1 flex items-center gap-1 py-1.5 text-left">
              <FolderIcon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate flex-1">{parts.at(-1)}</span>
              <span className="text-[10px] opacity-70 shrink-0">{count(folder)}</span>
            </button>
            <button type="button" title={`重命名文件夹：${folder}`} aria-label={`重命名文件夹：${folder}`}
              onClick={() => startRename(folder)} className="shrink-0 p-1 rounded-md text-txt-muted opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity hover:bg-hover hover:text-primary">
              <Pencil className="w-3 h-3" />
            </button>
            <button type="button" title={`删除文件夹：${folder}`} aria-label={`删除文件夹：${folder}`}
              onClick={() => { setError(''); setDeleteTarget(folder); }}
              className="shrink-0 p-1 mr-1 rounded-md text-txt-muted opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity hover:bg-hover hover:text-danger">
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
      <Modal open={creating} title="新建文件夹" maxWidthClass="max-w-sm" onClose={close}>
        <div className="space-y-3">
          {folders.length > 0 && <>
            <label className="text-xs text-txt-muted block">上级文件夹</label>
            <WbSelect className="w-full" value={parent} onChange={setParent}
              options={[{ value: '', label: '无上级' }, ...folders.map((f) => ({ value: f, label: f }))]} />
          </>}
          <label className="text-xs text-txt-muted block" htmlFor="knowledge-folder-name">文件夹名称</label>
          <input id="knowledge-folder-name" autoFocus value={name} onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !isImeComposing(e)) void create(); }} placeholder="输入名称" className="wb-input" />
          {error && <div role="alert" className="text-xs text-danger">{error}</div>}
          <div className="flex justify-end gap-2">
            <button type="button" disabled={busy} className="wb-btn-outline" onClick={close}>取消</button>
            <button type="button" disabled={busy || !name.trim()} className="wb-btn-primary" onClick={create}>创建文件夹</button>
          </div>
        </div>
      </Modal>
      <Modal open={renameTarget !== null} title="重命名文件夹" maxWidthClass="max-w-sm" onClose={close}>
        <div className="space-y-3">
          <div className="text-xs text-txt-muted break-all">当前路径：{renameTarget}</div>
          <label className="text-xs text-txt-muted block" htmlFor="knowledge-rename-name">新名称</label>
          <input id="knowledge-rename-name" autoFocus value={name} onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !isImeComposing(e)) void rename(); }} className="wb-input" />
          {error && <div role="alert" className="text-xs text-danger">{error}</div>}
          <div className="flex justify-end gap-2">
            <button type="button" disabled={busy} className="wb-btn-outline" onClick={close}>取消</button>
            <button type="button" disabled={busy || !name.trim() || name.trim() === renameTarget?.split('/').at(-1)} className="wb-btn-primary" onClick={rename}>保存名称</button>
          </div>
        </div>
      </Modal>
      <Modal open={deleteTarget !== null} title="删除文件夹" maxWidthClass="max-w-sm" onClose={close}>
        <div className="space-y-3">
          <div className="text-sm text-txt break-all">删除「{deleteTarget}」？</div>
          {(deleteCount > 0 || hasChildren) && (
            <div className="text-xs text-danger">文件夹非空，请先移动或删除其中的文档及子文件夹。</div>
          )}
          {error && <div role="alert" className="text-xs text-danger">{error}</div>}
          <div className="flex justify-end gap-2">
            <button type="button" disabled={busy} className="wb-btn-outline" onClick={close}>取消</button>
            <button type="button" disabled={busy || deleteCount > 0 || hasChildren} className="wb-btn-danger" onClick={remove}>确认删除</button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

interface KnowledgeMoveDialogProps {
  title: string;
  folders: string[];
  currentFolder: string;
  onMove: (folder: string) => Promise<void>;
  onClose: () => void;
}

export const KnowledgeMoveDialog: React.FC<KnowledgeMoveDialogProps> = ({
  title, folders, currentFolder, onMove, onClose,
}) => {
  const [folder, setFolder] = useState(currentFolder);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const move = async () => {
    if (busy || folder === currentFolder) return;
    setBusy(true);
    setError('');
    try { await onMove(folder); onClose(); }
    catch (err) { setError(err instanceof Error ? err.message : String(err)); setBusy(false); }
  };
  return (
    <Modal open title="移动到文件夹" maxWidthClass="max-w-sm" onClose={() => { if (!busy) onClose(); }}>
      <div className="space-y-3">
        <div className="text-sm text-txt truncate" title={title}>{title}</div>
        <label className="text-xs text-txt-muted block">目标文件夹</label>
        <WbSelect className="w-full" value={folder} onChange={setFolder}
          options={[{ value: '', label: '不归入文件夹' }, ...folders.map((f) => ({ value: f, label: f }))]} />
        {error && <div role="alert" className="text-xs text-danger">{error}</div>}
        <div className="flex justify-end gap-2">
          <button type="button" disabled={busy} className="wb-btn-outline" onClick={onClose}>取消</button>
          <button type="button" disabled={busy || folder === currentFolder} className="wb-btn-primary" onClick={move}>移动</button>
        </div>
      </div>
    </Modal>
  );
};
