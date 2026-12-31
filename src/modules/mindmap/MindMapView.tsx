import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Copy,
  Download,
  FolderInput,
  FileCode2,
  GitFork,
  Network,
  Plus,
  Redo2,
  Trash2,
  Undo2,
} from 'lucide-react';
import { Modal } from '../../components/common/Modal';
import { ALL_KNOWLEDGE_FOLDERS, KnowledgeFolders, KnowledgeMoveDialog, knowledgeFolderSelection, matchesKnowledgeFolder, rebaseKnowledgePath, startKnowledgeDocumentDrag } from '../../components/common/KnowledgeFolders';
import { WbSelect, type WbSelectOption } from '../../components/common/WbSelect';
import { copyTextSafe } from '../../core/clipboard';
import { useAppStore } from '../../store/useAppStore';
import { useDataStore } from '../../store/useDataStore';
import type {
  DiagramMeta,
  MindMapDocument,
  MindMapLayout,
  MindMapNode,
  MindMapTheme,
} from '../../types/workbench';
import type { ComputedMindMapLayout } from './layoutEngine';
import {
  downloadMindMapPng,
  downloadTextFile,
  exportMindMapToSvgString,
  markdownToMindMap,
  mindMapToMarkdown,
} from './markdownBridge';
import { MindMapCanvas } from './MindMapCanvas';

function ensureChildren(node: MindMapNode): MindMapNode {
  return {
    ...node,
    children: Array.isArray(node.children) ? node.children.map(ensureChildren) : [],
  };
}

function cloneTree(node: MindMapNode): MindMapNode {
  return ensureChildren(JSON.parse(JSON.stringify(node)) as MindMapNode);
}

function uid(): string {
  return `n-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function findNode(root: MindMapNode, id: string): MindMapNode | null {
  if (root.id === id) return root;
  for (const ch of root.children || []) {
    const found = findNode(ch, id);
    if (found) return found;
  }
  return null;
}

function findParent(root: MindMapNode, targetId: string): { parent: MindMapNode; index: number } | null {
  for (let i = 0; i < (root.children || []).length; i++) {
    const ch = root.children[i];
    if (ch.id === targetId) return { parent: root, index: i };
    const deep = findParent(ch, targetId);
    if (deep) return deep;
  }
  return null;
}

function containsId(node: MindMapNode, targetId: string): boolean {
  if (node.id === targetId) return true;
  return (node.children || []).some((ch) => containsId(ch, targetId));
}

export const MindMapView: React.FC = () => {
  const pendingNavigation = useAppStore((s) => s.pendingNavigation);
  const consumePendingNavigation = useAppStore((s) => s.consumePendingNavigation);
  const effectiveTheme = useAppStore((s) => s.effectiveTheme);
  const pushToast = useAppStore((s) => s.pushToast);
  const diagramsVersion = useDataStore((s) => s.diagramsVersion);
  const bumpDiagrams = useDataStore((s) => s.bumpDiagrams);
  const bumpNotes = useDataStore((s) => s.bumpNotes);

  const [list, setList] = useState<DiagramMeta[]>([]);
  const [folders, setFolders] = useState<string[]>([]);
  const [activeFolder, setActiveFolder] = useState(ALL_KNOWLEDGE_FOLDERS);
  const [moveDocOpen, setMoveDocOpen] = useState(false);
  const [doc, setDoc] = useState<MindMapDocument | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editReq, setEditReq] = useState<{ id: string; seq: number } | null>(null);

  const [undoStack, setUndoStack] = useState<MindMapNode[]>([]);
  const [redoStack, setRedoStack] = useState<MindMapNode[]>([]);
  const lastLayoutRef = useRef<ComputedMindMapLayout | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const pendingSaveDocRef = useRef<MindMapDocument | null>(null);
  const docRef = useRef<MindMapDocument | null>(null);
  const openSeqRef = useRef(0);
  const activeDocIdRef = useRef<string | null>(null);
  const deletedIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    docRef.current = doc;
    activeDocIdRef.current = doc?.id ?? null;
  }, [doc]);

  const flushPendingSave = useCallback(() => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const pending = pendingSaveDocRef.current;
    pendingSaveDocRef.current = null;
    if (pending && !deletedIdsRef.current.has(pending.id)) {
      window.workbenchAPI.diagrams.saveMindMap(pending).catch(() => {});
    }
  }, []);

  useEffect(() => {
    window.addEventListener('beforeunload', flushPendingSave);
    return () => {
      window.removeEventListener('beforeunload', flushPendingSave);
      flushPendingSave();
    };
  }, [flushPendingSave]);

  const [mdModalOpen, setMdModalOpen] = useState(false);
  const [mdDraft, setMdDraft] = useState('');
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);

  const loadList = useCallback(async () => {
    const [items, folderList] = await Promise.all([
      window.workbenchAPI.diagrams.list('mindmap'),
      window.workbenchAPI.diagrams.listFolders('mindmap'),
    ]);
    setList(items);
    setFolders(folderList);
    return items;
  }, []);

  const openDoc = useCallback(
    async (id: string) => {
      flushPendingSave();
      const seq = ++openSeqRef.current;
      try {
        const raw = await window.workbenchAPI.diagrams.getMindMap(id);
        if (seq !== openSeqRef.current) return;
        const d = { ...raw, root: ensureChildren(raw.root) };
        deletedIdsRef.current.delete(d.id);
        activeDocIdRef.current = d.id;
        docRef.current = d;
        setDoc(d);
        setSelectedId(d.root.id);
        setUndoStack([]);
        setRedoStack([]);
      } catch (err) {
        if (seq !== openSeqRef.current) return;
        pushToast(`无法打开导图：${err instanceof Error ? err.message : String(err)}`, 'error');
      }
    },
    [flushPendingSave, pushToast]
  );

  useEffect(() => {
    loadList().then((items) => {
      const nav = consumePendingNavigation();
      if (nav?.module === 'mindmap' && nav.diagramId) {
        openDoc(nav.diagramId);
        return;
      }
      if (!docRef.current && items.length > 0) openDoc(items[0].id);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [diagramsVersion]);

  useEffect(() => {
    if (pendingNavigation?.module !== 'mindmap') return;
    const nav = consumePendingNavigation();
    if (nav?.diagramId) {
      openDoc(nav.diagramId);
    }
  }, [pendingNavigation, consumePendingNavigation, openDoc]);

  const scheduleSave = (nextDoc: MindMapDocument) => {
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    pendingSaveDocRef.current = nextDoc;
    const targetId = nextDoc.id;
    saveTimerRef.current = window.setTimeout(async () => {
      saveTimerRef.current = null;
      pendingSaveDocRef.current = null;
      if (deletedIdsRef.current.has(targetId) || activeDocIdRef.current !== targetId) {
        return;
      }
      try {
        await window.workbenchAPI.diagrams.saveMindMap(nextDoc);
        loadList().catch(() => {});
      } catch (err) {
        pushToast(`保存导图失败：${err instanceof Error ? err.message : String(err)}`, 'error');
      }
    }, 350);
  };

  const commitRootChange = (updater: (draft: MindMapNode) => boolean | void) => {
    const curDoc = docRef.current;
    if (!curDoc) return;
    const prevSnapshot = cloneTree(curDoc.root);
    const nextRoot = cloneTree(curDoc.root);
    const changed = updater(nextRoot);
    if (changed === false || JSON.stringify(prevSnapshot) === JSON.stringify(nextRoot)) {
      return;
    }
    setUndoStack((s) => [...s.slice(-39), prevSnapshot]);
    setRedoStack([]);
    const nextDoc = { ...curDoc, root: nextRoot, updatedAt: new Date().toISOString() };
    docRef.current = nextDoc;
    setDoc(nextDoc);
    scheduleSave(nextDoc);
  };

  const handleUndo = () => {
    const curDoc = docRef.current;
    if (!curDoc || undoStack.length === 0) return;
    const prev = ensureChildren(undoStack[undoStack.length - 1]);
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((s) => [...s, cloneTree(curDoc.root)]);
    const nextDoc = { ...curDoc, root: prev, updatedAt: new Date().toISOString() };
    docRef.current = nextDoc;
    setDoc(nextDoc);
    setSelectedId((cur) => (cur && findNode(prev, cur) ? cur : prev.id));
    scheduleSave(nextDoc);
  };

  const handleRedo = () => {
    const curDoc = docRef.current;
    if (!curDoc || redoStack.length === 0) return;
    const next = ensureChildren(redoStack[redoStack.length - 1]);
    setRedoStack((s) => s.slice(0, -1));
    setUndoStack((s) => [...s, cloneTree(curDoc.root)]);
    const nextDoc = { ...curDoc, root: next, updatedAt: new Date().toISOString() };
    docRef.current = nextDoc;
    setDoc(nextDoc);
    setSelectedId((cur) => (cur && findNode(next, cur) ? cur : next.id));
    scheduleSave(nextDoc);
  };

  const visibleList = list.filter((item) => matchesKnowledgeFolder(item.folder, activeFolder));
  const handleCreateFolder = async (folder: string) => {
    const created = await window.workbenchAPI.diagrams.createFolder('mindmap', folder);
    await loadList();
    setActiveFolder(created);
    pushToast('已新建文件夹', 'success');
  };
  const handleDeleteFolder = async (folder: string) => {
    await window.workbenchAPI.diagrams.deleteFolder('mindmap', folder);
    if (activeFolder === folder) setActiveFolder(ALL_KNOWLEDGE_FOLDERS);
    await loadList();
    pushToast('已删除文件夹', 'success');
  };
  const handleRenameFolder = async (folder: string, name: string) => {
    const renamed = await window.workbenchAPI.diagrams.renameFolder('mindmap', folder, name);
    setActiveFolder((current) => rebaseKnowledgePath(current, folder, renamed));
    await loadList();
    bumpDiagrams();
    pushToast('已重命名文件夹', 'success');
    return renamed;
  };
  const handleMoveDocument = async (id: string, folder: string) => {
    // Identity remains unchanged, so pending autosaves use the updated indexed path.
    const item = list.find((entry) => entry.id === id);
    if (!item) throw new Error('文档不存在');
    if (item.folder === folder) return;
    await window.workbenchAPI.diagrams.move('mindmap', id, folder);
    await loadList();
    setActiveFolder(knowledgeFolderSelection(folder));
    bumpDiagrams();
    pushToast('已移动思维导图', 'success');
  };
  const handleMoveDoc = async (folder: string) => {
    if (doc) await handleMoveDocument(doc.id, folder);
  };

  const handleCreateNew = async () => {
    flushPendingSave();
    const id = `mm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    const now = new Date().toISOString();
    const newDoc: MindMapDocument = {
      id,
      title: '新建思维导图',
      kind: 'mindmap',
      tags: [],
      layout: 'mindmap',
      theme: 'indigo',
      createdAt: now,
      updatedAt: now,
      root: {
        id: 'root',
        text: '中心主题',
        children: [
          { id: uid(), text: '分支一', children: [] },
          { id: uid(), text: '分支二', children: [] },
          { id: uid(), text: '分支三', children: [] },
        ],
      },
    };
    try {
      const saved = await window.workbenchAPI.diagrams.saveMindMap(newDoc, activeFolder === ALL_KNOWLEDGE_FOLDERS ? '' : activeFolder);
      await loadList();
      docRef.current = saved;
      activeDocIdRef.current = saved.id;
      setDoc(saved);
      setSelectedId(saved.root.id);
      setUndoStack([]);
      setRedoStack([]);
      bumpDiagrams();
    } catch (err) {
      pushToast(`创建导图失败：${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  };

  const handleAddChild = (parentId: string) => {
    const newId = uid();
    let added = false;
    commitRootChange((draft) => {
      const parent = findNode(draft, parentId);
      if (!parent) return false;
      parent.collapsed = false;
      parent.children.push({ id: newId, text: '新子主题', children: [] });
      added = true;
    });
    if (added) {
      setSelectedId(newId);
      setEditReq({ id: newId, seq: Date.now() });
    }
  };

  const handleAddSibling = (nodeId: string) => {
    const curDoc = docRef.current;
    if (!curDoc) return;
    if (nodeId === curDoc.root.id) {
      handleAddChild(nodeId);
      return;
    }
    const newId = uid();
    let added = false;
    commitRootChange((draft) => {
      const info = findParent(draft, nodeId);
      if (!info) return false;
      info.parent.children.splice(info.index + 1, 0, { id: newId, text: '新同级主题', children: [] });
      added = true;
    });
    if (added) {
      setSelectedId(newId);
      setEditReq({ id: newId, seq: Date.now() });
    }
  };

  const handleDeleteNode = (nodeId: string) => {
    const curDoc = docRef.current;
    if (!curDoc || nodeId === curDoc.root.id) return;
    let nextSel = curDoc.root.id;
    let removed = false;
    commitRootChange((draft) => {
      const info = findParent(draft, nodeId);
      if (!info) return false;
      info.parent.children.splice(info.index, 1);
      nextSel = info.parent.id;
      removed = true;
    });
    if (removed) setSelectedId(nextSel);
  };

  const handleRenameNode = (nodeId: string, text: string) => {
    commitRootChange((draft) => {
      const n = findNode(draft, nodeId);
      if (!n || n.text === text) return false;
      n.text = text;
    });
  };

  const handleToggleCollapse = (nodeId: string) => {
    commitRootChange((draft) => {
      const n = findNode(draft, nodeId);
      if (!n) return false;
      n.collapsed = !n.collapsed;
    });
  };

  const handleReparent = (draggedId: string, targetParentId: string) => {
    const curDoc = docRef.current;
    if (!curDoc || draggedId === curDoc.root.id || draggedId === targetParentId) return;
    commitRootChange((draft) => {
      const dragged = findNode(draft, draggedId);
      if (!dragged || containsId(dragged, targetParentId)) return false;
      const info = findParent(draft, draggedId);
      const target = findNode(draft, targetParentId);
      if (!info || !target) return false;
      info.parent.children.splice(info.index, 1);
      target.collapsed = false;
      target.children.push(dragged);
    });
  };

  const handleCopyRef = async () => {
    if (!doc) return;
    const ok = await copyTextSafe(`[[mindmap:${doc.id}|${doc.title}]]`);
    pushToast(ok ? '已复制导图双链引用，可直接粘贴到笔记中' : '复制失败，请聚焦窗口后重试', ok ? 'success' : 'error');
  };

  const handleDeleteDoc = async () => {
    if (!doc) return;
    const targetDoc = doc;
    const targetId = targetDoc.id;
    setDeleteConfirmOpen(false);
    deletedIdsRef.current.add(targetId);
    pendingSaveDocRef.current = null;
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    activeDocIdRef.current = null;
    docRef.current = null;
    setDoc(null);
    try {
      await window.workbenchAPI.diagrams.remove('mindmap', targetId);
      pushToast('已删除思维导图', 'info');
      const next = await loadList();
      if (next.length > 0) openDoc(next[0].id);
      bumpDiagrams();
    } catch (err) {
      deletedIdsRef.current.delete(targetId);
      docRef.current = targetDoc;
      activeDocIdRef.current = targetId;
      setDoc(targetDoc);
      pushToast(`删除导图失败：${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  };

  const handleLayoutReady = useCallback((l: ComputedMindMapLayout) => {
    lastLayoutRef.current = l;
  }, []);

  return (
    <div className="h-full flex overflow-hidden">
      {/* Left List Sidebar */}
      <aside className="w-[228px] shrink-0 border-r border-border bg-sidebar flex flex-col">
        <div className="p-3 border-b border-border">
          <button type="button" onClick={handleCreateNew} className="wb-btn-primary w-full text-xs py-1.5">
            <Plus className="w-3.5 h-3.5" /> 新建思维导图
          </button>
        </div>
        <div className="px-2 py-2 max-h-[190px] shrink-0 overflow-y-auto border-b border-border">
          <KnowledgeFolders
            scope="mindmap"
            folders={folders}
            documentFolders={list.map((item) => item.folder)}
            activeFolder={activeFolder}
            allLabel="全部导图"
            onSelect={setActiveFolder}
            onCreate={handleCreateFolder}
            onDelete={handleDeleteFolder}
            onRename={handleRenameFolder}
            onMoveDocument={handleMoveDocument}
          />
        </div>
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {visibleList.length === 0 && <div className="px-2 py-3 text-xs text-txt-muted">当前文件夹暂无文档</div>}
          {visibleList.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => openDoc(item.id)}
              draggable
              title={`${item.title}（拖拽到文件夹可移动）`}
              onDragStart={(event) => startKnowledgeDocumentDrag(event, 'mindmap', item.id, item.folder)}
              className={`w-full p-2.5 rounded-xl text-left cursor-grab active:cursor-grabbing transition ${
                doc?.id === item.id ? 'bg-primary-soft text-primary' : 'hover:bg-hover text-txt'
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold truncate">
                <Network className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{item.title}</span>
              </div>
              <div className="text-[10px] text-txt-muted mt-1">{item.item_count} 个节点</div>
            </button>
          ))}
        </div>
      </aside>

      {/* Main Editor */}
      {doc ? (
        <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
          {/* Toolbar */}
          <div className="px-4 py-2 border-b border-border bg-card flex flex-wrap items-center justify-between gap-2">
            <input
              value={doc.title}
              onChange={(e) => {
                const next = { ...doc, title: e.target.value };
                setDoc(next);
                scheduleSave(next);
              }}
              className="bg-transparent text-sm font-bold text-txt focus:outline-none min-w-[140px] max-w-[260px]"
            />

            <div className="flex flex-wrap items-center gap-1.5">
              <button type="button" onClick={handleUndo} disabled={undoStack.length === 0} className="wb-btn-outline p-1.5" title="撤回">
                <Undo2 className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={handleRedo} disabled={redoStack.length === 0} className="wb-btn-outline p-1.5" title="重做">
                <Redo2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => selectedId && handleAddChild(selectedId)}
                disabled={!selectedId}
                className="wb-btn-outline py-1 px-2 text-xs"
              >
                <GitFork className="w-3.5 h-3.5" /> +子主题
              </button>
              <WbSelect
                value={doc.layout}
                onChange={(val) => {
                  const next = { ...doc, layout: val as MindMapLayout };
                  setDoc(next);
                  scheduleSave(next);
                }}
                options={[
                  { value: 'mindmap', label: '双向导图' },
                  { value: 'logic', label: '向右逻辑图' },
                  { value: 'org', label: '组织架构图' },
                ]}
                minPanelWidth={128}
                className="w-[106px]"
              />
              <WbSelect
                value={doc.theme}
                onChange={(val) => {
                  const next = { ...doc, theme: val as MindMapTheme };
                  setDoc(next);
                  scheduleSave(next);
                }}
                options={
                  [
                    { value: 'indigo', label: '靛蓝主题', dotClass: 'bg-indigo-500' },
                    { value: 'emerald', label: '翡翠主题', dotClass: 'bg-emerald-500' },
                    { value: 'amber', label: '琥珀主题', dotClass: 'bg-amber-500' },
                    { value: 'slate', label: '极简石板', dotClass: 'bg-slate-400' },
                  ] as WbSelectOption[]
                }
                minPanelWidth={128}
                className="w-[114px]"
              />
              <button
                type="button"
                onClick={() => {
                  setMdDraft(mindMapToMarkdown(doc.root));
                  setMdModalOpen(true);
                }}
                className="wb-btn-outline py-1 px-2 text-xs"
              >
                <FileCode2 className="w-3.5 h-3.5" /> MD 互转
              </button>
              <button
                type="button"
                onClick={() => {
                  if (lastLayoutRef.current) {
                    const svg = exportMindMapToSvgString(lastLayoutRef.current, effectiveTheme === 'dark');
                    downloadTextFile(svg, `${doc.title}.svg`);
                    pushToast('已导出 SVG 矢量图', 'success');
                  }
                }}
                className="wb-btn-outline py-1 px-2 text-xs"
              >
                <Download className="w-3.5 h-3.5" /> SVG
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (lastLayoutRef.current) {
                    try {
                      await downloadMindMapPng(lastLayoutRef.current, `${doc.title}.png`, effectiveTheme === 'dark');
                      pushToast('已导出高清 PNG 图片', 'success');
                    } catch (err) {
                      pushToast(`导出 PNG 失败：${err instanceof Error ? err.message : String(err)}`, 'error');
                    }
                  }
                }}
                className="wb-btn-outline py-1 px-2 text-xs"
              >
                <Download className="w-3.5 h-3.5" /> PNG
              </button>
              <button type="button" onClick={handleCopyRef} className="wb-btn-outline py-1 px-2 text-xs" title="复制双链插入笔记">
                <Copy className="w-3.5 h-3.5" /> 引用
              </button>
              <button type="button" title="移动到文件夹" aria-label="移动到文件夹"
                onClick={() => setMoveDocOpen(true)} className="wb-btn-outline p-1.5">
                <FolderInput className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={() => setDeleteConfirmOpen(true)} className="wb-btn-outline p-1.5 text-txt-muted hover:text-danger" title="删除导图">
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <MindMapCanvas
            docId={doc.id}
            root={doc.root}
            layout={doc.layout}
            theme={doc.theme}
            selectedId={selectedId}
            shortcutsDisabled={mdModalOpen || deleteConfirmOpen}
            onSelect={setSelectedId}
            onAddChild={handleAddChild}
            onAddSibling={handleAddSibling}
            onDeleteNode={handleDeleteNode}
            onRenameNode={handleRenameNode}
            onToggleCollapse={handleToggleCollapse}
            onReparent={handleReparent}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onLayoutReady={handleLayoutReady}
            editingRequestId={editReq}
          />
        </div>
      ) : (
        <div className="flex-1 flex items-center justify-center bg-app">
          <button type="button" onClick={handleCreateNew} className="wb-btn-primary">
            <Plus className="w-4 h-4" /> 创建第一张思维导图
          </button>
        </div>
      )}

      {/* Markdown import/export modal */}
      <Modal
        open={mdModalOpen}
        title="Markdown 大纲 ↔ 思维导图"
        maxWidthClass="max-w-xl"
        onClose={() => setMdModalOpen(false)}
      >
        <div className="space-y-4">
          <textarea
            rows={13}
            value={mdDraft}
            onChange={(e) => setMdDraft(e.target.value)}
            className="wb-input font-mono text-xs leading-relaxed"
          />
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={async () => {
                const ok = await copyTextSafe(mdDraft);
                pushToast(ok ? '已复制 Markdown 大纲' : '复制失败，请聚焦窗口后重试', ok ? 'success' : 'error');
              }}
              className="wb-btn-outline text-xs"
            >
              <Copy className="w-3.5 h-3.5" /> 复制大纲
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  if (!doc) return;
                  try {
                    await window.workbenchAPI.notes.create({
                      title: `${doc.title}（导图笔记）`,
                      folder: '学习笔记',
                      tags: ['导图转换'],
                      content: `${mdDraft}\n\n> 来源导图：[[mindmap:${doc.id}|${doc.title}]]\n`,
                    });
                    bumpNotes();
                    pushToast('已生成对应知识笔记', 'success');
                  } catch (err) {
                    pushToast(`转为笔记失败：${err instanceof Error ? err.message : String(err)}`, 'error');
                  }
                }}
                className="wb-btn-outline text-xs"
              >
                转为笔记
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!doc) return;
                  const newRoot = markdownToMindMap(mdDraft, doc.title);
                  commitRootChange((draft) => {
                    draft.text = newRoot.text;
                    draft.children = newRoot.children;
                  });
                  setSelectedId(doc.root.id);
                  setMdModalOpen(false);
                  pushToast('已从 Markdown 更新思维导图', 'success');
                }}
                className="wb-btn-primary text-xs"
              >
                应用到当前导图
              </button>
            </div>
          </div>
        </div>
      </Modal>

      {moveDocOpen && doc && (
        <KnowledgeMoveDialog title={doc.title} folders={folders}
          currentFolder={list.find((item) => item.id === doc.id)?.folder ?? ''}
          onMove={handleMoveDoc} onClose={() => setMoveDocOpen(false)} />
      )}

      <Modal
        open={deleteConfirmOpen}
        title="删除思维导图"
        maxWidthClass="max-w-sm"
        onClose={() => setDeleteConfirmOpen(false)}
      >
        <div className="space-y-4">
          <div className="text-xs text-txt-secondary leading-relaxed">
            确认永久删除思维导图「{doc?.title}」吗？删除后无法恢复。
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeleteConfirmOpen(false)}
              className="wb-btn-outline text-xs"
            >
              取消
            </button>
            <button type="button" onClick={handleDeleteDoc} className="wb-btn-danger text-xs">
              确认删除
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
