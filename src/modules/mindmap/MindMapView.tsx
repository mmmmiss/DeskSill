import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Copy,
  Download,
  FileCode2,
  GitFork,
  Network,
  Plus,
  Redo2,
  Trash2,
  Undo2,
} from 'lucide-react';
import { Modal } from '../../components/common/Modal';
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

function cloneTree(node: MindMapNode): MindMapNode {
  return JSON.parse(JSON.stringify(node)) as MindMapNode;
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
  const consumePendingNavigation = useAppStore((s) => s.consumePendingNavigation);
  const effectiveTheme = useAppStore((s) => s.effectiveTheme);
  const pushToast = useAppStore((s) => s.pushToast);
  const diagramsVersion = useDataStore((s) => s.diagramsVersion);
  const bumpDiagrams = useDataStore((s) => s.bumpDiagrams);

  const [list, setList] = useState<DiagramMeta[]>([]);
  const [doc, setDoc] = useState<MindMapDocument | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editReq, setEditReq] = useState<{ id: string; seq: number } | null>(null);

  const [undoStack, setUndoStack] = useState<MindMapNode[]>([]);
  const [redoStack, setRedoStack] = useState<MindMapNode[]>([]);
  const lastLayoutRef = useRef<ComputedMindMapLayout | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const activeDocIdRef = useRef<string | null>(null);
  const deletedIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    activeDocIdRef.current = doc?.id ?? null;
  }, [doc]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, []);

  const [mdModalOpen, setMdModalOpen] = useState(false);
  const [mdDraft, setMdDraft] = useState('');

  const loadList = useCallback(async () => {
    const items = await window.workbenchAPI.diagrams.list('mindmap');
    setList(items);
    return items;
  }, []);

  const openDoc = useCallback(async (id: string) => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    try {
      const d = await window.workbenchAPI.diagrams.getMindMap(id);
      deletedIdsRef.current.delete(d.id);
      activeDocIdRef.current = d.id;
      setDoc(d);
      setSelectedId(d.root.id);
      setUndoStack([]);
      setRedoStack([]);
    } catch (err) {
      pushToast(`无法打开导图：${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  }, [pushToast]);

  useEffect(() => {
    loadList().then((items) => {
      const nav = consumePendingNavigation();
      if (nav?.module === 'mindmap' && nav.diagramId) {
        openDoc(nav.diagramId);
        return;
      }
      if (!doc && items.length > 0) openDoc(items[0].id);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [diagramsVersion]);

  const scheduleSave = (nextDoc: MindMapDocument) => {
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    const targetId = nextDoc.id;
    saveTimerRef.current = window.setTimeout(async () => {
      saveTimerRef.current = null;
      if (deletedIdsRef.current.has(targetId) || activeDocIdRef.current !== targetId) {
        return;
      }
      try {
        await window.workbenchAPI.diagrams.saveMindMap(nextDoc);
        loadList();
      } catch (err) {
        pushToast(`保存导图失败：${err instanceof Error ? err.message : String(err)}`, 'error');
      }
    }, 350);
  };

  const commitRootChange = (updater: (draft: MindMapNode) => void) => {
    if (!doc) return;
    const prevSnapshot = cloneTree(doc.root);
    const nextRoot = cloneTree(doc.root);
    updater(nextRoot);
    setUndoStack((s) => [...s.slice(-39), prevSnapshot]);
    setRedoStack([]);
    const nextDoc = { ...doc, root: nextRoot, updatedAt: new Date().toISOString() };
    setDoc(nextDoc);
    scheduleSave(nextDoc);
  };

  const handleUndo = () => {
    if (!doc || undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((s) => [...s, cloneTree(doc.root)]);
    const nextDoc = { ...doc, root: prev };
    setDoc(nextDoc);
    scheduleSave(nextDoc);
  };

  const handleRedo = () => {
    if (!doc || redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((s) => s.slice(0, -1));
    setUndoStack((s) => [...s, cloneTree(doc.root)]);
    const nextDoc = { ...doc, root: next };
    setDoc(nextDoc);
    scheduleSave(nextDoc);
  };

  const handleCreateNew = async () => {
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
    const saved = await window.workbenchAPI.diagrams.saveMindMap(newDoc);
    await loadList();
    setDoc(saved);
    setSelectedId(saved.root.id);
    setUndoStack([]);
    setRedoStack([]);
    bumpDiagrams();
  };

  const handleAddChild = (parentId: string) => {
    const newId = uid();
    commitRootChange((draft) => {
      const parent = findNode(draft, parentId);
      if (parent) {
        parent.collapsed = false;
        parent.children.push({ id: newId, text: '新子主题', children: [] });
      }
    });
    setSelectedId(newId);
    setEditReq({ id: newId, seq: Date.now() });
  };

  const handleAddSibling = (nodeId: string) => {
    if (!doc) return;
    if (nodeId === doc.root.id) {
      handleAddChild(nodeId);
      return;
    }
    const newId = uid();
    commitRootChange((draft) => {
      const info = findParent(draft, nodeId);
      if (info) {
        info.parent.children.splice(info.index + 1, 0, { id: newId, text: '新同级主题', children: [] });
      }
    });
    setSelectedId(newId);
    setEditReq({ id: newId, seq: Date.now() });
  };

  const handleDeleteNode = (nodeId: string) => {
    if (!doc || nodeId === doc.root.id) return;
    let nextSel = doc.root.id;
    commitRootChange((draft) => {
      const info = findParent(draft, nodeId);
      if (info) {
        info.parent.children.splice(info.index, 1);
        nextSel = info.parent.id;
      }
    });
    setSelectedId(nextSel);
  };

  const handleRenameNode = (nodeId: string, text: string) => {
    commitRootChange((draft) => {
      const n = findNode(draft, nodeId);
      if (n) n.text = text;
    });
  };

  const handleToggleCollapse = (nodeId: string) => {
    commitRootChange((draft) => {
      const n = findNode(draft, nodeId);
      if (n) n.collapsed = !n.collapsed;
    });
  };

  const handleReparent = (draggedId: string, targetParentId: string) => {
    if (!doc || draggedId === doc.root.id || draggedId === targetParentId) return;
    commitRootChange((draft) => {
      const dragged = findNode(draft, draggedId);
      if (!dragged || containsId(dragged, targetParentId)) return;
      const info = findParent(draft, draggedId);
      const target = findNode(draft, targetParentId);
      if (!info || !target) return;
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
    const targetId = doc.id;
    deletedIdsRef.current.add(targetId);
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    activeDocIdRef.current = null;
    setDoc(null);
    try {
      await window.workbenchAPI.diagrams.remove('mindmap', targetId);
      pushToast('已删除思维导图', 'info');
      const next = await loadList();
      if (next.length > 0) openDoc(next[0].id);
      bumpDiagrams();
    } catch (err) {
      pushToast(`删除导图失败：${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  };

  return (
    <div className="h-full flex overflow-hidden">
      {/* Left List Sidebar */}
      <aside className="w-[228px] shrink-0 border-r border-border bg-sidebar flex flex-col">
        <div className="p-3 border-b border-border">
          <button type="button" onClick={handleCreateNew} className="wb-btn-primary w-full text-xs py-1.5">
            <Plus className="w-3.5 h-3.5" /> 新建思维导图
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {list.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => openDoc(item.id)}
              className={`w-full p-2.5 rounded-xl text-left transition ${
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
              <button type="button" onClick={handleUndo} disabled={undoStack.length === 0} className="wb-btn-outline p-1.5" title="撤回 (Ctrl+Z)">
                <Undo2 className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={handleRedo} disabled={redoStack.length === 0} className="wb-btn-outline p-1.5" title="重做 (Ctrl+Y)">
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
              <select
                value={doc.layout}
                onChange={(e) => {
                  const next = { ...doc, layout: e.target.value as MindMapLayout };
                  setDoc(next);
                  scheduleSave(next);
                }}
                className="wb-input py-1 px-2 text-xs w-auto"
              >
                <option value="mindmap">双向导图</option>
                <option value="logic">向右逻辑图</option>
                <option value="org">组织架构图</option>
              </select>
              <select
                value={doc.theme}
                onChange={(e) => {
                  const next = { ...doc, theme: e.target.value as MindMapTheme };
                  setDoc(next);
                  scheduleSave(next);
                }}
                className="wb-input py-1 px-2 text-xs w-auto"
              >
                <option value="indigo">靛蓝主题</option>
                <option value="emerald">翡翠主题</option>
                <option value="amber">琥珀主题</option>
                <option value="slate">极简石板</option>
              </select>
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
                    await downloadMindMapPng(lastLayoutRef.current, `${doc.title}.png`, effectiveTheme === 'dark');
                    pushToast('已导出高清 PNG 图片', 'success');
                  }
                }}
                className="wb-btn-outline py-1 px-2 text-xs"
              >
                <Download className="w-3.5 h-3.5" /> PNG
              </button>
              <button type="button" onClick={handleCopyRef} className="wb-btn-outline py-1 px-2 text-xs" title="复制双链插入笔记">
                <Copy className="w-3.5 h-3.5" /> 引用
              </button>
              <button type="button" onClick={handleDeleteDoc} className="wb-btn-outline p-1.5 text-txt-muted hover:text-danger" title="删除导图">
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <MindMapCanvas
            root={doc.root}
            layout={doc.layout}
            theme={doc.theme}
            selectedId={selectedId}
            onSelect={setSelectedId}
            onAddChild={handleAddChild}
            onAddSibling={handleAddSibling}
            onDeleteNode={handleDeleteNode}
            onRenameNode={handleRenameNode}
            onToggleCollapse={handleToggleCollapse}
            onReparent={handleReparent}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onLayoutReady={(l) => {
              lastLayoutRef.current = l;
            }}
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
        subtitle="可直接复制生成的 Markdown 大纲，或粘贴新大纲一键覆盖重构导图"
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
                  await window.workbenchAPI.notes.create({
                    title: `${doc.title}（导图笔记）`,
                    folder: '学习笔记',
                    tags: ['导图转换'],
                    content: `${mdDraft}\n\n> 来源导图：[[mindmap:${doc.id}|${doc.title}]]\n`,
                  });
                  pushToast('已生成对应知识笔记！', 'success');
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
    </div>
  );
};
