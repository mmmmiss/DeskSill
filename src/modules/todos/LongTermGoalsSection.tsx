import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ListPlus,
  Minus,
  Pin,
  Plus,
  Repeat,
  Search,
  Trash2,
} from 'lucide-react';
import { Modal } from '../../components/common/Modal';
import { WbCategorySelect } from '../../components/common/WbCategorySelect';
import { WbDatePicker } from '../../components/common/WbDatePicker';
import { WbSelect, type WbSelectOption } from '../../components/common/WbSelect';
import { WbSwitch } from '../../components/common/WbSwitch';
import { useAppStore } from '../../store/useAppStore';
import { useDataStore } from '../../store/useDataStore';
import type { TodoGoal, TodoGoalStatus } from '../../types/workbench';

interface LongTermGoalsSectionProps {
  goals: TodoGoal[];
  categories: string[];
  selectedPlanId: number | null;
  onSelectPlan: (id: number | null) => void;
  onChanged: () => void;
}

const STATUS_META: Record<
  Exclude<TodoGoalStatus, 'archived'>,
  { label: string; badgeCls: string; dotCls: string }
> = {
  completed: {
    label: '已完成',
    badgeCls:
      'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
    dotCls: 'bg-emerald-500',
  },
  active: {
    label: '进行中',
    badgeCls:
      'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/25',
    dotCls: 'bg-amber-500',
  },
  not_started: {
    label: '未开始',
    badgeCls:
      'bg-slate-500/12 text-slate-600 dark:text-slate-300 border-slate-500/20',
    dotCls: 'bg-slate-400',
  },
};

const SORT_OPTIONS: WbSelectOption[] = [
  { value: 'default', label: '默认排序' },
  { value: 'progress_desc', label: '进度从高到低' },
  { value: 'progress_asc', label: '进度从低到高' },
  { value: 'updated_desc', label: '最近更新' },
];

interface StatusPillMenuProps {
  status: TodoGoalStatus;
  onChange: (next: Exclude<TodoGoalStatus, 'archived'>) => void;
}

const StatusPillMenu: React.FC<StatusPillMenuProps> = ({ status, onChange }) => {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const safeStatus: Exclude<TodoGoalStatus, 'archived'> =
    status === 'archived' ? 'not_started' : status;
  const meta = STATUS_META[safeStatus];

  const updatePos = useCallback(() => {
    const el = btnRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const estH = 120;
    const openUp = window.innerHeight - rect.bottom - 12 < estH && rect.top > estH;
    setPos({
      left: Math.min(rect.left, window.innerWidth - 136),
      top: openUp ? Math.max(12, rect.top - estH - 4) : rect.bottom + 4,
    });
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePos();
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (btnRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('scroll', updatePos, true);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('scroll', updatePos, true);
    };
  }, [open, updatePos]);

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-medium whitespace-nowrap transition hover:brightness-95 dark:hover:brightness-110 select-none ${meta.badgeCls}`}
      >
        <span className={`w-1.5 h-1.5 rounded-full ${meta.dotCls}`} />
        {meta.label}
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            onClick={(e) => e.stopPropagation()}
            style={{ top: pos.top, left: pos.left }}
            className="fixed z-[125] w-32 rounded-2xl border border-border bg-card shadow-2xl p-1.5 space-y-0.5"
          >
            {(['completed', 'active', 'not_started'] as const).map((key) => {
              const m = STATUS_META[key];
              const active = key === safeStatus;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    onChange(key);
                    setOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-2 py-1.5 rounded-xl text-xs transition ${
                    active
                      ? 'bg-primary-soft text-primary font-semibold'
                      : 'text-txt-secondary hover:bg-hover hover:text-txt'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <span className={`w-2 h-2 rounded-full ${m.dotCls}`} />
                    {m.label}
                  </span>
                  {active && <Check className="w-3.5 h-3.5 text-primary" />}
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </>
  );
};

export const LongTermGoalsSection: React.FC<LongTermGoalsSectionProps> = ({
  goals,
  categories,
  selectedPlanId,
  onSelectPlan,
  onChanged,
}) => {
  const pushToast = useAppStore((s) => s.pushToast);
  const bumpTodos = useDataStore((s) => s.bumpTodos);

  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'not_started' | 'completed'>(
    'all'
  );
  const [categoryFilter, setCategoryFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState('default');

  const [inlineDraft, setInlineDraft] = useState('');
  const [inlineAdding, setInlineAdding] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState('学习');
  const [newMode, setNewMode] = useState<'percent' | 'count'>('percent');
  const [newTarget, setNewTarget] = useState(100);
  const [newUnit, setNewUnit] = useState('题');
  const [newStep, setNewStep] = useState(1);
  const [newDuration, setNewDuration] = useState('');
  const [newDeadline, setNewDeadline] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [newAutoDaily, setNewAutoDaily] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<TodoGoal | null>(null);

  const visibleGoals = useMemo(
    () => goals.filter((g) => g.status !== 'archived'),
    [goals]
  );

  const categoryFilterOptions = useMemo<WbSelectOption[]>(
    () => [
      { value: '', label: '全部类别' },
      ...categories.map((c) => ({ value: c, label: c })),
    ],
    [categories]
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = visibleGoals.filter((g) => {
      if (statusFilter !== 'all' && g.status !== statusFilter) return false;
      if (categoryFilter && g.category !== categoryFilter) return false;
      if (q) {
        const hay = `${g.title} ${g.category} ${g.notes} ${g.duration_text}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (sortBy === 'progress_desc') {
      return [...list].sort((a, b) => b.progress - a.progress || b.id - a.id);
    }
    if (sortBy === 'progress_asc') {
      return [...list].sort((a, b) => a.progress - b.progress || b.id - a.id);
    }
    if (sortBy === 'updated_desc') {
      return [...list].sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    }
    return list;
  }, [visibleGoals, statusFilter, categoryFilter, searchQuery, sortBy]);

  const counts = useMemo(() => {
    let completed = 0;
    let active = 0;
    let notStarted = 0;
    let totalProgress = 0;
    for (const g of visibleGoals) {
      totalProgress += g.progress;
      if (g.status === 'completed') completed++;
      else if (g.status === 'active') active++;
      else notStarted++;
    }
    const avgProgress =
      visibleGoals.length > 0 ? Math.round(totalProgress / visibleGoals.length) : 0;
    const anyAutoDaily = visibleGoals.some(
      (g) => (g.status === 'active' || g.status === 'not_started') && g.auto_daily === 1
    );
    return { completed, active, notStarted, avgProgress, anyAutoDaily };
  }, [visibleGoals]);

  const handleInlineCreate = async () => {
    const clean = inlineDraft.trim();
    if (!clean) {
      setInlineAdding(false);
      return;
    }
    const created = await window.workbenchAPI.todo.createGoal({
      title: clean,
      category: categoryFilter || '学习',
      progress_mode: 'percent',
      target_value: 100,
      status: 'not_started',
    });
    setInlineDraft('');
    setInlineAdding(false);
    onChanged();
    bumpTodos();
    onSelectPlan(created.id);
    pushToast(`已添加计划「${created.title}」`, 'success');
  };

  const handleModalCreate = async () => {
    const clean = newTitle.trim();
    if (!clean) return;
    const created = await window.workbenchAPI.todo.createGoal({
      title: clean,
      category: newCategory || '学习',
      progress_mode: newMode,
      target_value: newMode === 'percent' ? 100 : Math.max(1, Math.round(newTarget || 100)),
      unit: newMode === 'percent' ? '%' : newUnit.trim() || '题',
      step: newMode === 'percent' ? 5 : Math.max(1, Math.round(newStep || 1)),
      duration_text: newDuration.trim(),
      deadline: newDeadline || null,
      notes: newNotes,
      auto_daily: newAutoDaily ? 1 : 0,
      status: 'not_started',
    });
    setCreateOpen(false);
    setNewTitle('');
    setNewDuration('');
    setNewDeadline('');
    setNewNotes('');
    setNewAutoDaily(false);
    onChanged();
    bumpTodos();
    onSelectPlan(created.id);
    pushToast(`已创建计划「${created.title}」`, 'success');
  };

  const handleProgressBarClick = async (
    e: React.MouseEvent<HTMLDivElement>,
    goal: TodoGoal
  ) => {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const nextValue = Math.round(ratio * goal.target_value);
    await window.workbenchAPI.todo.updateGoal(goal.id, { current_value: nextValue });
    onChanged();
    bumpTodos();
  };

  const handleStep = async (e: React.MouseEvent, goal: TodoGoal, delta: number) => {
    e.stopPropagation();
    await window.workbenchAPI.todo.advanceGoal(goal.id, delta, '表格快捷调整');
    onChanged();
    bumpTodos();
  };

  const handleSpawnAll = async () => {
    const res = await window.workbenchAPI.todo.spawnAllDailyTodos();
    onChanged();
    bumpTodos();
    if (res.createdCount > 0) {
      pushToast(`已将 ${res.createdCount} 项计划加入今日待办`, 'success');
    } else {
      pushToast('今日计划待办已全部存在', 'info');
    }
  };

  const handleToggleAllAuto = async () => {
    const next = !counts.anyAutoDaily;
    await window.workbenchAPI.todo.setAllAutoDaily(next);
    onChanged();
    bumpTodos();
    pushToast(next ? '已开启全部未完成计划的每日自动加入' : '已关闭每日自动加入', 'info');
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    await window.workbenchAPI.todo.removeGoal(target.id);
    setDeleteTarget(null);
    if (selectedPlanId === target.id) {
      onSelectPlan(null);
    }
    onChanged();
    bumpTodos();
    pushToast(`已删除计划「${target.title}」`, 'info');
  };

  return (
    <div className="max-w-6xl mx-auto space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="wb-segment">
            {[
              { id: 'all', label: `全部 ${visibleGoals.length}` },
              { id: 'active', label: `进行中 ${counts.active}` },
              { id: 'not_started', label: `未开始 ${counts.notStarted}` },
              { id: 'completed', label: `已完成 ${counts.completed}` },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setStatusFilter(item.id as typeof statusFilter)}
                className={`wb-segment-item py-1 px-2.5 ${
                  statusFilter === item.id ? 'wb-segment-item-active' : ''
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <WbSelect
            value={categoryFilter}
            onChange={setCategoryFilter}
            options={categoryFilterOptions}
            className="w-[120px]"
          />

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-txt-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜索计划或备注…"
              className="w-36 focus:w-48 transition-all h-8 rounded-xl border border-border bg-elevated pl-7 pr-2.5 text-xs text-txt placeholder:text-txt-muted focus:outline-none focus:border-primary focus:bg-card"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <WbSelect
            value={sortBy}
            onChange={setSortBy}
            options={SORT_OPTIONS}
            className="w-[124px]"
          />
          {counts.active + counts.notStarted > 0 && (
            <>
              <button
                type="button"
                onClick={handleSpawnAll}
                className="wb-btn-outline h-8 px-3 text-xs whitespace-nowrap shrink-0"
              >
                <ListPlus className="w-3.5 h-3.5 text-primary shrink-0" /> 一键加入今日
              </button>
              <button
                type="button"
                onClick={handleToggleAllAuto}
                className={`h-8 px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition ${
                  counts.anyAutoDaily
                    ? 'border-primary/40 bg-primary-soft text-primary'
                    : 'border-border bg-card text-txt-secondary hover:border-border-strong hover:text-txt'
                }`}
              >
                <Repeat className="w-3.5 h-3.5" /> 每日自动
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="wb-btn-primary h-8 px-3.5 text-xs"
          >
            <Plus className="w-3.5 h-3.5" /> 新建计划
          </button>
        </div>
      </div>

      {/* Feishu-style multi-dimensional table */}
      <div className="wb-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-border bg-elevated/70 text-[11px] font-semibold text-txt-muted whitespace-nowrap">
                <th className="py-2.5 pl-4 pr-2 w-12 text-center">#</th>
                <th className="py-2.5 px-3 min-w-[200px]">计划名称</th>
                <th className="py-2.5 px-3 w-[108px]">状态</th>
                <th className="py-2.5 px-3 w-[112px]">任务类别</th>
                <th className="py-2.5 px-3 min-w-[180px]">计划详情</th>
                <th className="py-2.5 px-3 w-[210px]">进度</th>
                <th className="py-2.5 px-3 w-[116px]">耗时 / 周期</th>
                <th className="py-2.5 pl-2 pr-4 w-[108px] text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70 text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-txt-muted">
                    暂无符合条件的长期计划
                  </td>
                </tr>
              ) : (
                filtered.map((g, idx) => {
                  const isSelected = g.id === selectedPlanId;
                  const timeCell = g.duration_text || (g.deadline ? g.deadline : '—');
                  return (
                    <tr
                      key={g.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectPlan(g.id);
                      }}
                      className={`group cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-primary-soft/50'
                          : 'hover:bg-hover/60'
                      }`}
                    >
                      <td className="py-2.5 pl-4 pr-2 text-center tabular-nums text-txt-muted">
                        <span className="inline-flex items-center justify-center gap-1">
                          {g.pinned === 1 && (
                            <Pin className="w-3 h-3 text-primary shrink-0" />
                          )}
                          <span>{idx + 1}</span>
                        </span>
                      </td>

                      <td className="py-2.5 px-3">
                        <span className="font-medium text-txt truncate block max-w-[260px]">
                          {g.title}
                        </span>
                      </td>

                      <td className="py-2.5 px-3">
                        <StatusPillMenu
                          status={g.status}
                          onChange={async (nextStatus) => {
                            await window.workbenchAPI.todo.updateGoal(g.id, { status: nextStatus });
                            onChanged();
                            bumpTodos();
                          }}
                        />
                      </td>

                      <td className="py-2.5 px-3">
                        <WbCategorySelect
                          value={g.category}
                          categories={categories}
                          variant="pill"
                          onChange={async (cat) => {
                            await window.workbenchAPI.todo.updateGoal(g.id, { category: cat });
                            onChanged();
                            bumpTodos();
                          }}
                        />
                      </td>

                      <td className="py-2.5 px-3 max-w-[240px]">
                        <span
                          className={`block truncate ${
                            g.notes ? 'text-txt-secondary' : 'text-txt-muted'
                          }`}
                        >
                          {g.notes ? g.notes.replace(/\s+/g, ' ').trim() : '添加备注…'}
                        </span>
                      </td>

                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-2">
                          <div
                            title="点击进度条快速设置进度"
                            onClick={(e) => handleProgressBarClick(e, g)}
                            className="flex-1 h-2 rounded-full bg-elevated overflow-hidden cursor-pointer relative group/bar"
                          >
                            <div
                              className={`h-full rounded-full transition-all duration-200 ${
                                g.status === 'completed' ? 'bg-emerald-500' : 'bg-primary'
                              }`}
                              style={{ width: `${g.progress}%` }}
                            />
                          </div>
                          <span className="w-9 text-right font-semibold tabular-nums text-txt-secondary shrink-0">
                            {g.progress}%
                          </span>
                          {g.progress_mode === 'count' && (
                            <div className="hidden group-hover:inline-flex items-center gap-0.5 shrink-0">
                              <button
                                type="button"
                                title={`-${g.step} ${g.unit}`}
                                onClick={(e) => handleStep(e, g, -g.step)}
                                className="w-5 h-5 rounded-md border border-border bg-card flex items-center justify-center text-txt-muted hover:text-txt"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                title={`+${g.step} ${g.unit}`}
                                onClick={(e) => handleStep(e, g, g.step)}
                                className="w-5 h-5 rounded-md border border-border bg-card flex items-center justify-center text-txt-muted hover:text-primary"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                        </div>
                        {g.progress_mode === 'count' && (
                          <div className="text-[10px] text-txt-muted tabular-nums mt-0.5">
                            {g.current_value}/{g.target_value} {g.unit}
                          </div>
                        )}
                      </td>

                      <td className="py-2.5 px-3 text-txt-secondary whitespace-nowrap truncate max-w-[120px]">
                        {timeCell}
                      </td>

                      <td className="py-2.5 pl-2 pr-4">
                        <div className="flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button
                            type="button"
                            title="加入今日待办"
                            onClick={async (e) => {
                              e.stopPropagation();
                              await window.workbenchAPI.todo.spawnDailyTodo(g.id);
                              onChanged();
                              bumpTodos();
                              pushToast(`已将「${g.title}」加入今日待办`, 'success');
                            }}
                            className="wb-icon-btn h-7 w-7 hover:text-primary"
                          >
                            <ListPlus className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            title={g.pinned === 1 ? '取消置顶' : '置顶'}
                            onClick={async (e) => {
                              e.stopPropagation();
                              await window.workbenchAPI.todo.updateGoal(g.id, {
                                pinned: g.pinned === 1 ? 0 : 1,
                              });
                              onChanged();
                            }}
                            className={`wb-icon-btn h-7 w-7 ${
                              g.pinned === 1 ? 'text-primary bg-primary-soft' : 'hover:text-primary'
                            }`}
                          >
                            <Pin className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            title="删除计划"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDeleteTarget(g);
                            }}
                            className="wb-icon-btn h-7 w-7 hover:text-danger hover:bg-danger/10"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}

              {/* Bottom inline quick-add row */}
              <tr className="bg-elevated/35 hover:bg-elevated/60 transition-colors">
                <td className="py-2 pl-4 pr-2 text-center text-txt-muted">
                  <Plus className="w-3.5 h-3.5 inline-block" />
                </td>
                <td colSpan={7} className="py-2 px-3">
                  {inlineAdding ? (
                    <div className="flex items-center gap-2">
                      <input
                        autoFocus
                        value={inlineDraft}
                        onChange={(e) => setInlineDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleInlineCreate();
                          if (e.key === 'Escape') {
                            setInlineDraft('');
                            setInlineAdding(false);
                          }
                        }}
                        onBlur={() => {
                          if (!inlineDraft.trim()) setInlineAdding(false);
                        }}
                        placeholder="输入计划名称，按 Enter 立即创建…"
                        className="flex-1 max-w-md bg-transparent text-xs text-txt placeholder:text-txt-muted focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleInlineCreate}
                        className="wb-btn-primary h-7 px-3 text-[11px]"
                      >
                        创建
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setInlineAdding(true)}
                      className="text-xs text-txt-muted hover:text-primary transition"
                    >
                      + 添加计划
                    </button>
                  )}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Summary footer */}
        <div className="px-4 py-2.5 border-t border-border bg-elevated/50 flex flex-wrap items-center justify-between gap-2 text-[11px] text-txt-muted tabular-nums">
          <span>
            共 {visibleGoals.length} 项计划 · 已完成 {counts.completed} · 进行中 {counts.active} ·
            未开始 {counts.notStarted}
          </span>
          <span>平均进度 {counts.avgProgress}%</span>
        </div>
      </div>

      {/* Create Plan Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="新建长期计划"
      >
        <div className="space-y-4 text-xs">
          <div>
            <label className="text-txt-secondary font-medium block mb-1.5">计划名称</label>
            <input
              autoFocus
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && newTitle.trim()) handleModalCreate();
              }}
              placeholder="例如：八股-MySQL 复习、刷完 Hot100"
              className="wb-input w-full h-9 text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-txt-secondary font-medium block mb-1.5">任务类别</label>
              <WbCategorySelect
                value={newCategory}
                onChange={setNewCategory}
                categories={categories}
                className="w-full"
              />
            </div>
            <div>
              <label className="text-txt-secondary font-medium block mb-1.5">进度模式</label>
              <div className="wb-segment w-full h-8 p-0.5 rounded-xl">
                <button
                  type="button"
                  onClick={() => setNewMode('percent')}
                  className={`wb-segment-item flex-1 h-full rounded-lg ${
                    newMode === 'percent' ? 'wb-segment-item-active' : ''
                  }`}
                >
                  百分比
                </button>
                <button
                  type="button"
                  onClick={() => setNewMode('count')}
                  className={`wb-segment-item flex-1 h-full rounded-lg ${
                    newMode === 'count' ? 'wb-segment-item-active' : ''
                  }`}
                >
                  量化计数
                </button>
              </div>
            </div>
          </div>

          {newMode === 'count' && (
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="text-txt-secondary font-medium block mb-1.5">目标总量</label>
                <input
                  type="number"
                  min={1}
                  max={1_000_000}
                  value={newTarget}
                  onChange={(e) => setNewTarget(Math.max(1, Number(e.target.value) || 1))}
                  className="wb-input h-8 tabular-nums"
                />
              </div>
              <div>
                <label className="text-txt-secondary font-medium block mb-1.5">单位</label>
                <input
                  value={newUnit}
                  onChange={(e) => setNewUnit(e.target.value)}
                  placeholder="题 / 集 / 章"
                  className="wb-input h-8"
                />
              </div>
              <div>
                <label className="text-txt-secondary font-medium block mb-1.5">单次步长</label>
                <input
                  type="number"
                  min={1}
                  max={newTarget}
                  value={newStep}
                  onChange={(e) => setNewStep(Math.max(1, Number(e.target.value) || 1))}
                  className="wb-input h-8 tabular-nums"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-txt-secondary font-medium block mb-1.5">耗时 / 周期</label>
              <input
                value={newDuration}
                onChange={(e) => setNewDuration(e.target.value)}
                placeholder="如：四个月、持续"
                className="wb-input h-8"
              />
            </div>
            <div>
              <label className="text-txt-secondary font-medium block mb-1.5">截止日期</label>
              <WbDatePicker
                value={newDeadline}
                onChange={setNewDeadline}
                placeholder="可选"
              />
            </div>
          </div>

          <div>
            <label className="text-txt-secondary font-medium block mb-1.5">计划详情 / 备注</label>
            <textarea
              value={newNotes}
              onChange={(e) => setNewNotes(e.target.value)}
              rows={3}
              placeholder="补充计划目标、拆解思路或注意事项…"
              className="wb-input w-full py-2 resize-none"
            />
          </div>

          <div className="flex items-center justify-between pt-1">
            <div className="inline-flex items-center gap-2 select-none">
              <WbSwitch
                size="sm"
                checked={newAutoDaily}
                ariaLabel="每天自动加入每日待办"
                onChange={setNewAutoDaily}
              />
              <span className="text-txt-secondary">每天自动加入每日待办</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="wb-btn-outline h-9 px-4"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleModalCreate}
                disabled={!newTitle.trim()}
                className="wb-btn-primary h-9 px-4 disabled:opacity-40"
              >
                创建计划
              </button>
            </div>
          </div>
        </div>
      </Modal>

      {/* Delete confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="删除长期计划"
        maxWidthClass="max-w-sm"
      >
        <div className="space-y-4">
          <p className="text-sm text-txt-secondary">
            确定删除「{deleteTarget?.title}」吗？已关联的每日待办会保留并解除关联。
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              className="wb-btn-outline h-9 px-4 text-xs"
            >
              取消
            </button>
            <button
              type="button"
              onClick={handleConfirmDelete}
              className="h-9 px-4 rounded-xl bg-danger text-white text-xs font-medium hover:brightness-105 transition"
            >
              确认删除
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
