import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { isImeComposing } from '../../core/ime';
import {
  ArrowRight,
  CalendarCheck,
  CheckSquare,
  FilePlus2,
  FileText,
  GitBranch,
  Maximize2,
  Network,
  PictureInPicture2,
  Plus,
  Puzzle,
  Search,
  Sparkles,
  Timer,
} from 'lucide-react';
import { getOrderedEnabledBuiltinModules, WORKBENCH_MODULES } from '../../core/moduleRegistry';
import { useAppStore } from '../../store/useAppStore';
import { usePomodoroStore } from '../../store/usePomodoroStore';
import type { SearchResultItem } from '../../types/workbench';

interface QuickAction {
  id: string;
  label: string;
  hint: string;
  icon: React.ReactNode;
  run: () => void;
}

export const CommandPalette: React.FC = () => {
  const open = useAppStore((s) => s.commandPaletteOpen);
  const setOpen = useAppStore((s) => s.setCommandPaletteOpen);
  const navigateTo = useAppStore((s) => s.navigateTo);
  const toggleFloatingTimer = useAppStore((s) => s.toggleFloatingTimer);
  const openFocusScreen = useAppStore((s) => s.openFocusScreen);
  const config = useAppStore((s) => s.config);
  const plugins = useAppStore((s) => s.plugins);
  const pomoToggle = usePomodoroStore((s) => s.toggle);

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResultItem[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [keyboardNavSeq, setKeyboardNavSeq] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const quickActions = useMemo<QuickAction[]>(() => {
    const enabled = new Set(config?.enabledModules || []);
    const visibleModules = [
      WORKBENCH_MODULES[0],
      ...getOrderedEnabledBuiltinModules(config?.enabledModules || []),
      ...WORKBENCH_MODULES.filter((m) => m.group === 'system'),
    ];
    const activePlugins = plugins.filter((p) => p.enabled && !p.error);

    return [
      {
        id: 'qa-focus-screen',
        label: '进入全屏沉浸专注模式',
        hint: '动态壁纸 · 滑鼠退出',
        icon: <Maximize2 className="w-4 h-4 text-primary" />,
        run: () => {
          openFocusScreen();
          setOpen(false);
        },
      },
      {
        id: 'qa-plugin-studio',
        label: '打开插件中心 / AI Agent 工坊',
        hint: '模块化扩展',
        icon: <Sparkles className="w-4 h-4 text-violet-500" />,
        run: () => navigateTo({ module: 'plugins' }),
      },
      ...(enabled.has('notes')
        ? [
            {
              id: 'qa-new-note',
              label: '新建知识笔记',
              hint: '打开模板弹窗创建',
              icon: <FilePlus2 className="w-4 h-4 text-primary" />,
              run: () => navigateTo({ module: 'notes', action: 'new-note' }),
            },
          ]
        : []),
      ...(enabled.has('todos')
        ? [
            {
              id: 'qa-new-todo',
              label: '新建待办任务',
              hint: '前往待办清单',
              icon: <Plus className="w-4 h-4 text-success" />,
              run: () => navigateTo({ module: 'todos', action: 'new-todo' }),
            },
          ]
        : []),
      ...(enabled.has('checkin')
        ? [
            {
              id: 'qa-checkin',
              label: '今日签到打卡',
              hint: '记录状态与心得',
              icon: <CalendarCheck className="w-4 h-4 text-warning" />,
              run: () => navigateTo({ module: 'checkin' }),
            },
          ]
        : []),
      ...(enabled.has('pomodoro')
        ? [
            {
              id: 'qa-pomo-toggle',
              label: '开始 / 暂停番茄钟',
              hint: '快捷键控制',
              icon: <Timer className="w-4 h-4 text-danger" />,
              run: () => {
                pomoToggle();
                setOpen(false);
              },
            },
            {
              id: 'qa-float',
              label: '打开 / 隐藏置顶番茄小窗',
              hint: '桌面悬浮置顶',
              icon: <PictureInPicture2 className="w-4 h-4 text-primary" />,
              run: () => {
                toggleFloatingTimer();
                setOpen(false);
              },
            },
          ]
        : []),
      ...visibleModules.map((m) => {
        const Icon = m.icon;
        return {
          id: `mod-${m.id}`,
          label: `前往：${m.label}`,
          hint: m.shortLabel,
          icon: <Icon className="w-4 h-4 text-txt-muted" />,
          run: () => navigateTo({ module: m.id }),
        };
      }),
      ...activePlugins.map((p) => ({
        id: `plug-${p.manifest.id}`,
        label: `插件：${p.manifest.name}`,
        hint: p.manifest.version,
        icon: <Puzzle className="w-4 h-4 text-primary" />,
        run: () => navigateTo({ module: `plugin:${p.manifest.id}` }),
      })),
    ];
  }, [config?.enabledModules, plugins, navigateTo, openFocusScreen, pomoToggle, setOpen, toggleFloatingTimer]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    const focusTimer = window.setTimeout(() => inputRef.current?.focus(), 20);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, setOpen]);

  useEffect(() => {
    if (!open || keyboardNavSeq === 0) return;
    const activeEl = listRef.current?.querySelector<HTMLElement>(
      `[data-cmd-index="${activeIndex}"]`
    );
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [open, activeIndex, keyboardNavSeq]);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    const timer = window.setTimeout(async () => {
      try {
        const rows = await window.workbenchAPI.search.query(query);
        if (alive) {
          setResults(rows);
          setActiveIndex(0);
        }
      } catch {
        if (alive) setResults([]);
      }
    }, 100);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [open, query]);

  const filteredActions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return quickActions.slice(0, 6);
    return quickActions.filter(
      (a) => a.label.toLowerCase().includes(q) || a.hint.toLowerCase().includes(q)
    );
  }, [quickActions, query]);

  const combined = useMemo(() => {
    const out: Array<
      | { type: 'result'; item: SearchResultItem }
      | { type: 'action'; item: QuickAction }
    > = [];
    for (const r of results) out.push({ type: 'result', item: r });
    for (const a of filteredActions) out.push({ type: 'action', item: a });
    return out;
  }, [results, filteredActions]);

  const executeEntry = (entry: (typeof combined)[number]) => {
    if (entry.type === 'action') {
      entry.item.run();
      return;
    }
    const r = entry.item;
    if (r.kind === 'note') navigateTo({ module: 'notes', notePath: r.target });
    else if (r.kind === 'todo') navigateTo({ module: 'todos', todoId: Number(r.target) });
    else if (r.kind === 'mindmap') navigateTo({ module: 'mindmap', diagramId: r.target });
    else if (r.kind === 'flowchart') navigateTo({ module: 'flowchart', diagramId: r.target });
  };

  if (!open || typeof document === 'undefined') return null;

  const iconForKind = (kind: SearchResultItem['kind']) => {
    if (kind === 'note') return <FileText className="w-4 h-4 text-primary" />;
    if (kind === 'todo') return <CheckSquare className="w-4 h-4 text-success" />;
    if (kind === 'mindmap') return <Network className="w-4 h-4 text-indigo-500" />;
    return <GitBranch className="w-4 h-4 text-amber-500" />;
  };

  const labelForKind = (kind: SearchResultItem['kind']) => {
    if (kind === 'note') return '笔记';
    if (kind === 'todo') return '待办';
    if (kind === 'mindmap') return '导图';
    return '流程图';
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center pt-[12vh] bg-black/40 backdrop-blur-[2px] px-4"
      onMouseDown={() => setOpen(false)}
    >
      <div
        className="w-full max-w-xl bg-card border border-border rounded-2xl shadow-float overflow-hidden"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-border">
          <Search className="w-4 h-4 text-txt-muted shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setOpen(false);
              else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex((i) => Math.max(0, Math.min(combined.length - 1, i + 1)));
                setKeyboardNavSeq((n) => n + 1);
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((i) => Math.max(0, i - 1));
                setKeyboardNavSeq((n) => n + 1);
              } else if (e.key === 'Enter' && !isImeComposing(e) && combined[activeIndex]) {
                e.preventDefault();
                executeEntry(combined[activeIndex]);
              }
            }}
            placeholder="搜索笔记、待办、思维导图、流程图或快捷操作…"
            className="flex-1 bg-transparent text-sm text-txt placeholder:text-txt-muted focus:outline-none"
          />
          <kbd className="text-[10px] px-1.5 py-0.5 rounded bg-elevated border border-border text-txt-muted font-mono">
            ESC
          </kbd>
        </div>

        <div ref={listRef} className="max-h-[52vh] overflow-y-auto p-2">
          {combined.length === 0 ? (
            <div className="py-10 text-center text-sm text-txt-muted">没有找到匹配的内容</div>
          ) : (
            <>
              {results.length > 0 && (
                <div className="px-2.5 py-1 text-[11px] font-semibold text-txt-muted uppercase">
                  内容匹配
                </div>
              )}
              {results.map((item, idx) => {
                const selected = idx === activeIndex;
                return (
                  <button
                    key={item.id}
                    data-cmd-index={idx}
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => executeEntry({ type: 'result', item })}
                    className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-left transition ${
                      selected ? 'bg-primary-soft text-primary' : 'hover:bg-hover text-txt'
                    }`}
                  >
                    <div className="w-7 h-7 rounded-lg bg-elevated flex items-center justify-center shrink-0">
                      {iconForKind(item.kind)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium truncate">{item.title}</div>
                      <div className="text-xs text-txt-muted truncate">{item.subtitle}</div>
                    </div>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-elevated text-txt-secondary shrink-0">
                      {labelForKind(item.kind)}
                    </span>
                  </button>
                );
              })}

              {filteredActions.length > 0 && (
                <div className="px-2.5 pt-2.5 pb-1 text-[11px] font-semibold text-txt-muted uppercase">
                  快捷操作
                </div>
              )}
              {filteredActions.map((act, localIdx) => {
                const idx = results.length + localIdx;
                const selected = idx === activeIndex;
                return (
                  <button
                    key={act.id}
                    data-cmd-index={idx}
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => executeEntry({ type: 'action', item: act })}
                    className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-left transition ${
                      selected ? 'bg-primary-soft text-primary' : 'hover:bg-hover text-txt'
                    }`}
                  >
                    <div className="w-7 h-7 rounded-lg bg-elevated flex items-center justify-center shrink-0">
                      {act.icon}
                    </div>
                    <div className="flex-1 text-sm font-medium truncate">{act.label}</div>
                    <span className="text-xs text-txt-muted flex items-center gap-1 shrink-0">
                      {act.hint}
                      <ArrowRight className="w-3 h-3" />
                    </span>
                  </button>
                );
              })}
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
