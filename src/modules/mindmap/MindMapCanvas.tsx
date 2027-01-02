import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, Minus, Plus, Maximize2 } from 'lucide-react';
import type { MindMapLayout, MindMapNode, MindMapTheme } from '../../types/workbench';
import { isImeComposing } from '../../core/ime';
import { computeMindMapLayout, type ComputedMindMapLayout } from './layoutEngine';

interface MindMapCanvasProps {
  docId: string;
  root: MindMapNode;
  layout: MindMapLayout;
  theme: MindMapTheme;
  selectedId: string | null;
  shortcutsDisabled?: boolean;
  onSelect: (id: string | null) => void;
  onAddChild: (parentId: string) => void;
  onAddSibling: (nodeId: string) => void;
  onDeleteNode: (nodeId: string) => void;
  onRenameNode: (nodeId: string, text: string) => void;
  onToggleCollapse: (nodeId: string) => void;
  onReparent: (draggedId: string, targetParentId: string) => void;
  onUndo: () => void;
  onRedo: () => void;
  onLayoutReady?: (layout: ComputedMindMapLayout) => void;
  editingRequestId?: { id: string; seq: number } | null;
}

export const MindMapCanvas: React.FC<MindMapCanvasProps> = ({
  docId,
  root,
  layout,
  theme,
  selectedId,
  shortcutsDisabled = false,
  onSelect,
  onAddChild,
  onAddSibling,
  onDeleteNode,
  onRenameNode,
  onToggleCollapse,
  onReparent,
  onUndo,
  onRedo,
  onLayoutReady,
  editingRequestId,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const panRef = useRef(pan);
  panRef.current = pan;
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef({ mx: 0, my: 0, px: 0, py: 0 });

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);

  const computed = useMemo(() => computeMindMapLayout(root, layout, theme), [root, layout, theme]);

  useEffect(() => {
    onLayoutReady?.(computed);
  }, [computed, onLayoutReady]);

  const fitView = () => {
    const el = containerRef.current;
    if (!el) return;
    const vw = el.clientWidth;
    const vh = el.clientHeight;
    const scaleX = vw / Math.max(200, computed.bounds.width);
    const scaleY = vh / Math.max(200, computed.bounds.height);
    const nextZoom = Math.max(0.45, Math.min(1.15, Math.min(scaleX, scaleY) * 0.9));
    const cx = (computed.bounds.minX + computed.bounds.maxX) / 2;
    const cy = (computed.bounds.minY + computed.bounds.maxY) / 2;
    setZoom(nextZoom);
    setPan({ x: vw / 2 - cx * nextZoom, y: vh / 2 - cy * nextZoom });
  };

  useEffect(() => {
    fitView();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docId, root.id, layout]);

  useEffect(() => {
    if (!editingRequestId) return;
    const box = computed.nodes.find((n) => n.id === editingRequestId.id);
    if (box) {
      setEditingId(box.id);
      setEditText(box.node.text);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingRequestId]);

  // Non-passive wheel listener for smooth zoom without passive-listener warnings
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.09 : 0.92;
      const rect = el.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const prevZoom = zoomRef.current;
      const prevPan = panRef.current;
      const nextZoom = Math.max(0.3, Math.min(2.2, prevZoom * factor));
      const ratio = nextZoom / prevZoom;
      const nextPan = {
        x: mx - (mx - prevPan.x) * ratio,
        y: my - (my - prevPan.y) * ratio,
      };
      zoomRef.current = nextZoom;
      panRef.current = nextPan;
      setZoom(nextZoom);
      setPan(nextPan);
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (shortcutsDisabled || document.querySelector('[role="dialog"]')) return;
      const active = document.activeElement as HTMLElement | null;
      if (
        active &&
        (active.tagName === 'INPUT' ||
          active.tagName === 'TEXTAREA' ||
          active.tagName === 'SELECT' ||
          active.isContentEditable)
      ) {
        return;
      }
      if (!containerRef.current?.contains(active) && active !== document.body) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) onRedo();
        else onUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        onRedo();
        return;
      }

      if (!selectedId || editingId) return;

      if (e.key === 'Tab') {
        e.preventDefault();
        onAddChild(selectedId);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        onAddSibling(selectedId);
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedId !== root.id) {
          e.preventDefault();
          onDeleteNode(selectedId);
        }
      } else if (e.key === ' ') {
        e.preventDefault();
        const box = computed.nodes.find((n) => n.id === selectedId);
        if (box) {
          setEditingId(box.id);
          setEditText(box.node.text);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [shortcutsDisabled, selectedId, editingId, root.id, computed.nodes, onAddChild, onAddSibling, onDeleteNode, onUndo, onRedo]);

  const zoomAtCenter = (factor: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    setZoom((prevZoom) => {
      const nextZoom = Math.max(0.3, Math.min(2.2, prevZoom * factor));
      const ratio = nextZoom / prevZoom;
      setPan((p) => ({
        x: cx - (cx - p.x) * ratio,
        y: cy - (cy - p.y) * ratio,
      }));
      return nextZoom;
    });
  };

  const isDescendantBox = (ancestorId: string, candidateId: string): boolean => {
    const findIn = (node: MindMapNode, id: string): MindMapNode | null => {
      if (node.id === id) return node;
      for (const c of node.children || []) {
        const res = findIn(c, id);
        if (res) return res;
      }
      return null;
    };
    const hasId = (node: MindMapNode, id: string): boolean => {
      if (node.id === id) return true;
      return (node.children || []).some((c) => hasId(c, id));
    };
    const anc = findIn(root, ancestorId);
    return anc ? hasId(anc, candidateId) : false;
  };

  const commitEdit = () => {
    if (editingId) {
      onRenameNode(editingId, editText.trim() || '新主题');
      setEditingId(null);
    }
  };

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      className="relative flex-1 overflow-hidden bg-app focus:outline-none select-none"
      style={{
        backgroundImage: 'radial-gradient(var(--border-subtle) 1px, transparent 1px)',
        backgroundSize: '20px 20px',
        cursor: isPanning ? 'grabbing' : 'grab',
      }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget || (e.target as HTMLElement).dataset.canvasBg === 'true') {
          containerRef.current?.focus({ preventScroll: true });
          onSelect(null);
          setIsPanning(true);
          panStartRef.current = { mx: e.clientX, my: e.clientY, px: pan.x, py: pan.y };
        }
      }}
      onMouseMove={(e) => {
        if (!isPanning) return;
        setPan({
          x: panStartRef.current.px + (e.clientX - panStartRef.current.mx),
          y: panStartRef.current.py + (e.clientY - panStartRef.current.my),
        });
      }}
      onMouseUp={() => setIsPanning(false)}
      onMouseLeave={() => setIsPanning(false)}
    >
      {/* Transformed world */}
      <div
        data-canvas-bg="true"
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          transformOrigin: '0 0',
          position: 'absolute',
          left: 0,
          top: 0,
        }}
      >
        {/* Edges SVG layer */}
        <svg
          style={{
            position: 'absolute',
            left: computed.bounds.minX,
            top: computed.bounds.minY,
            width: computed.bounds.width,
            height: computed.bounds.height,
            overflow: 'visible',
            pointerEvents: 'none',
          }}
          viewBox={`${computed.bounds.minX} ${computed.bounds.minY} ${computed.bounds.width} ${computed.bounds.height}`}
        >
          {computed.edges.map((edge) => (
            <path
              key={`${edge.fromId}-${edge.toId}`}
              d={edge.path}
              fill="none"
              stroke={edge.color}
              strokeWidth={2.2}
              strokeOpacity={0.85}
              strokeLinecap="round"
            />
          ))}
        </svg>

        {/* Nodes DOM layer */}
        {computed.nodes.map((box) => {
          const isRoot = box.depth === 0;
          const isSelected = selectedId === box.id;
          const isEditing = editingId === box.id;
          const isDropTarget = dropTargetId === box.id;
          const hasChildren = (box.node.children?.length || 0) > 0;

          return (
            <div
              key={box.id}
              draggable={!isRoot && !isEditing}
              onDragStart={(e) => {
                setDraggedId(box.id);
                e.dataTransfer.effectAllowed = 'move';
              }}
              onDragOver={(e) => {
                if (draggedId && draggedId !== box.id && !isDescendantBox(draggedId, box.id)) {
                  e.preventDefault();
                  setDropTargetId(box.id);
                }
              }}
              onDragLeave={() => {
                if (dropTargetId === box.id) setDropTargetId(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (draggedId && draggedId !== box.id) {
                  onReparent(draggedId, box.id);
                }
                setDraggedId(null);
                setDropTargetId(null);
              }}
              onDragEnd={() => {
                setDraggedId(null);
                setDropTargetId(null);
              }}
              onMouseDown={(e) => {
                e.stopPropagation();
                containerRef.current?.focus({ preventScroll: true });
                onSelect(box.id);
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                setEditingId(box.id);
                setEditText(box.node.text);
              }}
              style={{
                position: 'absolute',
                left: box.x,
                top: box.y,
                width: box.width,
                height: box.height,
                background: isRoot ? box.branchColor : 'var(--bg-card)',
                borderColor: isDropTarget
                  ? '#10b981'
                  : isSelected
                    ? box.branchColor
                    : box.depth === 1
                      ? box.branchColor
                      : 'var(--border-strong)',
                color: isRoot ? '#ffffff' : 'var(--text-primary)',
                boxShadow: isSelected
                  ? `0 0 0 3px ${box.branchColor}33, 0 4px 14px rgba(15,23,42,0.12)`
                  : isDropTarget
                    ? '0 0 0 3px rgba(16,185,129,0.4)'
                    : '0 2px 6px rgba(15,23,42,0.06)',
              }}
              className={`flex items-center justify-center px-3 cursor-pointer border transition-shadow ${
                isRoot ? 'rounded-2xl font-bold text-[15px]' : box.depth === 1 ? 'rounded-xl font-semibold text-[13px]' : 'rounded-lg text-[12px]'
              }`}
            >
              {isEditing ? (
                <input
                  autoFocus
                  value={editText}
                  onChange={(e) => setEditText(e.target.value)}
                  onBlur={commitEdit}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (isImeComposing(e)) return;
                    if (e.key === 'Enter') commitEdit();
                    if (e.key === 'Escape') setEditingId(null);
                  }}
                  className="w-full bg-transparent text-center focus:outline-none"
                  style={{ color: isRoot ? '#ffffff' : 'var(--text-primary)' }}
                />
              ) : (
                <span className="truncate w-full text-center">{box.node.text}</span>
              )}

              {/* Collapse toggle badge */}
              {hasChildren && !isRoot && (
                <button
                  type="button"
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleCollapse(box.id);
                  }}
                  style={
                    box.side === 'center'
                      ? {
                          bottom: -18,
                          left: '50%',
                          transform: 'translateX(-50%)',
                          borderColor: box.branchColor,
                          color: box.branchColor,
                        }
                      : {
                          [box.side === 'left' ? 'left' : 'right']: -18,
                          top: '50%',
                          transform: 'translateY(-50%)',
                          borderColor: box.branchColor,
                          color: box.branchColor,
                        }
                  }
                  className="absolute w-5 h-5 rounded-full bg-card border flex items-center justify-center text-[10px] font-bold hover:scale-110 transition"
                  title={box.node.collapsed ? '展开子节点' : '折叠子节点'}
                >
                  {box.node.collapsed ? (
                    box.hiddenChildCount
                  ) : (
                    <ChevronRight
                      className={`w-3 h-3 ${
                        box.side === 'center'
                          ? 'rotate-90'
                          : box.side === 'left'
                            ? 'rotate-180'
                            : ''
                      }`}
                    />
                  )}
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Bottom zoom controls */}
      <div className="absolute bottom-4 right-4 flex items-center gap-1 p-1 rounded-xl bg-card border border-border shadow-card">
        <button
          type="button"
          onClick={() => zoomAtCenter(0.9)}
          className="p-1.5 rounded-lg hover:bg-hover text-txt-secondary"
          title="缩小"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <span className="text-xs font-mono tabular-nums px-1.5 text-txt-secondary w-12 text-center">
          {Math.round(zoom * 100)}%
        </span>
        <button
          type="button"
          onClick={() => zoomAtCenter(1.1)}
          className="p-1.5 rounded-lg hover:bg-hover text-txt-secondary"
          title="放大"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={fitView}
          className="p-1.5 rounded-lg hover:bg-hover text-txt-secondary border-l border-border ml-0.5 pl-2"
          title="居中适应画面"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Shortcut hint */}
      <div className="absolute bottom-4 left-4 hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-card/90 backdrop-blur border border-border text-[11px] text-txt-muted">
        <span><kbd className="font-mono text-txt-secondary">Tab</kbd> 子节点</span>
        <span>·</span>
        <span><kbd className="font-mono text-txt-secondary">Enter</kbd> 同级</span>
        <span>·</span>
        <span><kbd className="font-mono text-txt-secondary">Space/双击</kbd> 编辑</span>
        <span>·</span>
        <span><kbd className="font-mono text-txt-secondary">拖拽</kbd> 移动分支</span>
      </div>
    </div>
  );
};
