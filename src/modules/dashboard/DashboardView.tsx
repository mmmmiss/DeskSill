import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CalendarCheck,
  Check,
  CheckCircle2,
  Circle,
  FileText,
  Flame,
  GitBranch,
  GripVertical,
  Maximize2,
  Network,
  Pause,
  PictureInPicture2,
  Play,
  Plus,
  Puzzle,
  RotateCcw,
  Settings2,
  Timer,
  X,
} from 'lucide-react';
import { playChime } from '../../core/sound';
import { useAppStore } from '../../store/useAppStore';
import { useDataStore } from '../../store/useDataStore';
import { usePomodoroStore } from '../../store/usePomodoroStore';
import type {
  CheckinSummary,
  DashboardCardConfig,
  DashboardCardId,
  DiagramMeta,
  InstalledPlugin,
  NoteMeta,
  PomodoroStats,
  TodoGoal,
  TodoItem,
  TodoStats,
} from '../../types/workbench';
import { YearlyHeatmap } from '../checkin/YearlyHeatmap';
import { PluginSandboxFrame } from '../plugins/PluginSandboxFrame';

function fmtClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

const DEFAULT_FALLBACK_CARDS: DashboardCardConfig[] = [
  { id: 'builtin:todos', visible: true, span: 6, rows: 2 },
  { id: 'builtin:pomodoro', visible: true, span: 6, rows: 1 },
  { id: 'builtin:notes', visible: true, span: 6, rows: 1 },
  { id: 'builtin:diagrams', visible: true, span: 6, rows: 1 },
  { id: 'builtin:heatmap', visible: true, span: 12, rows: 1 },
];

const BUILTIN_CARD_LABELS: Record<string, string> = {
  'builtin:todos': '待办清单速览',
  'builtin:pomodoro': '快捷番茄钟',
  'builtin:notes': '最近笔记',
  'builtin:diagrams': '思维导图 & 流程图',
  'builtin:heatmap': '年度学习活跃热力图',
};

interface ActiveDragState {
  id: DashboardCardId;
  width: number;
  height: number;
  offsetX: number;
  offsetY: number;
  initialX: number;
  initialY: number;
  title: string;
  icon?: string;
  span: 6 | 12;
  rows: 1 | 2;
}

interface PendingDragSession {
  id: DashboardCardId;
  startX: number;
  startY: number;
  rect: DOMRect;
  active: boolean;
  lastSwapTarget: DashboardCardId | null;
  lastSwapTime: number;
}

const DashboardPomodoroStatusBadge: React.FC = React.memo(() => {
  const pomoStatus = usePomodoroStore((s) => s.status);
  return (
    <span className="wb-badge bg-elevated border border-border text-txt-secondary shrink-0">
      {pomoStatus === 'running' ? '进行中' : pomoStatus === 'paused' ? '已暂停' : '空闲'}
    </span>
  );
});

const DashboardPomodoroCard: React.FC<{
  onOpenFloating: () => void;
  onOpenFull: () => void;
}> = React.memo(({ onOpenFloating, onOpenFull }) => {
  const pomoStatus = usePomodoroStore((s) => s.status);
  const pomoMode = usePomodoroStore((s) => s.mode);
  const pomoRemaining = usePomodoroStore((s) => s.remainingSeconds);
  const pomoElapsed = usePomodoroStore((s) => s.elapsedSeconds);
  const pomoTopic = usePomodoroStore((s) => s.boundTodoTitle || s.topic);
  const pomoToggle = usePomodoroStore((s) => s.toggle);

  return (
    <div className="h-full flex flex-col justify-between gap-2 bg-gradient-to-br from-transparent to-primary/[0.06] rounded-xl p-1">
      <div>
        <div className="text-[12px] text-txt-muted truncate">
          当前主题：{pomoTopic || '自由专注'}
        </div>
        <div className="text-[40px] font-bold font-mono tabular-nums text-txt tracking-tight mt-2 leading-none">
          {fmtClock(pomoMode === 'stopwatch' ? pomoElapsed : pomoRemaining)}
        </div>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={pomoToggle}
          className="wb-btn-primary flex-1 py-1.5 text-xs"
        >
          {pomoStatus === 'running' ? (
            <>
              <Pause className="w-3.5 h-3.5" /> 暂停
            </>
          ) : (
            <>
              <Play className="w-3.5 h-3.5" /> 开始专注
            </>
          )}
        </button>
        <button
          type="button"
          onClick={onOpenFloating}
          title="置顶迷你小窗"
          className="wb-btn-outline px-2.5 py-1.5"
        >
          <PictureInPicture2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onOpenFull}
          className="wb-btn-outline px-2.5 py-1.5 text-xs"
        >
          完整视图
        </button>
      </div>
    </div>
  );
});

export const DashboardView: React.FC = () => {
  const navigateTo = useAppStore((s) => s.navigateTo);
  const toggleFloatingTimer = useAppStore((s) => s.toggleFloatingTimer);
  const openFocusScreen = useAppStore((s) => s.openFocusScreen);
  const config = useAppStore((s) => s.config);
  const plugins = useAppStore((s) => s.plugins);
  const pushToast = useAppStore((s) => s.pushToast);
  const updateDashboard = useAppStore((s) => s.updateDashboard);
  const resetDashboardLayout = useAppStore((s) => s.resetDashboardLayout);

  const enabled = useMemo(() => new Set(config?.enabledModules || []), [config?.enabledModules]);
  const showCheckin = enabled.has('checkin');
  const showPomodoro = enabled.has('pomodoro');
  const showTodos = enabled.has('todos');
  const showNotes = enabled.has('notes');
  const showDiagrams = enabled.has('mindmap') || enabled.has('flowchart');

  const activePlugins = useMemo(
    () => plugins.filter((p) => p.enabled && !p.error),
    [plugins]
  );
  const activePluginMap = useMemo(() => {
    const map = new Map<string, InstalledPlugin>();
    for (const p of activePlugins) {
      map.set(p.manifest.id, p);
    }
    return map;
  }, [activePlugins]);

  const version = useDataStore((s) => s.version);
  const bumpCheckin = useDataStore((s) => s.bumpCheckin);
  const bumpTodos = useDataStore((s) => s.bumpTodos);

  const [checkin, setCheckin] = useState<CheckinSummary | null>(null);
  const [todoStats, setTodoStats] = useState<TodoStats | null>(null);
  const [todos, setTodos] = useState<TodoItem[]>([]);
  const [pinnedGoals, setPinnedGoals] = useState<TodoGoal[]>([]);
  const [pomoStats, setPomoStats] = useState<PomodoroStats | null>(null);
  const [recentNotes, setRecentNotes] = useState<NoteMeta[]>([]);
  const [totalNoteCount, setTotalNoteCount] = useState(0);
  const [recentDiagrams, setRecentDiagrams] = useState<DiagramMeta[]>([]);

  const [editing, setEditing] = useState(false);
  const [draftCards, setDraftCards] = useState<DashboardCardConfig[] | null>(null);
  const [activeDrag, setActiveDrag] = useState<ActiveDragState | null>(null);

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const cardElMapRef = useRef<Map<DashboardCardId, HTMLElement>>(new Map());
  const prevRectsRef = useRef<Map<DashboardCardId, DOMRect>>(new Map());
  const flipCleanupTimersRef = useRef<Map<DashboardCardId, number>>(new Map());
  const flipRafRef = useRef<number | null>(null);
  const floatingRef = useRef<HTMLDivElement>(null);
  const dragSessionRef = useRef<PendingDragSession | null>(null);
  const pointerPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const autoScrollRafRef = useRef<number | null>(null);

  const dashboardCfg = config?.dashboard;
  const showKpi = dashboardCfg?.showKpi ?? true;

  const isCardAvailable = useCallback(
    (id: DashboardCardId): boolean => {
      switch (id) {
        case 'builtin:todos':
          return showTodos;
        case 'builtin:pomodoro':
          return showPomodoro;
        case 'builtin:notes':
          return showNotes;
        case 'builtin:diagrams':
          return showDiagrams;
        case 'builtin:heatmap':
          return showCheckin;
        default:
          if (id.startsWith('plugin:')) {
            return activePluginMap.has(id.slice('plugin:'.length));
          }
          return false;
      }
    },
    [showTodos, showPomodoro, showNotes, showDiagrams, showCheckin, activePluginMap]
  );

  // Merge persisted card order with any newly installed enabled plugins
  const persistedCards = useMemo<DashboardCardConfig[]>(() => {
    const base = dashboardCfg?.cards?.length ? dashboardCfg.cards : DEFAULT_FALLBACK_CARDS;
    const seen = new Set<string>();
    const out: DashboardCardConfig[] = [];
    for (const c of base) {
      if (seen.has(c.id)) continue;
      seen.add(c.id);
      out.push(c);
    }
    for (const def of DEFAULT_FALLBACK_CARDS) {
      if (!seen.has(def.id)) {
        seen.add(def.id);
        out.push({ ...def });
      }
    }
    for (const p of activePlugins) {
      const pid = `plugin:${p.manifest.id}` as DashboardCardId;
      if (!seen.has(pid)) {
        seen.add(pid);
        out.push({
          id: pid,
          visible: false,
          span: p.manifest.widget?.defaultSpan ?? 6,
          rows: p.manifest.widget?.defaultRows ?? 1,
        });
      }
    }
    return out;
  }, [dashboardCfg?.cards, activePlugins]);

  const allCards = draftCards ?? persistedCards;
  const allCardsRef = useRef<DashboardCardConfig[]>(allCards);
  allCardsRef.current = allCards;
  const persistedCardsRef = useRef<DashboardCardConfig[]>(persistedCards);
  persistedCardsRef.current = persistedCards;

  const availableCards = useMemo(
    () => allCards.filter((c) => isCardAvailable(c.id)),
    [allCards, isCardAvailable]
  );
  const visibleCards = useMemo(
    () => availableCards.filter((c) => c.visible),
    [availableCards]
  );
  const visibleCardsRef = useRef<DashboardCardConfig[]>(visibleCards);
  visibleCardsRef.current = visibleCards;

  const activeDragRef = useRef<ActiveDragState | null>(null);
  activeDragRef.current = activeDrag;

  const draftCardsRef = useRef<DashboardCardConfig[] | null>(null);
  draftCardsRef.current = draftCards;

  // Snapshot card positions right before any reorder/resize/visibility mutation
  const captureFlipRects = useCallback(() => {
    const rects = new Map<DashboardCardId, DOMRect>();
    cardElMapRef.current.forEach((el, id) => {
      rects.set(id, el.getBoundingClientRect());
    });
    prevRectsRef.current = rects;
  }, []);

  const layoutSignature = useMemo(
    () => visibleCards.map((c) => `${c.id}:${c.span}:${c.rows}`).join('|'),
    [visibleCards]
  );

  // Apple-silky FLIP layout animation when cards reorder or resize
  useLayoutEffect(() => {
    const prevRects = prevRectsRef.current;
    if (prevRects.size === 0) return;

    const draggedId = activeDragRef.current?.id ?? null;
    const toAnimate: Array<{ id: DashboardCardId; el: HTMLElement }> = [];

    cardElMapRef.current.forEach((el, id) => {
      if (id === draggedId) return;
      const prev = prevRects.get(id);
      if (!prev) return;
      const next = el.getBoundingClientRect();
      const dx = prev.left - next.left;
      const dy = prev.top - next.top;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;

      const existingTimer = flipCleanupTimersRef.current.get(id);
      if (existingTimer !== undefined) {
        window.clearTimeout(existingTimer);
        flipCleanupTimersRef.current.delete(id);
      }

      el.style.transition = 'none';
      el.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
      el.style.zIndex = '5';
      toAnimate.push({ id, el });
    });

    prevRectsRef.current = new Map();

    if (toAnimate.length === 0) return;

    // Force single layout reflow before playing spring easing back to natural slot
    void document.body.offsetHeight;

    if (flipRafRef.current !== null) {
      cancelAnimationFrame(flipRafRef.current);
    }
    flipRafRef.current = requestAnimationFrame(() => {
      flipRafRef.current = null;
      for (const { id, el } of toAnimate) {
        el.style.transition = 'transform 380ms cubic-bezier(0.22, 1, 0.36, 1)';
        el.style.transform = '';
        const timerId = window.setTimeout(() => {
          el.style.transition = '';
          el.style.zIndex = '';
          flipCleanupTimersRef.current.delete(id);
        }, 420);
        flipCleanupTimersRef.current.set(id, timerId);
      }
    });
  }, [layoutSignature]);

  useEffect(() => {
    const timers = flipCleanupTimersRef.current;
    return () => {
      if (flipRafRef.current !== null) {
        cancelAnimationFrame(flipRafRef.current);
        flipRafRef.current = null;
      }
      timers.forEach((t) => window.clearTimeout(t));
      timers.clear();
      if (autoScrollRafRef.current !== null) {
        cancelAnimationFrame(autoScrollRafRef.current);
        autoScrollRafRef.current = null;
      }
    };
  }, []);

  // Press Escape to smoothly exit Customize mode
  useEffect(() => {
    if (!editing) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !activeDragRef.current) {
        setEditing(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editing]);

  const loadAll = useCallback(async () => {
    await window.workbenchAPI.todo.syncAutoDailyTodos().catch(() => {});
    const [ci, ts, td, gl, ps, nt, dg] = await Promise.all([
      window.workbenchAPI.checkin.getSummary(),
      window.workbenchAPI.todo.getStats(14),
      window.workbenchAPI.todo.list(),
      window.workbenchAPI.todo.listGoals(),
      window.workbenchAPI.pomodoro.getStats(),
      window.workbenchAPI.notes.list(),
      window.workbenchAPI.diagrams.list(),
    ]);
    setCheckin(ci);
    setTodoStats(ts);
    setTodos(td.filter((t) => t.status === 'todo').slice(0, 8));
    setPinnedGoals(gl.filter((g) => g.pinned === 1 && g.status !== 'archived').slice(0, 3));
    setPomoStats(ps);
    setTotalNoteCount(nt.length);
    setRecentNotes(nt.slice(0, 6));
    setRecentDiagrams(dg.slice(0, 6));
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll, version]);

  const greeting = (() => {
    const h = new Date().getHours();
    if (h < 11) return '早上好';
    if (h < 14) return '中午好';
    if (h < 18) return '下午好';
    return '晚上好';
  })();

  const todayDisplay = new Date().toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  });

  const handleQuickCheckin = async () => {
    await window.workbenchAPI.checkin.checkIn({ mood: 'good', note: '今日已完成快速签到' });
    playChime('checkin');
    pushToast('今日签到成功！', 'success');
    bumpCheckin();
  };

  const getCardMeta = useCallback(
    (
      id: DashboardCardId
    ): { icon?: string; title: string; isPlugin: boolean; plugin?: InstalledPlugin } => {
      if (id.startsWith('plugin:')) {
        const p = activePluginMap.get(id.slice('plugin:'.length));
        return {
          icon: p?.manifest.icon || '🧩',
          title: p?.manifest.name || id.slice('plugin:'.length),
          isPlugin: true,
          plugin: p,
        };
      }
      return {
        title: BUILTIN_CARD_LABELS[id] || id,
        isPlugin: false,
      };
    },
    [activePluginMap]
  );

  const getCardMetaRef = useRef(getCardMeta);
  getCardMetaRef.current = getCardMeta;

  const commitCards = useCallback(
    (next: DashboardCardConfig[]) => {
      captureFlipRects();
      updateDashboard({ cards: next });
    },
    [captureFlipRects, updateDashboard]
  );

  const toggleCardVisible = (id: DashboardCardId) => {
    const next = allCards.map((c) => (c.id === id ? { ...c, visible: !c.visible } : c));
    commitCards(next);
  };

  const toggleCardSpan = (id: DashboardCardId) => {
    const next = allCards.map((c) =>
      c.id === id ? { ...c, span: (c.span === 12 ? 6 : 12) as 6 | 12 } : c
    );
    commitCards(next);
  };

  const toggleCardRows = (id: DashboardCardId) => {
    const next = allCards.map((c) =>
      c.id === id ? { ...c, rows: (c.rows === 2 ? 1 : 2) as 1 | 2 } : c
    );
    commitCards(next);
  };

  const moveCard = (id: DashboardCardId, delta: -1 | 1) => {
    const list = [...allCards];
    const idx = list.findIndex((c) => c.id === id);
    if (idx < 0) return;
    let target = idx + delta;
    while (
      target >= 0 &&
      target < list.length &&
      !(isCardAvailable(list[target].id) && list[target].visible)
    ) {
      target += delta;
    }
    if (target < 0 || target >= list.length) return;
    const tmp = list[idx];
    list[idx] = list[target];
    list[target] = tmp;
    commitCards(list);
  };

  const handleResetLayout = () => {
    captureFlipRects();
    resetDashboardLayout();
  };

  const handleToggleKpi = () => {
    captureFlipRects();
    updateDashboard({ showKpi: !showKpi });
  };

  // Pointer-based drag with 60fps floating card preview, live FLIP swap, and gentle edge auto-scroll
  const stopAutoScroll = useCallback(() => {
    if (autoScrollRafRef.current !== null) {
      cancelAnimationFrame(autoScrollRafRef.current);
      autoScrollRafRef.current = null;
    }
  }, []);

  const hitTestAndSwap = useCallback(
    (clientX: number, clientY: number) => {
      const session = dragSessionRef.current;
      if (!session || !session.active) return;

      const now = performance.now();
      let hitId: DashboardCardId | null = null;

      for (const card of visibleCardsRef.current) {
        if (card.id === session.id) continue;
        const el = cardElMapRef.current.get(card.id);
        if (!el) continue;
        const r = el.getBoundingClientRect();
        const padX = Math.min(28, r.width * 0.12);
        const padY = Math.min(24, r.height * 0.12);
        if (
          clientX >= r.left + padX &&
          clientX <= r.right - padX &&
          clientY >= r.top + padY &&
          clientY <= r.bottom - padY
        ) {
          hitId = card.id;
          break;
        }
      }

      if (!hitId) return;
      if (hitId === session.lastSwapTarget && now - session.lastSwapTime < 220) return;
      if (now - session.lastSwapTime < 140) return;

      const base = draftCardsRef.current ?? allCardsRef.current;
      const fromIdx = base.findIndex((c) => c.id === session.id);
      const toIdx = base.findIndex((c) => c.id === hitId);
      if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return;

      captureFlipRects();
      const next = [...base];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);

      session.lastSwapTarget = hitId;
      session.lastSwapTime = now;
      draftCardsRef.current = next;
      setDraftCards(next);
    },
    [captureFlipRects]
  );

  const startAutoScrollLoop = useCallback(() => {
    if (autoScrollRafRef.current !== null) return;
    const step = () => {
      const session = dragSessionRef.current;
      const container = scrollContainerRef.current;
      if (!session || !session.active || !container) {
        autoScrollRafRef.current = null;
        return;
      }
      const bounds = container.getBoundingClientRect();
      const y = pointerPosRef.current.y;
      const edge = 76;
      let delta = 0;
      if (y < bounds.top + edge) {
        const ratio = Math.min(1, (bounds.top + edge - y) / edge);
        delta = -Math.round(4 + ratio * 12);
      } else if (y > bounds.bottom - edge) {
        const ratio = Math.min(1, (y - (bounds.bottom - edge)) / edge);
        delta = Math.round(4 + ratio * 12);
      }
      if (delta !== 0) {
        container.scrollTop += delta;
        hitTestAndSwap(pointerPosRef.current.x, pointerPosRef.current.y);
      }
      autoScrollRafRef.current = requestAnimationFrame(step);
    };
    autoScrollRafRef.current = requestAnimationFrame(step);
  }, [hitTestAndSwap]);

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const session = dragSessionRef.current;
      if (!session) return;

      pointerPosRef.current = { x: e.clientX, y: e.clientY };

      if (!session.active) {
        const dist = Math.hypot(e.clientX - session.startX, e.clientY - session.startY);
        if (dist < 5) return;

        session.active = true;
        const cardCfg = allCardsRef.current.find((c) => c.id === session.id);
        const meta = getCardMetaRef.current(session.id);
        const offsetX = session.startX - session.rect.left;
        const offsetY = session.startY - session.rect.top;

        document.body.style.userSelect = 'none';
        document.body.style.cursor = 'grabbing';

        setDraftCards([...allCardsRef.current]);
        setActiveDrag({
          id: session.id,
          width: session.rect.width,
          height: session.rect.height,
          offsetX,
          offsetY,
          initialX: e.clientX - offsetX,
          initialY: e.clientY - offsetY,
          title: meta.title,
          icon: meta.icon,
          span: cardCfg?.span ?? 6,
          rows: cardCfg?.rows ?? 1,
        });
        startAutoScrollLoop();
        return;
      }

      const dragState = activeDragRef.current;
      if (dragState && floatingRef.current) {
        const x = e.clientX - dragState.offsetX;
        const y = e.clientY - dragState.offsetY;
        floatingRef.current.style.transform = `translate3d(${x}px, ${y}px, 0) scale(1.025)`;
      }

      hitTestAndSwap(e.clientX, e.clientY);
    };

    const finishDrag = () => {
      const session = dragSessionRef.current;
      if (!session) return;
      const wasActive = session.active;
      const finalCards = draftCardsRef.current;
      dragSessionRef.current = null;
      stopAutoScroll();
      document.body.style.userSelect = '';
      document.body.style.cursor = '';

      if (wasActive) {
        setActiveDrag(null);
        setDraftCards(null);
        if (finalCards) {
          const prevOrder = persistedCardsRef.current.map((c) => c.id).join('|');
          const nextOrder = finalCards.map((c) => c.id).join('|');
          if (prevOrder !== nextOrder) {
            updateDashboard({ cards: finalCards });
          }
        }
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', finishDrag);
    window.addEventListener('pointercancel', finishDrag);
    window.addEventListener('blur', finishDrag);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', finishDrag);
      window.removeEventListener('pointercancel', finishDrag);
      window.removeEventListener('blur', finishDrag);
      const wasActive = dragSessionRef.current?.active;
      dragSessionRef.current = null;
      if (wasActive) {
        setActiveDrag(null);
        setDraftCards(null);
      }
      stopAutoScroll();
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
    };
  }, [hitTestAndSwap, startAutoScrollLoop, stopAutoScroll, updateDashboard]);

  const handleCardPointerDown = (e: React.PointerEvent<HTMLElement>, id: DashboardCardId) => {
    if (!editing || e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('button, a, input, textarea, select, [data-no-drag]')) return;
    const rect = e.currentTarget.getBoundingClientRect();
    dragSessionRef.current = {
      id,
      startX: e.clientX,
      startY: e.clientY,
      rect,
      active: false,
      lastSwapTarget: null,
      lastSwapTime: 0,
    };
    pointerPosRef.current = { x: e.clientX, y: e.clientY };
  };

  const renderNormalAction = (id: DashboardCardId, plugin?: InstalledPlugin) => {
    if (id.startsWith('plugin:') && plugin) {
      return (
        <button
          type="button"
          onClick={() => navigateTo({ module: `plugin:${plugin.manifest.id}` })}
          className="text-xs text-primary hover:underline flex items-center gap-1 shrink-0"
        >
          打开 <ArrowRight className="w-3 h-3" />
        </button>
      );
    }
    switch (id) {
      case 'builtin:todos':
        return (
          <button
            type="button"
            onClick={() => navigateTo({ module: 'todos' })}
            className="text-xs text-primary hover:underline flex items-center gap-1 shrink-0"
          >
            查看全部 <ArrowRight className="w-3 h-3" />
          </button>
        );
      case 'builtin:pomodoro':
        return <DashboardPomodoroStatusBadge />;
      case 'builtin:notes':
        return (
          <button
            type="button"
            onClick={() => navigateTo({ module: 'notes' })}
            className="text-xs text-primary hover:underline flex items-center gap-1 shrink-0"
          >
            打开笔记 <ArrowRight className="w-3 h-3" />
          </button>
        );
      case 'builtin:diagrams':
        return (
          <div className="flex items-center gap-2 text-xs shrink-0">
            <button
              type="button"
              onClick={() => navigateTo({ module: 'mindmap' })}
              className="text-primary hover:underline"
            >
              导图
            </button>
            <span className="text-txt-muted">·</span>
            <button
              type="button"
              onClick={() => navigateTo({ module: 'flowchart' })}
              className="text-primary hover:underline"
            >
              流程图
            </button>
          </div>
        );
      case 'builtin:heatmap':
        return (
          <button
            type="button"
            onClick={() => navigateTo({ module: 'checkin' })}
            className="text-xs text-primary hover:underline shrink-0"
          >
            去打卡页
          </button>
        );
      default:
        return null;
    }
  };

  const renderCardBody = (card: DashboardCardConfig, plugin?: InstalledPlugin) => {
    if (card.id.startsWith('plugin:') && plugin) {
      return (
        <PluginSandboxFrame
          plugin={plugin}
          mode="widget"
          interactive={!editing}
          className="w-full h-full min-h-[120px]"
        />
      );
    }

    switch (card.id) {
      case 'builtin:todos':
        return todos.length === 0 && pinnedGoals.length === 0 ? (
          <div className="h-full flex items-center justify-center text-sm text-txt-muted">
            所有待办都清空啦 🎉
          </div>
        ) : (
          <div className="space-y-2.5">
            {pinnedGoals.length > 0 && (
              <div className="space-y-1.5 pb-2 border-b border-border">
                {pinnedGoals.map((g) => {
                  const isDone = g.status === 'completed';
                  return (
                    <div
                      key={g.id}
                      onClick={() => !editing && navigateTo({ module: 'todos' })}
                      className="rounded-xl bg-elevated/60 border border-border/80 px-2.5 py-2 hover:border-border-strong transition cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-txt truncate">📌 {g.title}</span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span
                            className={`text-[11px] font-semibold tabular-nums ${
                              isDone ? 'text-success' : 'text-primary'
                            }`}
                          >
                            {g.current_value}/{g.target_value} {g.unit} · {g.progress}%
                          </span>
                          {!isDone && (
                            <button
                              type="button"
                              onClick={async (e) => {
                                e.stopPropagation();
                                if (editing) return;
                                await window.workbenchAPI.todo.advanceGoal(g.id, g.step);
                                bumpTodos();
                              }}
                              className="px-1.5 py-0.5 rounded-md bg-primary text-white text-[10px] font-semibold hover:opacity-90 tabular-nums transition"
                            >
                              +{g.step}
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="mt-1.5 h-1.5 rounded-full bg-card overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            isDone ? 'bg-success' : 'bg-primary'
                          }`}
                          style={{ width: `${g.progress}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {todos.length === 0 ? (
              <div className="py-3 text-center text-xs text-txt-muted">今日待办已全部完成 🎉</div>
            ) : (
              <div className="space-y-1.5">
                {todos.map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center gap-3 p-2 rounded-xl hover:bg-hover transition cursor-pointer"
                    onClick={() => !editing && navigateTo({ module: 'todos', todoId: t.id })}
                  >
                    <button
                      type="button"
                      onClick={async (e) => {
                        e.stopPropagation();
                        if (editing) return;
                        await window.workbenchAPI.todo.update(t.id, { status: 'done' });
                        bumpTodos();
                        bumpCheckin();
                      }}
                      className="text-txt-muted hover:text-success shrink-0"
                    >
                      <Circle className="w-4 h-4" />
                    </button>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm text-txt truncate">{t.title}</div>
                      {t.subtasks.length > 0 && (
                        <div className="flex items-center gap-2 mt-1">
                          <div className="flex-1 h-1 rounded-full bg-elevated overflow-hidden">
                            <div
                              className="h-full bg-primary rounded-full"
                              style={{ width: `${t.progress}%` }}
                            />
                          </div>
                          <span className="text-[10px] text-txt-muted tabular-nums">
                            {t.progress}%
                          </span>
                        </div>
                      )}
                    </div>
                    <span className="text-[11px] text-txt-muted shrink-0 tabular-nums">
                      {t.actual_pomodoros}/{t.estimated_pomodoros}🍅
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        );

      case 'builtin:pomodoro':
        return (
          <DashboardPomodoroCard
            onOpenFloating={() => toggleFloatingTimer()}
            onOpenFull={() => navigateTo({ module: 'pomodoro' })}
          />
        );

      case 'builtin:notes':
        return recentNotes.length === 0 ? (
          <div className="h-full flex items-center justify-center text-sm text-txt-muted">
            暂无笔记，去写第一篇吧
          </div>
        ) : (
          <div
            className={
              card.span === 12
                ? 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2'
                : 'space-y-1'
            }
          >
            {recentNotes.map((n) => (
              <button
                key={n.path}
                type="button"
                onClick={() => !editing && navigateTo({ module: 'notes', notePath: n.path })}
                className="w-full flex items-center gap-2.5 p-2 rounded-xl hover:bg-hover text-left transition"
              >
                <FileText className="w-4 h-4 text-primary shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-txt truncate">{n.title}</div>
                  <div className="text-xs text-txt-muted truncate">
                    {n.excerpt || n.folder || '未分类'}
                  </div>
                </div>
              </button>
            ))}
          </div>
        );

      case 'builtin:diagrams':
        return recentDiagrams.length === 0 ? (
          <div className="h-full flex items-center justify-center text-sm text-txt-muted">
            暂无导图或流程图
          </div>
        ) : (
          <div
            className={`grid grid-cols-1 ${
              card.span === 12 ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
            } gap-2`}
          >
            {recentDiagrams.map((d) => (
              <button
                key={`${d.kind}:${d.id}`}
                type="button"
                onClick={() =>
                  !editing && navigateTo({ module: d.kind, diagramId: d.id })
                }
                className="p-2.5 rounded-xl border border-border bg-elevated/40 hover:bg-hover hover:border-border-strong text-left transition"
              >
                <div className="flex items-center gap-1.5 mb-0.5">
                  {d.kind === 'mindmap' ? (
                    <Network className="w-3.5 h-3.5 text-indigo-500" />
                  ) : (
                    <GitBranch className="w-3.5 h-3.5 text-amber-500" />
                  )}
                  <span className="text-[11px] text-txt-muted">
                    {d.kind === 'mindmap' ? '思维导图' : '流程图'}
                  </span>
                </div>
                <div className="text-sm font-medium text-txt truncate">{d.title}</div>
                <div className="text-[11px] text-txt-muted mt-0.5">{d.item_count} 个节点</div>
              </button>
            ))}
          </div>
        );

      case 'builtin:heatmap':
        return checkin ? (
          <YearlyHeatmap
            heatmap={checkin.heatmap}
            compact
            onSelectDate={() => !editing && navigateTo({ module: 'checkin' })}
          />
        ) : null;

      default:
        return null;
    }
  };

  // Shared custom pill toggle (follows active accent preset cleanly across light & dark)
  const renderPillToggle = (opts: {
    checked: boolean;
    label: string;
    icon?: string;
    onClick: () => void;
    keyProp?: string;
  }) => (
    <button
      key={opts.keyProp}
      type="button"
      onClick={opts.onClick}
      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-medium transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/35 active:scale-[0.97] ${
        opts.checked
          ? 'bg-primary-soft border-primary/40 text-primary'
          : 'bg-elevated/55 border-border text-txt-muted hover:text-txt hover:border-border-strong'
      }`}
    >
      <span
        className={`w-4 h-4 rounded-[5px] flex items-center justify-center shrink-0 transition-all duration-150 ${
          opts.checked
            ? 'bg-primary text-white shadow-sm'
            : 'border border-border-strong bg-card'
        }`}
      >
        {opts.checked && <Check className="w-3 h-3 stroke-[3]" />}
      </span>
      {opts.icon && <span className="leading-none">{opts.icon}</span>}
      <span>{opts.label}</span>
    </button>
  );

  return (
    <div ref={scrollContainerRef} className="h-full overflow-y-auto p-6">
      <div className="max-w-6xl mx-auto space-y-5">
        {/* Welcome banner (button count & Customize button position strictly locked!) */}
        <div className="wb-card p-5 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4 bg-gradient-to-br from-card via-card to-primary/[0.08]">
          <div className="min-w-0">
            <div className="text-xs text-txt-muted">{todayDisplay}</div>
            <h2 className="text-xl font-bold text-txt mt-1 truncate">
              {greeting}，开启今天的深度专注吧 ✨
            </h2>
            {showCheckin && checkin?.checkedInToday && (
              <p className="text-sm text-txt-secondary mt-1 truncate">
                今日已签到 · 当前已连续打卡 {checkin.currentStreak} 天
              </p>
            )}
          </div>
          <div className="flex flex-wrap xl:flex-nowrap items-center gap-2 shrink-0">
            {showCheckin &&
              (checkin?.checkedInToday ? (
                <button
                  type="button"
                  onClick={() => navigateTo({ module: 'checkin' })}
                  className="wb-btn-outline px-3 py-1.5 text-[13px] shrink-0 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 bg-emerald-500/5"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" /> 今日已签到
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleQuickCheckin}
                  className="wb-btn-primary px-3 py-1.5 text-[13px] shrink-0"
                >
                  <CalendarCheck className="w-3.5 h-3.5" /> 立即签到
                </button>
              ))}
            {showPomodoro && (
              <button
                type="button"
                onClick={() => openFocusScreen()}
                className="wb-btn-outline px-3 py-1.5 text-[13px] shrink-0"
              >
                <Maximize2 className="w-3.5 h-3.5 text-primary" /> 沉浸专注
              </button>
            )}
            {showNotes && (
              <button
                type="button"
                onClick={() => navigateTo({ module: 'notes', action: 'new-note' })}
                className="wb-btn-outline px-3 py-1.5 text-[13px] shrink-0"
              >
                <Plus className="w-3.5 h-3.5" /> 新建笔记
              </button>
            )}
            <button
              type="button"
              onClick={() => navigateTo({ module: 'plugins' })}
              className="wb-btn-outline px-3 py-1.5 text-[13px] shrink-0"
            >
              <Puzzle className="w-3.5 h-3.5 text-primary" /> 插件中心
            </button>
            <button
              type="button"
              onClick={() => setEditing((v) => !v)}
              className={`min-w-[116px] justify-center px-3 py-1.5 text-[13px] shrink-0 ${
                editing
                  ? 'wb-btn-primary'
                  : 'wb-btn-outline border-primary/35 bg-primary/10 text-primary hover:bg-primary/15'
              }`}
            >
              {editing ? (
                <>
                  <Check className="w-3.5 h-3.5" /> 完成自定义
                </>
              ) : (
                <>
                  <Settings2 className="w-3.5 h-3.5" /> 自定义首页
                </>
              )}
            </button>
          </div>
        </div>

        {/* Unified Edit Mode Drawer (Restore Defaults + unified accent pill toggles live here) */}
        {editing && (
          <div className="wb-card wb-drawer-enter p-4 border-primary/35 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-txt">显示 / 添加首页卡片</div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {renderPillToggle({
                  checked: showKpi,
                  label: '顶部 4 项数据概览',
                  onClick: handleToggleKpi,
                })}
                <button
                  type="button"
                  onClick={handleResetLayout}
                  className="wb-btn-outline px-3 py-1.5 text-xs"
                  title="恢复默认首页卡片与顺序"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> 恢复默认
                </button>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {availableCards.map((c) => {
                const meta = getCardMeta(c.id);
                return renderPillToggle({
                  keyProp: c.id,
                  checked: c.visible,
                  icon: meta.icon,
                  label: meta.title,
                  onClick: () => toggleCardVisible(c.id),
                });
              })}
            </div>
          </div>
        )}

        {/* KPI cards (togglable in Customize mode; only for enabled modules) */}
        {showKpi && (showCheckin || showPomodoro || showTodos || showNotes) && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 wb-drawer-enter">
            {showCheckin && (
              <button
                type="button"
                onClick={() => navigateTo({ module: 'checkin' })}
                className="wb-card p-4 text-left hover:border-border-strong transition"
              >
                <div className="flex items-center justify-between text-txt-muted text-xs">
                  <span>连续签到</span>
                  <Flame className="w-4 h-4 text-amber-500" />
                </div>
                <div className="text-2xl font-bold text-txt mt-2 tabular-nums">
                  {checkin?.currentStreak ?? 0}{' '}
                  <span className="text-xs font-normal text-txt-muted">天</span>
                </div>
                <div className="text-[11px] text-txt-muted mt-1">
                  累计 {checkin?.totalDays ?? 0} 天
                </div>
              </button>
            )}

            {showPomodoro && (
              <button
                type="button"
                onClick={() => navigateTo({ module: 'pomodoro' })}
                className="wb-card p-4 text-left hover:border-border-strong transition"
              >
                <div className="flex items-center justify-between text-txt-muted text-xs">
                  <span>今日专注</span>
                  <Timer className="w-4 h-4 text-primary" />
                </div>
                <div className="text-2xl font-bold text-txt mt-2 tabular-nums">
                  {pomoStats?.todayMinutes ?? 0}{' '}
                  <span className="text-xs font-normal text-txt-muted">分钟</span>
                </div>
                <div className="text-[11px] text-txt-muted mt-1">
                  完成 {pomoStats?.todayCount ?? 0} 次番茄
                </div>
              </button>
            )}

            {showTodos && (
              <button
                type="button"
                onClick={() => navigateTo({ module: 'todos' })}
                className="wb-card p-4 text-left hover:border-border-strong transition"
              >
                <div className="flex items-center justify-between text-txt-muted text-xs">
                  <span>今日任务完成度</span>
                  <CheckCircle2 className="w-4 h-4 text-success" />
                </div>
                <div className="text-2xl font-bold text-txt mt-2 tabular-nums">
                  {todoStats?.today.rate ?? 0}%
                </div>
                <div className="text-[11px] text-txt-muted mt-1">
                  已完成 {todoStats?.today.done ?? 0} / {todoStats?.today.total ?? 0} 项
                </div>
              </button>
            )}

            {showNotes && (
              <button
                type="button"
                onClick={() => navigateTo({ module: 'notes' })}
                className="wb-card p-4 text-left hover:border-border-strong transition"
              >
                <div className="flex items-center justify-between text-txt-muted text-xs">
                  <span>知识笔记</span>
                  <FileText className="w-4 h-4 text-violet-500" />
                </div>
                <div className="text-2xl font-bold text-txt mt-2 tabular-nums">
                  {totalNoteCount}{' '}
                  <span className="text-xs font-normal text-txt-muted">篇</span>
                </div>
                <div className="text-[11px] text-txt-muted mt-1 truncate">
                  {recentNotes[0] ? `最近：${recentNotes[0].title}` : '暂无笔记'}
                </div>
              </button>
            )}
          </div>
        )}

        {/* Single Unified Bento 12-Column Grid */}
        {visibleCards.length === 0 ? (
          <div className="wb-card p-10 text-center border-dashed">
            <div className="text-sm font-medium text-txt">首页暂时没有显示任何卡片</div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 lg:auto-rows-[220px] grid-flow-dense gap-5">
            {visibleCards.map((card, idx) => {
              const meta = getCardMeta(card.id);
              const spanClass = card.span === 12 ? 'lg:col-span-12' : 'lg:col-span-6';
              const rowClass = card.rows === 2 ? 'lg:row-span-2' : 'lg:row-span-1';
              const minHeightClass = card.rows === 2 ? 'min-h-[460px]' : 'min-h-[220px]';
              const isDraggedPlaceholder = activeDrag?.id === card.id;

              return (
                <article
                  key={card.id}
                  ref={(el) => {
                    if (el) {
                      cardElMapRef.current.set(card.id, el);
                    } else {
                      cardElMapRef.current.delete(card.id);
                    }
                  }}
                  onPointerDown={(e) => handleCardPointerDown(e, card.id)}
                  className={`${spanClass} ${rowClass} ${minHeightClass} wb-card p-4 h-full flex flex-col gap-2.5 overflow-hidden select-none ${
                    editing
                      ? isDraggedPlaceholder
                        ? 'opacity-35 scale-[0.985] border-dashed border-primary/60 bg-primary/10'
                        : 'border-dashed border-primary/40 hover:border-primary/70 cursor-grab active:cursor-grabbing'
                      : ''
                  } ${editing ? 'transition-[opacity,border-color,background-color] duration-200' : ''}`}
                >
                  {/* Unified Card Header */}
                  <div className="flex items-center justify-between gap-2 shrink-0 min-w-0">
                    <h3 className="text-sm font-semibold text-txt flex items-center gap-1.5 min-w-0">
                      {editing && (
                        <GripVertical className="w-3.5 h-3.5 text-txt-muted shrink-0" />
                      )}
                      {meta.icon && <span className="leading-none shrink-0">{meta.icon}</span>}
                      <span className="truncate">{meta.title}</span>
                    </h3>
                    {editing ? (
                      <div className="flex items-center gap-1 shrink-0 text-[11px]">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveCard(card.id, -1)}
                          title="上移"
                          className="p-1 rounded-lg border border-border bg-elevated/60 hover:bg-hover active:scale-95 transition disabled:opacity-35"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === visibleCards.length - 1}
                          onClick={() => moveCard(card.id, 1)}
                          title="下移"
                          className="p-1 rounded-lg border border-border bg-elevated/60 hover:bg-hover active:scale-95 transition disabled:opacity-35"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleCardSpan(card.id)}
                          title="切换宽度：半宽 / 整行"
                          className="px-2 py-0.5 rounded-lg border border-border bg-elevated/60 hover:bg-hover active:scale-95 transition font-medium text-txt"
                        >
                          {card.span === 12 ? '↔ 整行' : '↔ 半宽'}
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleCardRows(card.id)}
                          title="切换高度：1格高 / 2格高"
                          className="px-2 py-0.5 rounded-lg border border-border bg-elevated/60 hover:bg-hover active:scale-95 transition font-medium text-txt tabular-nums"
                        >
                          {card.rows === 2 ? '↕ 2格高' : '↕ 1格高'}
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleCardVisible(card.id)}
                          title="从首页隐藏"
                          className="p-1 rounded-lg border border-border bg-elevated/60 hover:text-danger hover:border-danger/40 active:scale-95 transition"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ) : (
                      renderNormalAction(card.id, meta.plugin)
                    )}
                  </div>

                  {/* Unified Scrollable Body (pointer events paused on iframes/controls while editing) */}
                  <div
                    className={`flex-1 min-h-0 overflow-y-auto ${
                      editing ? 'pointer-events-none opacity-85 transition-opacity duration-150' : ''
                    }`}
                  >
                    {renderCardBody(card, meta.plugin)}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* GPU-accelerated Floating Card Preview during Pointer Drag */}
      {activeDrag && (
        <div
          ref={floatingRef}
          className="fixed top-0 left-0 z-50 pointer-events-none rounded-2xl border border-primary/50 bg-card/95 backdrop-blur-md p-4 flex flex-col gap-3 wb-drag-float ring-2 ring-primary/25"
          style={{
            width: activeDrag.width,
            height: activeDrag.height,
            transform: `translate3d(${activeDrag.initialX}px, ${activeDrag.initialY}px, 0) scale(1.025)`,
          }}
        >
          <div className="flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1.5 text-sm font-semibold text-txt min-w-0">
              <GripVertical className="w-4 h-4 text-primary shrink-0" />
              {activeDrag.icon && <span className="leading-none shrink-0">{activeDrag.icon}</span>}
              <span className="truncate">{activeDrag.title}</span>
            </div>
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-primary-soft text-primary font-medium shrink-0">
              {activeDrag.span === 12 ? '整行' : '半宽'} · {activeDrag.rows === 2 ? '2格高' : '1格高'}
            </span>
          </div>
          <div className="flex-1 rounded-xl border border-border/70 bg-elevated/45 flex items-center justify-center text-xs text-txt-muted">
            松开鼠标放到当前位置
          </div>
        </div>
      )}
    </div>
  );
};
