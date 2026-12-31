import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  addEdge,
  Background,
  BackgroundVariant,
  ConnectionMode,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  useEdgesState,
  useNodesState,
  type Connection,
  type Edge,
  type EdgeChange,
  type Node,
  type NodeChange,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  Copy,
  Database,
  Diamond,
  Download,
  FolderInput,
  GitBranch,
  LayoutGrid,
  Play,
  Plus,
  RectangleHorizontal,
  Redo2,
  StickyNote,
  Trash2,
  Undo2,
} from 'lucide-react';
import { Modal } from '../../components/common/Modal';
import { ALL_KNOWLEDGE_FOLDERS, KnowledgeFolders, KnowledgeMoveDialog, knowledgeFolderSelection, matchesKnowledgeFolder, rebaseKnowledgePath, startKnowledgeDocumentDrag } from '../../components/common/KnowledgeFolders';
import { WbSwitch } from '../../components/common/WbSwitch';
import { copyTextSafe } from '../../core/clipboard';
import { useAppStore } from '../../store/useAppStore';
import { useDataStore } from '../../store/useDataStore';
import type {
  DiagramMeta,
  FlowchartDocument,
  FlowEdgeItem,
  FlowNodeItem,
  FlowNodeType,
} from '../../types/workbench';
import { FLOW_NODE_TYPES } from './FlowNodes';
import { autoLayoutFlow, exportFlowElementPng, exportFlowElementSvg } from './flowLayout';

const PALETTE_ITEMS: Array<{ type: FlowNodeType; label: string; icon: React.ReactNode }> = [
  { type: 'startEnd', label: '开始 / 结束', icon: <Play className="w-3.5 h-3.5 text-indigo-500" /> },
  { type: 'process', label: '处理步骤', icon: <RectangleHorizontal className="w-3.5 h-3.5 text-slate-500" /> },
  { type: 'decision', label: '条件判断', icon: <Diamond className="w-3.5 h-3.5 text-amber-500" /> },
  { type: 'io', label: '输入 / 输出', icon: <RectangleHorizontal className="w-3.5 h-3.5 text-sky-500 -skew-x-12" /> },
  { type: 'database', label: '数据库', icon: <Database className="w-3.5 h-3.5 text-emerald-500" /> },
  { type: 'note', label: '注释便签', icon: <StickyNote className="w-3.5 h-3.5 text-yellow-500" /> },
  { type: 'group', label: '分组区域', icon: <LayoutGrid className="w-3.5 h-3.5 text-violet-500" /> },
];

export const FlowchartView: React.FC = () => {
  const pendingNavigation = useAppStore((s) => s.pendingNavigation);
  const consumePendingNavigation = useAppStore((s) => s.consumePendingNavigation);
  const effectiveTheme = useAppStore((s) => s.effectiveTheme);
  const pushToast = useAppStore((s) => s.pushToast);
  const diagramsVersion = useDataStore((s) => s.diagramsVersion);
  const bumpDiagrams = useDataStore((s) => s.bumpDiagrams);

  const [list, setList] = useState<DiagramMeta[]>([]);
  const [folders, setFolders] = useState<string[]>([]);
  const [activeFolder, setActiveFolder] = useState(ALL_KNOWLEDGE_FOLDERS);
  const [moveDocOpen, setMoveDocOpen] = useState(false);
  const [doc, setDoc] = useState<FlowchartDocument | null>(null);
  const [nodes, setNodes, rawOnNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, rawOnEdgesChange] = useEdgesState<Edge>([]);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [undoStack, setUndoStack] = useState<Array<{ nodes: Node[]; edges: Edge[] }>>([]);
  const [redoStack, setRedoStack] = useState<Array<{ nodes: Node[]; edges: Edge[] }>>([]);

  const flowWrapRef = useRef<HTMLDivElement>(null);
  const saveTimerRef = useRef<number | null>(null);
  const pendingSaveDocRef = useRef<FlowchartDocument | null>(null);
  const isDirtyRef = useRef(false);
  const openSeqRef = useRef(0);
  const docRef = useRef<FlowchartDocument | null>(null);
  const loadedDocIdRef = useRef<string | null>(null);
  const deletedIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    docRef.current = doc;
  }, [doc]);

  const flushPendingSave = useCallback(() => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const pending = pendingSaveDocRef.current;
    pendingSaveDocRef.current = null;
    isDirtyRef.current = false;
    if (pending && !deletedIdsRef.current.has(pending.id)) {
      window.workbenchAPI.diagrams.saveFlowchart(pending).catch(() => {});
    }
  }, []);

  useEffect(() => {
    window.addEventListener('beforeunload', flushPendingSave);
    return () => {
      window.removeEventListener('beforeunload', flushPendingSave);
      flushPendingSave();
    };
  }, [flushPendingSave]);

  const loadList = useCallback(async () => {
    const [items, folderList] = await Promise.all([
      window.workbenchAPI.diagrams.list('flowchart'),
      window.workbenchAPI.diagrams.listFolders('flowchart'),
    ]);
    setList(items);
    setFolders(folderList);
    return items;
  }, []);

  const normalizeFlowNodes = (rawNodes: FlowNodeItem[]): Node[] =>
    rawNodes.map((n) => ({
      ...(n as unknown as Node),
      zIndex: n.type === 'group' ? -1 : n.zIndex ?? 1,
      style:
        n.type === 'group'
          ? { background: 'transparent', border: 'none', padding: 0, width: 'auto', height: 'auto' }
          : n.style,
    }));

  const pushHistory = useCallback(() => {
    setUndoStack((s) => [
      ...s.slice(-29),
      {
        nodes: JSON.parse(JSON.stringify(nodes)) as Node[],
        edges: JSON.parse(JSON.stringify(edges)) as Edge[],
      },
    ]);
    setRedoStack([]);
  }, [nodes, edges]);

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((s) => [
      ...s,
      {
        nodes: JSON.parse(JSON.stringify(nodes)) as Node[],
        edges: JSON.parse(JSON.stringify(edges)) as Edge[],
      },
    ]);
    isDirtyRef.current = true;
    setNodes(prev.nodes);
    setEdges(prev.edges);
  }, [undoStack, nodes, edges, setNodes, setEdges]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((s) => s.slice(0, -1));
    setUndoStack((s) => [
      ...s,
      {
        nodes: JSON.parse(JSON.stringify(nodes)) as Node[],
        edges: JSON.parse(JSON.stringify(edges)) as Edge[],
      },
    ]);
    isDirtyRef.current = true;
    setNodes(next.nodes);
    setEdges(next.edges);
  }, [redoStack, nodes, edges, setNodes, setEdges]);

  const openDoc = useCallback(
    async (id: string) => {
      flushPendingSave();
      const seq = ++openSeqRef.current;
      try {
        const d = await window.workbenchAPI.diagrams.getFlowchart(id);
        if (seq !== openSeqRef.current) return;
        deletedIdsRef.current.delete(d.id);
        loadedDocIdRef.current = d.id;
        isDirtyRef.current = false;
        docRef.current = d;
        setDoc(d);
        setNodes(normalizeFlowNodes(d.nodes));
        setEdges(
          d.edges.map((e) => ({
            ...e,
            markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16 },
          })) as Edge[]
        );
        setSelectedNodeId(null);
        setSelectedEdgeId(null);
        setUndoStack([]);
        setRedoStack([]);
      } catch (err) {
        if (seq !== openSeqRef.current) return;
        pushToast(`无法打开流程图：${err instanceof Error ? err.message : String(err)}`, 'error');
      }
    },
    [flushPendingSave, setNodes, setEdges, pushToast]
  );

  useEffect(() => {
    loadList().then((items) => {
      const nav = consumePendingNavigation();
      if (nav?.module === 'flowchart' && nav.diagramId) {
        openDoc(nav.diagramId);
        return;
      }
      if (!docRef.current && items.length > 0) openDoc(items[0].id);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [diagramsVersion]);

  useEffect(() => {
    if (pendingNavigation?.module !== 'flowchart') return;
    const nav = consumePendingNavigation();
    if (nav?.diagramId) {
      openDoc(nav.diagramId);
    }
  }, [pendingNavigation, consumePendingNavigation, openDoc]);

  // Listen to inline double-click node renames
  useEffect(() => {
    const onRename = (e: Event) => {
      const detail = (e as CustomEvent<{ id: string; label: string }>).detail;
      pushHistory();
      isDirtyRef.current = true;
      setNodes((nds) =>
        nds.map((n) => (n.id === detail.id ? { ...n, data: { ...n.data, label: detail.label } } : n))
      );
    };
    window.addEventListener('flowchart-node-rename', onRename);
    return () => window.removeEventListener('flowchart-node-rename', onRename);
  }, [setNodes, pushHistory]);

  const onNodesChange = useCallback(
    (changes: NodeChange[]) => {
      if (changes.some((c) => c.type !== 'select' && c.type !== 'dimensions')) {
        if (changes.some((c) => c.type === 'remove')) {
          pushHistory();
        }
        isDirtyRef.current = true;
      }
      rawOnNodesChange(changes);
    },
    [rawOnNodesChange, pushHistory]
  );

  const onEdgesChange = useCallback(
    (changes: EdgeChange[]) => {
      if (changes.some((c) => c.type !== 'select')) {
        if (changes.some((c) => c.type === 'remove')) {
          pushHistory();
        }
        isDirtyRef.current = true;
      }
      rawOnEdgesChange(changes);
    },
    [rawOnEdgesChange, pushHistory]
  );

  // Auto-save only when real dirty edits occur
  useEffect(() => {
    if (!doc || loadedDocIdRef.current !== doc.id || deletedIdsRef.current.has(doc.id) || !isDirtyRef.current) {
      return;
    }
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    const targetId = doc.id;
    const nextDoc: FlowchartDocument = {
      ...doc,
      nodes: nodes.map((n) => ({
        id: n.id,
        type: (n.type as FlowNodeType) || 'process',
        position: n.position,
        data: n.data as FlowNodeItem['data'],
        width: n.width,
        height: n.height,
        zIndex: n.zIndex,
      })),
      edges: edges.map((e) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        sourceHandle: e.sourceHandle,
        targetHandle: e.targetHandle,
        label: typeof e.label === 'string' ? e.label : undefined,
        type: e.type || 'smoothstep',
        animated: e.animated,
      })) as FlowEdgeItem[],
      updatedAt: new Date().toISOString(),
    };
    pendingSaveDocRef.current = nextDoc;
    saveTimerRef.current = window.setTimeout(async () => {
      saveTimerRef.current = null;
      pendingSaveDocRef.current = null;
      isDirtyRef.current = false;
      if (loadedDocIdRef.current !== targetId || deletedIdsRef.current.has(targetId)) return;
      try {
        await window.workbenchAPI.diagrams.saveFlowchart(nextDoc);
        loadList().catch(() => {});
      } catch (err) {
        pushToast(`保存流程图失败：${err instanceof Error ? err.message : String(err)}`, 'error');
      }
    }, 450);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodes, edges, doc?.title]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (deleteConfirmOpen || document.querySelector('[role="dialog"]')) return;
      const active = document.activeElement as HTMLElement | null;
      if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable)) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [deleteConfirmOpen, handleUndo, handleRedo]);

  const onConnect = useCallback(
    (connection: Connection) => {
      pushHistory();
      isDirtyRef.current = true;
      setEdges((eds) =>
        addEdge(
          {
            ...connection,
            type: 'smoothstep',
            markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16 },
          },
          eds
        )
      );
    },
    [setEdges, pushHistory]
  );

  const handleAddNode = (type: FlowNodeType, label: string) => {
    pushHistory();
    isDirtyRef.current = true;
    const id = `n-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    const offset = (nodes.length % 6) * 28;
    const newNode: Node = {
      id,
      type,
      selected: true,
      position: { x: 220 + offset, y: 120 + offset },
      data: { label },
      zIndex: type === 'group' ? -1 : 1,
      style:
        type === 'group'
          ? { background: 'transparent', border: 'none', padding: 0, width: 'auto', height: 'auto' }
          : undefined,
    };
    setNodes((nds) => [...nds.map((n) => ({ ...n, selected: false })), newNode]);
    setSelectedNodeId(id);
    setSelectedEdgeId(null);
  };

  const visibleList = list.filter((item) => matchesKnowledgeFolder(item.folder, activeFolder));
  const handleCreateFolder = async (folder: string) => {
    const created = await window.workbenchAPI.diagrams.createFolder('flowchart', folder);
    await loadList();
    setActiveFolder(created);
    pushToast('已新建文件夹', 'success');
  };
  const handleDeleteFolder = async (folder: string) => {
    await window.workbenchAPI.diagrams.deleteFolder('flowchart', folder);
    if (activeFolder === folder) setActiveFolder(ALL_KNOWLEDGE_FOLDERS);
    await loadList();
    pushToast('已删除文件夹', 'success');
  };
  const handleRenameFolder = async (folder: string, name: string) => {
    const renamed = await window.workbenchAPI.diagrams.renameFolder('flowchart', folder, name);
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
    await window.workbenchAPI.diagrams.move('flowchart', id, folder);
    await loadList();
    setActiveFolder(knowledgeFolderSelection(folder));
    bumpDiagrams();
    pushToast('已移动流程图', 'success');
  };
  const handleMoveDoc = async (folder: string) => {
    if (doc) await handleMoveDocument(doc.id, folder);
  };

  const handleCreateNew = async () => {
    flushPendingSave();
    const id = `fc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    const now = new Date().toISOString();
    const newDoc: FlowchartDocument = {
      id,
      title: '新建流程图',
      kind: 'flowchart',
      tags: [],
      createdAt: now,
      updatedAt: now,
      nodes: [
        { id: 's1', type: 'startEnd', position: { x: 260, y: 60 }, data: { label: '开始' } },
        { id: 'p1', type: 'process', position: { x: 245, y: 170 }, data: { label: '核心步骤' } },
        { id: 'e1', type: 'startEnd', position: { x: 260, y: 290 }, data: { label: '结束' } },
      ],
      edges: [
        { id: 'edge-1', source: 's1', target: 'p1', type: 'smoothstep' },
        { id: 'edge-2', source: 'p1', target: 'e1', type: 'smoothstep' },
      ],
    };
    try {
      const saved = await window.workbenchAPI.diagrams.saveFlowchart(newDoc, activeFolder === ALL_KNOWLEDGE_FOLDERS ? '' : activeFolder);
      await loadList();
      await openDoc(saved.id);
      bumpDiagrams();
    } catch (err) {
      pushToast(`创建流程图失败：${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  };

  const selectedNode = nodes.find((n) => n.id === selectedNodeId) || null;
  const selectedEdge = edges.find((e) => e.id === selectedEdgeId) || null;

  const handleCopyRef = async () => {
    if (!doc) return;
    const ok = await copyTextSafe(`[[flowchart:${doc.id}|${doc.title}]]`);
    pushToast(ok ? '已复制流程图双链引用，可直接粘贴到笔记中' : '复制失败，请聚焦窗口后重试', ok ? 'success' : 'error');
  };

  const handleDeleteDoc = async () => {
    if (!doc) return;
    const targetDoc = doc;
    const targetId = targetDoc.id;
    setDeleteConfirmOpen(false);
    deletedIdsRef.current.add(targetId);
    pendingSaveDocRef.current = null;
    isDirtyRef.current = false;
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    loadedDocIdRef.current = null;
    docRef.current = null;
    setDoc(null);
    try {
      await window.workbenchAPI.diagrams.remove('flowchart', targetId);
      pushToast('已删除流程图', 'info');
      const next = await loadList();
      if (next.length > 0) openDoc(next[0].id);
      bumpDiagrams();
    } catch (err) {
      deletedIdsRef.current.delete(targetId);
      loadedDocIdRef.current = targetId;
      docRef.current = targetDoc;
      setDoc(targetDoc);
      pushToast(`删除流程图失败：${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  };

  const handleAutoLayout = (dir: 'TB' | 'LR') => {
    pushHistory();
    isDirtyRef.current = true;
    const laid = autoLayoutFlow(nodes, edges, dir);
    setNodes([...laid.nodes]);
    pushToast(dir === 'TB' ? '已自动纵向排版' : '已自动横向排版', 'success');
  };

  return (
    <div className="h-full flex overflow-hidden">
      {/* Left sidebar: list + shape palette */}
      <aside className="w-[232px] shrink-0 border-r border-border bg-sidebar flex flex-col overflow-hidden">
        <div className="p-3 border-b border-border">
          <button type="button" onClick={handleCreateNew} className="wb-btn-primary w-full text-xs py-1.5">
            <Plus className="w-3.5 h-3.5" /> 新建流程图
          </button>
        </div>

        <div className="px-2 py-2 max-h-[190px] shrink-0 overflow-y-auto border-b border-border">
          <KnowledgeFolders
            scope="flowchart"
            folders={folders}
            documentFolders={list.map((item) => item.folder)}
            activeFolder={activeFolder}
            allLabel="全部流程图"
            onSelect={setActiveFolder}
            onCreate={handleCreateFolder}
            onDelete={handleDeleteFolder}
            onRename={handleRenameFolder}
            onMoveDocument={handleMoveDocument}
          />
        </div>
        <div className="p-2 max-h-[190px] overflow-y-auto border-b border-border space-y-1">
          {visibleList.length === 0 && <div className="px-2 py-3 text-xs text-txt-muted">当前文件夹暂无文档</div>}
          {visibleList.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => openDoc(item.id)}
              draggable
              title={`${item.title}（拖拽到文件夹可移动）`}
              onDragStart={(event) => startKnowledgeDocumentDrag(event, 'flowchart', item.id, item.folder)}
              className={`w-full p-2 rounded-xl text-left cursor-grab active:cursor-grabbing transition ${
                doc?.id === item.id ? 'bg-primary-soft text-primary' : 'hover:bg-hover text-txt'
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold truncate">
                <GitBranch className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{item.title}</span>
              </div>
              <div className="text-[10px] text-txt-muted mt-0.5">{item.item_count} 个图形</div>
            </button>
          ))}
        </div>

        <div className="p-3 flex-1 overflow-y-auto">
          <div className="text-[11px] font-semibold text-txt-muted uppercase tracking-wider mb-2">
            点击添加图形
          </div>
          <div className="space-y-1.5">
            {PALETTE_ITEMS.map((item) => (
              <button
                key={item.type}
                type="button"
                disabled={!doc}
                onClick={() => handleAddNode(item.type, item.label)}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl border border-border bg-card hover:bg-hover hover:border-border-strong text-xs font-medium text-txt transition disabled:opacity-40"
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
          </div>
        </div>
      </aside>

      {/* Main Canvas */}
      {doc ? (
        <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
          <div className="px-4 py-2 border-b border-border bg-card flex flex-wrap items-center justify-between gap-2">
            <input
              value={doc.title}
              onChange={(e) => {
                isDirtyRef.current = true;
                setDoc({ ...doc, title: e.target.value });
              }}
              className="bg-transparent text-sm font-bold text-txt focus:outline-none flex-1 min-w-[160px] truncate"
            />
            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <button type="button" onClick={handleUndo} disabled={undoStack.length === 0} className="wb-btn-outline p-1.5" title="撤回">
                <Undo2 className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={handleRedo} disabled={redoStack.length === 0} className="wb-btn-outline p-1.5" title="重做">
                <Redo2 className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={() => handleAutoLayout('TB')} className="wb-btn-outline py-1 px-2 text-xs">
                纵向排版
              </button>
              <button type="button" onClick={() => handleAutoLayout('LR')} className="wb-btn-outline py-1 px-2 text-xs">
                横向排版
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (flowWrapRef.current) {
                    try {
                      await exportFlowElementSvg(
                        flowWrapRef.current,
                        `${doc.title}.svg`,
                        effectiveTheme === 'dark' ? '#0f1117' : '#f7f8fa',
                        nodes
                      );
                      pushToast('已导出 SVG 矢量图', 'success');
                    } catch (err) {
                      pushToast(`导出 SVG 失败：${err instanceof Error ? err.message : String(err)}`, 'error');
                    }
                  }
                }}
                className="wb-btn-outline py-1 px-2 text-xs"
              >
                <Download className="w-3.5 h-3.5" /> SVG
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (flowWrapRef.current) {
                    try {
                      await exportFlowElementPng(
                        flowWrapRef.current,
                        `${doc.title}.png`,
                        effectiveTheme === 'dark' ? '#0f1117' : '#f7f8fa',
                        nodes
                      );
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
              <button type="button" onClick={handleCopyRef} className="wb-btn-outline py-1 px-2 text-xs">
                <Copy className="w-3.5 h-3.5" /> 引用
              </button>
              <button type="button" title="移动到文件夹" aria-label="移动到文件夹"
                onClick={() => setMoveDocOpen(true)} className="wb-btn-outline p-1.5">
                <FolderInput className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={() => setDeleteConfirmOpen(true)} title="删除流程图" className="wb-btn-outline p-1.5 text-txt-muted hover:text-danger">
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div ref={flowWrapRef} className="flex-1 min-h-0">
            <ReactFlow
              key={doc.id}
              nodes={nodes}
              edges={edges}
              nodeTypes={FLOW_NODE_TYPES}
              connectionMode={ConnectionMode.Loose}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onConnect={onConnect}
              onNodeClick={(_e, node) => {
                setSelectedNodeId(node.id);
                setSelectedEdgeId(null);
              }}
              onEdgeClick={(_e, edge) => {
                setSelectedEdgeId(edge.id);
                setSelectedNodeId(null);
              }}
              onPaneClick={() => {
                setSelectedNodeId(null);
                setSelectedEdgeId(null);
              }}
              snapToGrid
              snapGrid={[15, 15]}
              fitView
              deleteKeyCode={['Delete', 'Backspace']}
              colorMode={effectiveTheme}
            >
              <Background variant={BackgroundVariant.Dots} gap={18} size={1} />
              <MiniMap zoomable pannable />
              <Controls />
            </ReactFlow>
          </div>
        </div>
      ) : (
        <div className="flex-1 flex items-center justify-center bg-app">
          <button type="button" onClick={handleCreateNew} className="wb-btn-primary">
            <Plus className="w-4 h-4" /> 创建第一张流程图
          </button>
        </div>
      )}

      {/* Right Property Inspector (when node or edge selected) */}
      {(selectedNode || selectedEdge) && (
        <aside className="w-[240px] shrink-0 border-l border-border bg-card p-4 space-y-4 overflow-y-auto">
          <div className="text-xs font-semibold text-txt-muted uppercase tracking-wider">
            {selectedNode ? '图形属性' : '连线属性'}
          </div>

          {selectedNode && (
            <>
              <div>
                <label className="text-xs text-txt-muted block mb-1">文字内容</label>
                <input
                  value={String(selectedNode.data?.label || '')}
                  onChange={(e) => {
                    const val = e.target.value;
                    isDirtyRef.current = true;
                    setNodes((nds) =>
                      nds.map((n) => (n.id === selectedNode.id ? { ...n, data: { ...n.data, label: val } } : n))
                    );
                  }}
                  className="wb-input text-xs"
                />
              </div>

              <div>
                <label className="text-xs text-txt-muted block mb-1.5">填充颜色</label>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    title="默认主题色"
                    onClick={() => {
                      pushHistory();
                      isDirtyRef.current = true;
                      setNodes((nds) =>
                        nds.map((n) =>
                          n.id === selectedNode.id
                            ? {
                                ...n,
                                data: {
                                  ...n.data,
                                  fill: undefined,
                                  textColor: undefined,
                                },
                              }
                            : n
                        )
                      );
                    }}
                    className="w-6 h-6 rounded-full border border-border-strong bg-card text-[10px] text-txt-muted hover:scale-110 transition flex items-center justify-center"
                  >
                    ↻
                  </button>
                  {['#4f46e5', '#10b981', '#f59e0b', '#0ea5e9', '#ef4444', '#fef9c3', '#ffffff', '#1e2230'].map(
                    (color) => (
                      <button
                        key={color}
                        type="button"
                        onClick={() => {
                          pushHistory();
                          isDirtyRef.current = true;
                          setNodes((nds) =>
                            nds.map((n) =>
                              n.id === selectedNode.id
                                ? {
                                    ...n,
                                    data: {
                                      ...n.data,
                                      fill: color,
                                      textColor:
                                        color === '#ffffff' || color === '#fef9c3' ? '#171a23' : '#ffffff',
                                    },
                                  }
                                : n
                            )
                          );
                        }}
                        style={{ background: color }}
                        className="w-6 h-6 rounded-full border border-border-strong hover:scale-110 transition"
                      />
                    )
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  pushHistory();
                  isDirtyRef.current = true;
                  setNodes((nds) => nds.filter((n) => n.id !== selectedNode.id));
                  setEdges((eds) => eds.filter((e) => e.source !== selectedNode.id && e.target !== selectedNode.id));
                  setSelectedNodeId(null);
                }}
                className="wb-btn-outline w-full text-xs text-danger hover:border-danger"
              >
                <Trash2 className="w-3.5 h-3.5" /> 删除图形
              </button>
            </>
          )}

          {selectedEdge && (
            <>
              <div>
                <label className="text-xs text-txt-muted block mb-1">条件 / 标注文字</label>
                <input
                  value={typeof selectedEdge.label === 'string' ? selectedEdge.label : ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    isDirtyRef.current = true;
                    setEdges((eds) => eds.map((ed) => (ed.id === selectedEdge.id ? { ...ed, label: val } : ed)));
                  }}
                  placeholder="例如：是 / 否 / 成功"
                  className="wb-input text-xs"
                />
              </div>

              <div className="flex items-center justify-between gap-2 text-xs text-txt-secondary">
                <span>流动虚线动画</span>
                <WbSwitch
                  checked={Boolean(selectedEdge.animated)}
                  onChange={(checked) => {
                    pushHistory();
                    isDirtyRef.current = true;
                    setEdges((eds) =>
                      eds.map((ed) => (ed.id === selectedEdge.id ? { ...ed, animated: checked } : ed))
                    );
                  }}
                  ariaLabel="流动虚线动画"
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  pushHistory();
                  isDirtyRef.current = true;
                  setEdges((eds) => eds.filter((ed) => ed.id !== selectedEdge.id));
                  setSelectedEdgeId(null);
                }}
                className="wb-btn-outline w-full text-xs text-danger hover:border-danger"
              >
                <Trash2 className="w-3.5 h-3.5" /> 删除连线
              </button>
            </>
          )}
        </aside>
      )}

      {moveDocOpen && doc && (
        <KnowledgeMoveDialog title={doc.title} folders={folders}
          currentFolder={list.find((item) => item.id === doc.id)?.folder ?? ''}
          onMove={handleMoveDoc} onClose={() => setMoveDocOpen(false)} />
      )}

      <Modal
        open={deleteConfirmOpen}
        title="删除流程图"
        maxWidthClass="max-w-sm"
        onClose={() => setDeleteConfirmOpen(false)}
      >
        <div className="space-y-4">
          <div className="text-xs text-txt-secondary leading-relaxed">
            确认永久删除流程图「{doc?.title}」吗？删除后无法恢复。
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
