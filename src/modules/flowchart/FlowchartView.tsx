import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  addEdge,
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  useEdgesState,
  useNodesState,
  type Connection,
  type Edge,
  type Node,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  Copy,
  Database,
  Diamond,
  Download,
  GitBranch,
  LayoutGrid,
  Play,
  Plus,
  RectangleHorizontal,
  StickyNote,
  Trash2,
} from 'lucide-react';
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
  const consumePendingNavigation = useAppStore((s) => s.consumePendingNavigation);
  const effectiveTheme = useAppStore((s) => s.effectiveTheme);
  const pushToast = useAppStore((s) => s.pushToast);
  const diagramsVersion = useDataStore((s) => s.diagramsVersion);
  const bumpDiagrams = useDataStore((s) => s.bumpDiagrams);

  const [list, setList] = useState<DiagramMeta[]>([]);
  const [doc, setDoc] = useState<FlowchartDocument | null>(null);
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);

  const flowWrapRef = useRef<HTMLDivElement>(null);
  const saveTimerRef = useRef<number | null>(null);
  const loadedDocIdRef = useRef<string | null>(null);
  const deletedIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, []);

  const loadList = useCallback(async () => {
    const items = await window.workbenchAPI.diagrams.list('flowchart');
    setList(items);
    return items;
  }, []);

  const openDoc = useCallback(
    async (id: string) => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      try {
        const d = await window.workbenchAPI.diagrams.getFlowchart(id);
        deletedIdsRef.current.delete(d.id);
        loadedDocIdRef.current = d.id;
        setDoc(d);
        setNodes(d.nodes as unknown as Node[]);
        setEdges(
          d.edges.map((e) => ({
            ...e,
            markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16 },
          })) as Edge[]
        );
        setSelectedNodeId(null);
        setSelectedEdgeId(null);
      } catch (err) {
        pushToast(`无法打开流程图：${err instanceof Error ? err.message : String(err)}`, 'error');
      }
    },
    [setNodes, setEdges, pushToast]
  );

  useEffect(() => {
    loadList().then((items) => {
      const nav = consumePendingNavigation();
      if (nav?.module === 'flowchart' && nav.diagramId) {
        openDoc(nav.diagramId);
        return;
      }
      if (!doc && items.length > 0) openDoc(items[0].id);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [diagramsVersion]);

  // Listen to inline double-click node renames
  useEffect(() => {
    const onRename = (e: Event) => {
      const detail = (e as CustomEvent<{ id: string; label: string }>).detail;
      setNodes((nds) =>
        nds.map((n) => (n.id === detail.id ? { ...n, data: { ...n.data, label: detail.label } } : n))
      );
    };
    window.addEventListener('flowchart-node-rename', onRename);
    return () => window.removeEventListener('flowchart-node-rename', onRename);
  }, [setNodes]);

  // Auto-save whenever nodes/edges/title change
  useEffect(() => {
    if (!doc || loadedDocIdRef.current !== doc.id || deletedIdsRef.current.has(doc.id)) return;
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    const targetId = doc.id;
    saveTimerRef.current = window.setTimeout(async () => {
      saveTimerRef.current = null;
      if (loadedDocIdRef.current !== targetId || deletedIdsRef.current.has(targetId)) return;
      const nextDoc: FlowchartDocument = {
        ...doc,
        nodes: nodes.map((n) => ({
          id: n.id,
          type: (n.type as FlowNodeType) || 'process',
          position: n.position,
          data: n.data as FlowNodeItem['data'],
          width: n.width,
          height: n.height,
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
      try {
        await window.workbenchAPI.diagrams.saveFlowchart(nextDoc);
        loadList();
      } catch (err) {
        pushToast(`保存流程图失败：${err instanceof Error ? err.message : String(err)}`, 'error');
      }
    }, 450);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodes, edges, doc?.title]);

  const onConnect = useCallback(
    (connection: Connection) => {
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
    [setEdges]
  );

  const handleAddNode = (type: FlowNodeType, label: string) => {
    const id = `n-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    const offset = (nodes.length % 6) * 28;
    const newNode: Node = {
      id,
      type,
      position: { x: 220 + offset, y: 120 + offset },
      data: { label },
      zIndex: type === 'group' ? -1 : 1,
    };
    setNodes((nds) => [...nds, newNode]);
    setSelectedNodeId(id);
    setSelectedEdgeId(null);
  };

  const handleCreateNew = async () => {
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
    const saved = await window.workbenchAPI.diagrams.saveFlowchart(newDoc);
    await loadList();
    await openDoc(saved.id);
    bumpDiagrams();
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
    const targetId = doc.id;
    deletedIdsRef.current.add(targetId);
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    loadedDocIdRef.current = null;
    setDoc(null);
    try {
      await window.workbenchAPI.diagrams.remove('flowchart', targetId);
      pushToast('已删除流程图', 'info');
      const next = await loadList();
      if (next.length > 0) openDoc(next[0].id);
      bumpDiagrams();
    } catch (err) {
      pushToast(`删除流程图失败：${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  };

  const handleAutoLayout = (dir: 'TB' | 'LR') => {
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

        <div className="p-2 max-h-[190px] overflow-y-auto border-b border-border space-y-1">
          {list.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => openDoc(item.id)}
              className={`w-full p-2 rounded-xl text-left transition ${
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
          <p className="text-[11px] text-txt-muted mt-3 leading-relaxed">
            提示：拖动图形边缘蓝点连线，双击图形编辑文字，选中后按 Delete 删除。
          </p>
        </div>
      </aside>

      {/* Main Canvas */}
      {doc ? (
        <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
          <div className="px-4 py-2 border-b border-border bg-card flex flex-wrap items-center justify-between gap-2">
            <input
              value={doc.title}
              onChange={(e) => setDoc({ ...doc, title: e.target.value })}
              className="bg-transparent text-sm font-bold text-txt focus:outline-none min-w-[140px]"
            />
            <div className="flex flex-wrap items-center gap-1.5">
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
                    await exportFlowElementSvg(
                      flowWrapRef.current,
                      `${doc.title}.svg`,
                      effectiveTheme === 'dark' ? '#0f1117' : '#f7f8fa'
                    );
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
                  if (flowWrapRef.current) {
                    await exportFlowElementPng(
                      flowWrapRef.current,
                      `${doc.title}.png`,
                      effectiveTheme === 'dark' ? '#0f1117' : '#f7f8fa'
                    );
                    pushToast('已导出高清 PNG 图片', 'success');
                  }
                }}
                className="wb-btn-outline py-1 px-2 text-xs"
              >
                <Download className="w-3.5 h-3.5" /> PNG
              </button>
              <button type="button" onClick={handleCopyRef} className="wb-btn-outline py-1 px-2 text-xs">
                <Copy className="w-3.5 h-3.5" /> 引用
              </button>
              <button type="button" onClick={handleDeleteDoc} title="删除流程图" className="wb-btn-outline p-1.5 text-txt-muted hover:text-danger">
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div ref={flowWrapRef} className="flex-1 min-h-0">
            <ReactFlow
              nodes={nodes}
              edges={edges}
              nodeTypes={FLOW_NODE_TYPES}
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
                  {['#4f46e5', '#10b981', '#f59e0b', '#0ea5e9', '#ef4444', '#fef9c3', '#ffffff', '#1e2230'].map(
                    (color) => (
                      <button
                        key={color}
                        type="button"
                        onClick={() => {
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
                    setEdges((eds) => eds.map((ed) => (ed.id === selectedEdge.id ? { ...ed, label: val } : ed)));
                  }}
                  placeholder="例如：是 / 否 / 成功"
                  className="wb-input text-xs"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-txt-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(selectedEdge.animated)}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setEdges((eds) =>
                      eds.map((ed) => (ed.id === selectedEdge.id ? { ...ed, animated: checked } : ed))
                    );
                  }}
                  className="accent-primary"
                />
                流动虚线动画
              </label>

              <button
                type="button"
                onClick={() => {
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
    </div>
  );
};
