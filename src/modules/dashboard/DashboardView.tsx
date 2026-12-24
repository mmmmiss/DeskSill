import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  CalendarCheck,
  CheckCircle2,
  Circle,
  FileText,
  Flame,
  GitBranch,
  Maximize2,
  Network,
  Pause,
  PictureInPicture2,
  Play,
  Plus,
  Puzzle,
  Timer,
} from 'lucide-react';
import { playChime } from '../../core/sound';
import { useAppStore } from '../../store/useAppStore';
import { useDataStore } from '../../store/useDataStore';
import { usePomodoroStore } from '../../store/usePomodoroStore';
import type {
  CheckinSummary,
  DiagramMeta,
  NoteMeta,
  PomodoroStats,
  TodoItem,
  TodoStats,
} from '../../types/workbench';
import { YearlyHeatmap } from '../checkin/YearlyHeatmap';

function fmtClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export const DashboardView: React.FC = () => {
  const navigateTo = useAppStore((s) => s.navigateTo);
  const toggleFloatingTimer = useAppStore((s) => s.toggleFloatingTimer);
  const openFocusScreen = useAppStore((s) => s.openFocusScreen);
  const config = useAppStore((s) => s.config);
  const plugins = useAppStore((s) => s.plugins);
  const pushToast = useAppStore((s) => s.pushToast);

  const enabled = new Set(config?.enabledModules || []);
  const showCheckin = enabled.has('checkin');
  const showPomodoro = enabled.has('pomodoro');
  const showTodos = enabled.has('todos');
  const showNotes = enabled.has('notes');
  const showDiagrams = enabled.has('mindmap') || enabled.has('flowchart');
  const activePlugins = plugins.filter((p) => p.enabled && !p.error);

  const version = useDataStore((s) => s.version);
  const bumpCheckin = useDataStore((s) => s.bumpCheckin);
  const bumpTodos = useDataStore((s) => s.bumpTodos);

  const pomoStatus = usePomodoroStore((s) => s.status);
  const pomoMode = usePomodoroStore((s) => s.mode);
  const pomoRemaining = usePomodoroStore((s) => s.remainingSeconds);
  const pomoElapsed = usePomodoroStore((s) => s.elapsedSeconds);
  const pomoTopic = usePomodoroStore((s) => s.boundTodoTitle || s.topic);
  const pomoToggle = usePomodoroStore((s) => s.toggle);

  const [checkin, setCheckin] = useState<CheckinSummary | null>(null);
  const [todoStats, setTodoStats] = useState<TodoStats | null>(null);
  const [todos, setTodos] = useState<TodoItem[]>([]);
  const [pomoStats, setPomoStats] = useState<PomodoroStats | null>(null);
  const [recentNotes, setRecentNotes] = useState<NoteMeta[]>([]);
  const [totalNoteCount, setTotalNoteCount] = useState(0);
  const [recentDiagrams, setRecentDiagrams] = useState<DiagramMeta[]>([]);

  const loadAll = useCallback(async () => {
    const [ci, ts, td, ps, nt, dg] = await Promise.all([
      window.workbenchAPI.checkin.getSummary(),
      window.workbenchAPI.todo.getStats(14),
      window.workbenchAPI.todo.list(),
      window.workbenchAPI.pomodoro.getStats(),
      window.workbenchAPI.notes.list(),
      window.workbenchAPI.diagrams.list(),
    ]);
    setCheckin(ci);
    setTodoStats(ts);
    setTodos(td.filter((t) => t.status === 'todo').slice(0, 6));
    setPomoStats(ps);
    setTotalNoteCount(nt.length);
    setRecentNotes(nt.slice(0, 5));
    setRecentDiagrams(dg.slice(0, 4));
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

  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="max-w-6xl mx-auto space-y-5">
        {/* Welcome banner */}
        <div className="wb-card p-6 flex flex-wrap items-center justify-between gap-4 bg-gradient-to-br from-card via-card to-primary-soft/45">
          <div>
            <div className="text-xs text-txt-muted">{todayDisplay}</div>
            <h2 className="text-xl font-bold text-txt mt-1">{greeting}，开启今天的深度专注吧 ✨</h2>
            <p className="text-sm text-txt-secondary mt-1">
              {showCheckin && checkin?.checkedInToday
                ? `今日已签到 · 当前已连续打卡 ${checkin.currentStreak} 天，继续保持！`
                : '这是一个模块化的个人工作台，你可以自由开关功能或用 AI 定制新插件。'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {showCheckin && (
              checkin?.checkedInToday ? (
                <button
                  type="button"
                  onClick={() => navigateTo({ module: 'checkin' })}
                  className="wb-btn-outline text-emerald-600 dark:text-emerald-400 border-emerald-500/30 bg-emerald-500/5"
                >
                  <CheckCircle2 className="w-4 h-4" /> 今日已签到
                </button>
              ) : (
                <button type="button" onClick={handleQuickCheckin} className="wb-btn-primary">
                  <CalendarCheck className="w-4 h-4" /> 立即签到
                </button>
              )
            )}
            {showPomodoro && (
              <button
                type="button"
                onClick={() => openFocusScreen()}
                className="wb-btn-outline"
              >
                <Maximize2 className="w-4 h-4 text-primary" /> 沉浸专注
              </button>
            )}
            {showNotes && (
              <button
                type="button"
                onClick={() => navigateTo({ module: 'notes', action: 'new-note' })}
                className="wb-btn-outline"
              >
                <Plus className="w-4 h-4" /> 新建笔记
              </button>
            )}
            <button
              type="button"
              onClick={() => navigateTo({ module: 'plugins' })}
              className="wb-btn-outline"
            >
              <Puzzle className="w-4 h-4 text-primary" /> 插件中心
            </button>
          </div>
        </div>

        {/* My Installed Plugins Strip */}
        {activePlugins.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-txt-muted mr-1">我的扩展插件：</span>
            {activePlugins.map((p) => (
              <button
                key={p.manifest.id}
                type="button"
                onClick={() => navigateTo({ module: `plugin:${p.manifest.id}` })}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-card border border-border hover:border-primary/40 hover:bg-primary-soft/50 text-xs font-medium text-txt transition"
              >
                <span>{p.manifest.icon || '🧩'}</span>
                <span>{p.manifest.name}</span>
              </button>
            ))}
          </div>
        )}

        {/* KPI cards (only for enabled modules) */}
        {(showCheckin || showPomodoro || showTodos || showNotes) && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {showCheckin && (
          <button
            type="button"
            onClick={() => navigateTo({ module: 'checkin' })}
            className={`wb-card p-4 text-left hover:border-border-strong transition`}
          >
            <div className="flex items-center justify-between text-txt-muted text-xs">
              <span>连续签到</span>
              <Flame className="w-4 h-4 text-amber-500" />
            </div>
            <div className="text-2xl font-bold text-txt mt-2 tabular-nums">
              {checkin?.currentStreak ?? 0} <span className="text-xs font-normal text-txt-muted">天</span>
            </div>
            <div className="text-[11px] text-txt-muted mt-1">累计 {checkin?.totalDays ?? 0} 天</div>
          </button>
          )}

          {showPomodoro && (
          <button
            type="button"
            onClick={() => navigateTo({ module: 'pomodoro' })}
            className={`wb-card p-4 text-left hover:border-border-strong transition`}
          >
            <div className="flex items-center justify-between text-txt-muted text-xs">
              <span>今日专注</span>
              <Timer className="w-4 h-4 text-primary" />
            </div>
            <div className="text-2xl font-bold text-txt mt-2 tabular-nums">
              {pomoStats?.todayMinutes ?? 0} <span className="text-xs font-normal text-txt-muted">分钟</span>
            </div>
            <div className="text-[11px] text-txt-muted mt-1">完成 {pomoStats?.todayCount ?? 0} 次番茄</div>
          </button>
          )}

          {showTodos && (
          <button
            type="button"
            onClick={() => navigateTo({ module: 'todos' })}
            className={`wb-card p-4 text-left hover:border-border-strong transition`}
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
            className={`wb-card p-4 text-left hover:border-border-strong transition`}
          >
            <div className="flex items-center justify-between text-txt-muted text-xs">
              <span>本周任务达成</span>
              <FileText className="w-4 h-4 text-violet-500" />
            </div>
            <div className="text-2xl font-bold text-txt mt-2 tabular-nums">
              {todoStats?.week.rate ?? 0}%
            </div>
            <div className="text-[11px] text-txt-muted mt-1">
              知识文档 {totalNoteCount} 篇
            </div>
          </button>
          )}
        </div>
        )}

        {/* Middle grid: Todos + Quick Pomodoro */}
        {(showTodos || showPomodoro) && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {showTodos && (
          <div className={`${showPomodoro ? 'lg:col-span-7' : 'lg:col-span-12'} wb-card p-5 flex flex-col`}>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-txt">待办清单速览</h3>
              <button
                type="button"
                onClick={() => navigateTo({ module: 'todos' })}
                className="text-xs text-primary hover:underline flex items-center gap-1"
              >
                查看全部 <ArrowRight className="w-3 h-3" />
              </button>
            </div>
            {todos.length === 0 ? (
              <div className="py-10 text-center text-sm text-txt-muted">所有待办都清空啦 🎉</div>
            ) : (
              <div className="space-y-2 flex-1">
                {todos.map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center gap-3 p-2.5 rounded-xl hover:bg-hover transition cursor-pointer"
                    onClick={() => navigateTo({ module: 'todos', todoId: t.id })}
                  >
                    <button
                      type="button"
                      onClick={async (e) => {
                        e.stopPropagation();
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
                            <div className="h-full bg-primary rounded-full" style={{ width: `${t.progress}%` }} />
                          </div>
                          <span className="text-[10px] text-txt-muted tabular-nums">{t.progress}%</span>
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
          )}

          {showPomodoro && (
          <div className={`${showTodos ? 'lg:col-span-5' : 'lg:col-span-12'} wb-card p-5 flex flex-col justify-between bg-gradient-to-br from-card to-primary-soft/40`}>
            <div>
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-txt">快捷番茄钟</span>
                <span className="wb-badge bg-card border border-border text-txt-secondary">
                  {pomoStatus === 'running' ? '进行中' : pomoStatus === 'paused' ? '已暂停' : '空闲'}
                </span>
              </div>
              <div className="text-[12px] text-txt-muted mt-1 truncate">当前主题：{pomoTopic || '自由专注'}</div>
              <div className="text-[48px] font-bold font-mono tabular-nums text-txt tracking-tight mt-4 leading-none">
                {fmtClock(pomoMode === 'stopwatch' ? pomoElapsed : pomoRemaining)}
              </div>
            </div>
            <div className="flex items-center gap-2 mt-6">
              <button type="button" onClick={pomoToggle} className="wb-btn-primary flex-1">
                {pomoStatus === 'running' ? (
                  <>
                    <Pause className="w-4 h-4" /> 暂停
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4" /> 开始专注
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => toggleFloatingTimer()}
                title="置顶迷你小窗"
                className="wb-btn-outline px-3"
              >
                <PictureInPicture2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => navigateTo({ module: 'pomodoro' })}
                className="wb-btn-outline px-3 text-xs"
              >
                完整视图
              </button>
            </div>
          </div>
          )}
        </div>
        )}

        {/* Bottom grid: Recent Notes + Diagrams */}
        {(showNotes || showDiagrams) && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {showNotes && (
          <div className={`${showDiagrams ? 'lg:col-span-6' : 'lg:col-span-12'} wb-card p-5`}>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-txt">最近笔记</h3>
              <button
                type="button"
                onClick={() => navigateTo({ module: 'notes' })}
                className="text-xs text-primary hover:underline flex items-center gap-1"
              >
                打开笔记 <ArrowRight className="w-3 h-3" />
              </button>
            </div>
            <div className="space-y-1.5">
              {recentNotes.map((n) => (
                <button
                  key={n.path}
                  type="button"
                  onClick={() => navigateTo({ module: 'notes', notePath: n.path })}
                  className="w-full flex items-center gap-3 p-2.5 rounded-xl hover:bg-hover text-left transition"
                >
                  <FileText className="w-4 h-4 text-primary shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-txt truncate">{n.title}</div>
                    <div className="text-xs text-txt-muted truncate">{n.excerpt || n.folder || '未分类'}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>
          )}

          {showDiagrams && (
          <div className={`${showNotes ? 'lg:col-span-6' : 'lg:col-span-12'} wb-card p-5`}>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-txt">思维导图 & 流程图</h3>
              <div className="flex items-center gap-2 text-xs">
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
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {recentDiagrams.map((d) => (
                <button
                  key={`${d.kind}:${d.id}`}
                  type="button"
                  onClick={() => navigateTo({ module: d.kind, diagramId: d.id })}
                  className="p-3 rounded-xl border border-border bg-elevated/40 hover:bg-hover hover:border-border-strong text-left transition"
                >
                  <div className="flex items-center gap-2 mb-1">
                    {d.kind === 'mindmap' ? (
                      <Network className="w-4 h-4 text-indigo-500" />
                    ) : (
                      <GitBranch className="w-4 h-4 text-amber-500" />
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
          </div>
          )}
        </div>
        )}

        {/* Yearly heatmap preview */}
        {showCheckin && checkin && (
          <div className={`wb-card p-5`}>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-semibold text-txt">年度学习活跃热力图</h3>
              <button
                type="button"
                onClick={() => navigateTo({ module: 'checkin' })}
                className="text-xs text-primary hover:underline"
              >
                去打卡页
              </button>
            </div>
            <YearlyHeatmap heatmap={checkin.heatmap} compact onSelectDate={() => navigateTo({ module: 'checkin' })} />
          </div>
        )}
      </div>
    </div>
  );
};
