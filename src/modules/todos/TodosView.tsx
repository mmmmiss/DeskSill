import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BarChart3,
  Check,
  CheckCircle2,
  Circle,
  ListTodo,
  Play,
  Plus,
  Search,
  Target,
  Timer,
  Trash2,
} from 'lucide-react';
import { EmptyState } from '../../components/common/EmptyState';
import { Modal } from '../../components/common/Modal';
import {
  mergeCategories,
  WbCategorySelect,
} from '../../components/common/WbCategorySelect';
import { WbDatePicker } from '../../components/common/WbDatePicker';
import { WbSelect, type WbSelectOption } from '../../components/common/WbSelect';
import { useAppStore } from '../../store/useAppStore';
import { useDataStore } from '../../store/useDataStore';
import { usePomodoroStore } from '../../store/usePomodoroStore';
import type { NoteMeta, Priority, TodoGoal, TodoItem } from '../../types/workbench';
import { CompletionStatsPanel } from './CompletionStatsPanel';
import { LongTermGoalsSection } from './LongTermGoalsSection';
import { PlanDetailDrawer } from './PlanDetailDrawer';
import { TodoDetailDrawer } from './TodoDetailDrawer';

function formatLocalDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function todayStr(): string {
  return formatLocalDate(new Date());
}

function tomorrowStr(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return formatLocalDate(d);
}

const PRIORITY_STYLE: Record<Priority, { label: string; fullLabel: string; dotCls: string; cls: string }> = {
  high: {
    label: '高',
    fullLabel: '高优先级',
    dotCls: 'bg-red-500',
    cls: 'bg-red-500/15 text-red-600 dark:text-red-400',
  },
  medium: {
    label: '中',
    fullLabel: '中优先级',
    dotCls: 'bg-amber-500',
    cls: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
  },
  low: {
    label: '低',
    fullLabel: '低优先级',
    dotCls: 'bg-slate-400',
    cls: 'bg-slate-500/15 text-slate-600 dark:text-slate-400',
  },
};

const PRIORITY_RANK: Record<Priority, number> = {
  high: 0,
  medium: 1,
  low: 2,
};

const PRIORITY_OPTIONS: WbSelectOption[] = [
  { value: 'high', label: '高优', dotClass: 'bg-red-500' },
  { value: 'medium', label: '中优', dotClass: 'bg-amber-500' },
  { value: 'low', label: '低优', dotClass: 'bg-slate-400' },
];

const SORT_OPTIONS: WbSelectOption[] = [
  { value: 'default', label: '默认排序' },
  { value: 'priority', label: '按优先级' },
  { value: 'due_date', label: '按最近截止' },
  { value: 'created', label: '按创建时间' },
];

interface PriorityPillMenuProps {
  priority: Priority;
  onChange: (next: Priority) => void;
}

const PriorityPillMenu: React.FC<PriorityPillMenuProps> = ({ priority, onChange }) => {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const meta = PRIORITY_STYLE[priority];

  const updatePos = useCallback(() => {
    const el = btnRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const estH = 116;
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
        title="点击切换优先级"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className={`text-[10px] px-1.5 py-0.5 rounded font-medium shrink-0 transition hover:brightness-95 dark:hover:brightness-110 select-none ${meta.cls}`}
      >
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
            {(['high', 'medium', 'low'] as const).map((key) => {
              const m = PRIORITY_STYLE[key];
              const active = key === priority;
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
                    {m.fullLabel}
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

export const TodosView: React.FC = () => {
  const pendingNavigation = useAppStore((s) => s.pendingNavigation);
  const consumePendingNavigation = useAppStore((s) => s.consumePendingNavigation);
  const pushToast = useAppStore((s) => s.pushToast);
  const todosVersion = useDataStore((s) => s.todosVersion);
  const bumpTodos = useDataStore((s) => s.bumpTodos);
  const bumpCheckin = useDataStore((s) => s.bumpCheckin);
  const startForTodo = usePomodoroStore((s) => s.startForTodo);

  const [tab, setTab] = useState<'daily' | 'plans' | 'stats'>('daily');
  const [filter, setFilter] = useState<'all' | 'today' | 'overdue' | 'todo' | 'done'>('todo');
  const [sortBy, setSortBy] = useState<'default' | 'priority' | 'due_date' | 'created'>('default');
  const [searchQuery, setSearchQuery] = useState('');
  const [todos, setTodos] = useState<TodoItem[]>([]);
  const [goals, setGoals] = useState<TodoGoal[]>([]);
  const [notes, setNotes] = useState<NoteMeta[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [selectedPlanId, setSelectedPlanId] = useState<number | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  const [newTitle, setNewTitle] = useState('');
  const [newPriority, setNewPriority] = useState<Priority>('medium');
  const [newCategory, setNewCategory] = useState('学习');
  const [newDueMode, setNewDueMode] = useState<'today' | 'tomorrow' | 'none'>('today');
  const [newGoalId, setNewGoalId] = useState<string>('');
  const inputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const [list, goalList, noteList] = await Promise.all([
      window.workbenchAPI.todo.list(),
      window.workbenchAPI.todo.listGoals(),
      window.workbenchAPI.notes.list(),
    ]);
    setTodos(list);
    setGoals(goalList);
    setNotes(noteList);
  }, []);

  useEffect(() => {
    let cancelled = false;
    window.workbenchAPI.todo
      .syncAutoDailyTodos()
      .then((res) => {
        if (cancelled) return;
        if (res.createdCount > 0) {
          pushToast(`已自动生成 ${res.createdCount} 条今日计划待办`, 'info');
          bumpTodos();
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [bumpTodos, pushToast]);

  useEffect(() => {
    load();
  }, [load, todosVersion]);

  useEffect(() => {
    if (pendingNavigation?.module !== 'todos') return;
    const nav = consumePendingNavigation();
    if (nav?.module === 'todos') {
      if (nav.todoId) {
        setTab('daily');
        setFilter('all');
        setSelectedId(nav.todoId);
      } else if (nav.action === 'new-todo') {
        setTab('daily');
        setTimeout(() => inputRef.current?.focus(), 60);
      }
    }
  }, [pendingNavigation, consumePendingNavigation]);

  const today = todayStr();

  const allCategories = useMemo(
    () =>
      mergeCategories(
        todos.map((t) => t.category),
        goals.map((g) => g.category)
      ),
    [todos, goals]
  );

  const activeGoals = useMemo(
    () => goals.filter((g) => g.status === 'active' || g.status === 'not_started'),
    [goals]
  );

  const goalOptions = useMemo<WbSelectOption[]>(
    () => [
      { value: '', label: '不关联计划' },
      ...activeGoals.map((g) => ({
        value: String(g.id),
        label: g.title,
        hint:
          g.progress_mode === 'percent'
            ? `${g.progress}%`
            : `${g.current_value}/${g.target_value}${g.unit}`,
      })),
    ],
    [activeGoals]
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = todos.filter((t) => {
      if (filter === 'today' && t.due_date !== today) return false;
      if (filter === 'overdue' && !(t.status === 'todo' && t.due_date && t.due_date < today)) {
        return false;
      }
      if (filter === 'todo' && t.status !== 'todo') return false;
      if (filter === 'done' && t.status !== 'done') return false;
      if (q) {
        const hay = `${t.title} ${t.category} ${t.goal_title || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (sortBy === 'default') return list;

    return [...list].sort((a, b) => {
      // Keep active todos above completed todos in mixed views
      if (a.status !== b.status) {
        return a.status === 'todo' ? -1 : 1;
      }
      if (sortBy === 'priority') {
        const pDiff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
        if (pDiff !== 0) return pDiff;
        const aDue = a.due_date || '9999-12-31';
        const bDue = b.due_date || '9999-12-31';
        if (aDue !== bDue) return aDue.localeCompare(bDue);
        return b.id - a.id;
      }
      if (sortBy === 'due_date') {
        const aDue = a.due_date || '9999-12-31';
        const bDue = b.due_date || '9999-12-31';
        if (aDue !== bDue) return aDue.localeCompare(bDue);
        const pDiff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
        if (pDiff !== 0) return pDiff;
        return b.id - a.id;
      }
      // created
      return b.created_at.localeCompare(a.created_at) || b.id - a.id;
    });
  }, [todos, filter, today, searchQuery, sortBy]);

  const selectedTodo = useMemo(
    () => todos.find((t) => t.id === selectedId) || null,
    [todos, selectedId]
  );

  const selectedPlan = useMemo(
    () => goals.find((g) => g.id === selectedPlanId) || null,
    [goals, selectedPlanId]
  );

  const handleQuickAdd = async () => {
    if (!newTitle.trim()) return;
    const parsedGoalId = newGoalId ? Number(newGoalId) : null;
    const linkedGoal = parsedGoalId ? activeGoals.find((g) => g.id === parsedGoalId) : null;

    const dueDate =
      newDueMode === 'today' ? today : newDueMode === 'tomorrow' ? tomorrowStr() : null;

    await window.workbenchAPI.todo.create({
      title: newTitle.trim(),
      priority: newPriority,
      category: newCategory.trim() || '学习',
      due_date: dueDate,
      goal_id: parsedGoalId,
      goal_increment: linkedGoal ? Math.max(1, linkedGoal.daily_target || linkedGoal.step) : 1,
    });
    setNewTitle('');
    setNewGoalId('');
    bumpTodos();
    pushToast(
      newDueMode === 'tomorrow'
        ? '已添加明日待办'
        : newDueMode === 'none'
          ? '已添加待办'
          : '已添加今日待办',
      'success'
    );
  };

  const toggleStatus = async (todo: TodoItem) => {
    const next = todo.status === 'done' ? 'todo' : 'done';
    await window.workbenchAPI.todo.update(todo.id, { status: next });
    bumpTodos();
    bumpCheckin();
    if (todo.goal_id && todo.goal_title) {
      const inc = todo.goal_increment || 1;
      const unit = todo.goal_unit || '';
      if (next === 'done') {
        pushToast(`已完成，并同步推进「${todo.goal_title}」+${inc} ${unit}`.trim(), 'success');
      } else {
        pushToast(`已撤回完成，「${todo.goal_title}」回退 -${inc} ${unit}`.trim(), 'info');
      }
    }
  };

  const handleInlinePatch = async (todoId: number, patch: Record<string, unknown>) => {
    await window.workbenchAPI.todo.update(todoId, patch);
    bumpTodos();
  };

  const handleDirectDelete = async (todo: TodoItem) => {
    const snapshot = {
      title: todo.title,
      description: todo.description,
      category: todo.category,
      tags: todo.tags,
      priority: todo.priority,
      due_date: todo.due_date,
      estimated_pomodoros: todo.estimated_pomodoros,
      linked_note_path: todo.linked_note_path,
      goal_id: todo.goal_id,
      goal_increment: todo.goal_increment,
      status: todo.status,
      completed_at: todo.completed_at,
      actual_pomodoros: todo.actual_pomodoros,
      actual_minutes: todo.actual_minutes,
      subtasks_with_state: todo.subtasks.map((s) => ({
        title: s.title,
        done: Boolean(s.done),
      })),
      skipGoalSync: true,
    };

    await window.workbenchAPI.todo.remove(todo.id);
    const pomo = usePomodoroStore.getState();
    if (pomo.boundTodoId === todo.id) {
      pomo.bindTodo(null, '');
    }
    if (selectedId === todo.id) {
      setSelectedId(null);
    }
    bumpTodos();
    bumpCheckin();

    pushToast(`已删除「${todo.title}」`, 'info', {
      action: {
        label: '撤销',
        onClick: async () => {
          await window.workbenchAPI.todo.create(snapshot);
          bumpTodos();
          bumpCheckin();
        },
      },
    });
  };

  const handleClearCompleted = async () => {
    const res = await window.workbenchAPI.todo.clearCompleted();
    setConfirmClearOpen(false);
    if (selectedTodo?.status === 'done') {
      setSelectedId(null);
    }
    bumpTodos();
    bumpCheckin();
    if (res.deletedCount > 0) {
      pushToast(`已清理 ${res.deletedCount} 条已完成待办`, 'info');
    }
  };

  const todayCount = todos.filter((t) => t.due_date === today).length;
  const overdueCount = todos.filter(
    (t) => t.status === 'todo' && t.due_date && t.due_date < today
  ).length;
  const todoCount = todos.filter((t) => t.status === 'todo').length;
  const doneCount = todos.filter((t) => t.status === 'done').length;

  return (
    <div className="h-full flex overflow-hidden relative">
      <div
        onClick={() => {
          if (selectedId !== null) setSelectedId(null);
          if (selectedPlanId !== null) setSelectedPlanId(null);
        }}
        className="flex-1 min-w-0 flex flex-col overflow-hidden"
      >
        {/* Top sub-header */}
        <div className="px-6 py-3.5 border-b border-border bg-card flex flex-wrap items-center justify-between gap-3">
          <div className="wb-segment shrink-0">
            <button
              type="button"
              onClick={() => setTab('daily')}
              className={`wb-segment-item py-1.5 px-3 ${
                tab === 'daily' ? 'wb-segment-item-active' : ''
              }`}
            >
              <ListTodo className="w-3.5 h-3.5" /> 每日待办
            </button>
            <button
              type="button"
              onClick={() => setTab('plans')}
              className={`wb-segment-item py-1.5 px-3 ${
                tab === 'plans' ? 'wb-segment-item-active' : ''
              }`}
            >
              <Target className="w-3.5 h-3.5" /> 长期计划
            </button>
            <button
              type="button"
              onClick={() => setTab('stats')}
              className={`wb-segment-item py-1.5 px-3 ${
                tab === 'stats' ? 'wb-segment-item-active' : ''
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" /> 完成度统计
            </button>
          </div>

          {tab === 'daily' && (
            <div className="flex flex-wrap items-center gap-2">
              {doneCount > 0 && (filter === 'done' || filter === 'all') && (
                <button
                  type="button"
                  onClick={() => setConfirmClearOpen(true)}
                  className="wb-btn-outline h-8 px-2.5 text-xs whitespace-nowrap shrink-0 text-txt-secondary hover:text-danger"
                >
                  <Trash2 className="w-3.5 h-3.5 shrink-0" />
                  <span>清理已完成</span>
                </button>
              )}
              <div className="relative shrink-0">
                <Search className="w-3.5 h-3.5 text-txt-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="搜索待办…"
                  className="w-36 focus:w-44 transition-all h-8 rounded-xl border border-border bg-elevated pl-7 pr-2.5 text-xs text-txt placeholder:text-txt-muted focus:outline-none focus:border-primary focus:bg-card"
                />
              </div>
              <WbSelect
                value={sortBy}
                onChange={(v) => setSortBy(v as typeof sortBy)}
                options={SORT_OPTIONS}
                minPanelWidth={128}
                className="w-[108px] shrink-0"
                title="排序方式"
              />
              <div className="wb-segment shrink-0">
                {[
                  { id: 'todo', label: `待完成 ${todoCount}` },
                  { id: 'today', label: `今日 ${todayCount}` },
                  ...(overdueCount > 0 || filter === 'overdue'
                    ? [{ id: 'overdue', label: `逾期 ${overdueCount}`, danger: overdueCount > 0 }]
                    : []),
                  { id: 'done', label: `已完成 ${doneCount}` },
                  { id: 'all', label: `全部 ${todos.length}` },
                ].map((f) => {
                  const active = filter === f.id;
                  const isDanger = 'danger' in f && f.danger;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setFilter(f.id as typeof filter)}
                      className={`wb-segment-item py-1 px-2.5 whitespace-nowrap ${
                        active
                          ? isDanger
                            ? 'bg-danger/15 text-danger shadow-sm'
                            : 'wb-segment-item-active'
                          : isDanger
                            ? 'text-danger hover:text-danger'
                            : ''
                      }`}
                    >
                      {f.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6">
          {tab === 'stats' ? (
            <div className="max-w-5xl mx-auto">
              <CompletionStatsPanel />
            </div>
          ) : tab === 'plans' ? (
            <LongTermGoalsSection
              goals={goals}
              categories={allCategories}
              selectedPlanId={selectedPlanId}
              onSelectPlan={setSelectedPlanId}
              onChanged={load}
            />
          ) : (
            <div className="max-w-4xl mx-auto space-y-4">
              {/* Clean two-row quick add */}
              <div className="wb-card p-3 space-y-2.5">
                <div className="flex items-center gap-2.5">
                  <Plus className="w-4 h-4 text-primary shrink-0" />
                  <input
                    ref={inputRef}
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleQuickAdd();
                    }}
                    placeholder="添加待办，按 Enter 快速创建…"
                    className="flex-1 min-w-0 bg-transparent text-sm text-txt placeholder:text-txt-muted focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleQuickAdd}
                    className="wb-btn-primary h-8 text-xs px-4 shrink-0"
                  >
                    添加
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border/60">
                  <div className="wb-segment h-8 p-0.5 rounded-xl shrink-0">
                    {[
                      { id: 'today', label: '今天' },
                      { id: 'tomorrow', label: '明天' },
                      { id: 'none', label: '不指定' },
                    ].map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => setNewDueMode(d.id as typeof newDueMode)}
                        className={`wb-segment-item h-full px-2.5 rounded-lg text-[11px] ${
                          newDueMode === d.id ? 'wb-segment-item-active' : ''
                        }`}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                  {activeGoals.length > 0 && (
                    <WbSelect
                      value={newGoalId}
                      onChange={setNewGoalId}
                      options={goalOptions}
                      minPanelWidth={220}
                      className="w-[152px]"
                      title="关联长期计划"
                    />
                  )}
                  <WbCategorySelect
                    value={newCategory}
                    onChange={setNewCategory}
                    categories={allCategories}
                    className="w-[108px]"
                    title="选择分类"
                  />
                  <WbSelect
                    value={newPriority}
                    onChange={(val) => setNewPriority(val as Priority)}
                    options={PRIORITY_OPTIONS}
                    minPanelWidth={112}
                    className="w-[88px]"
                  />
                </div>
              </div>

              {/* List */}
              {filtered.length === 0 ? (
                <EmptyState
                  icon={<ListTodo className="w-6 h-6" />}
                  title="当前筛选下没有任务"
                />
              ) : (
                <div className="space-y-2">
                  {filtered.map((t) => {
                    const selected = t.id === selectedId;
                    const isOverdue = t.status === 'todo' && t.due_date && t.due_date < today;
                    return (
                      <div
                        key={t.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedId(t.id);
                        }}
                        className={`wb-card p-3.5 cursor-pointer transition-all duration-150 group ${
                          selected
                            ? 'border-primary ring-1 ring-primary/25'
                            : 'hover:border-border-strong'
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleStatus(t);
                            }}
                            className="mt-0.5 text-txt-muted hover:text-primary shrink-0 transition"
                          >
                            {t.status === 'done' ? (
                              <CheckCircle2 className="w-5 h-5 text-success" />
                            ) : (
                              <Circle className="w-5 h-5" />
                            )}
                          </button>

                          <div className="flex-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`text-sm font-medium truncate ${
                                  t.status === 'done' ? 'line-through text-txt-muted' : 'text-txt'
                                }`}
                              >
                                {t.title}
                              </span>
                              <PriorityPillMenu
                                priority={t.priority}
                                onChange={(next) => handleInlinePatch(t.id, { priority: next })}
                              />
                              <WbCategorySelect
                                value={t.category}
                                categories={allCategories}
                                variant="pill"
                                onChange={(cat) => handleInlinePatch(t.id, { category: cat })}
                              />
                              {t.goal_id && t.goal_title && (
                                <button
                                  type="button"
                                  title="查看关联长期计划"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setTab('plans');
                                    setSelectedPlanId(t.goal_id);
                                  }}
                                  className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-primary-soft text-primary font-medium shrink-0 tabular-nums hover:brightness-95 transition"
                                >
                                  <Target className="w-2.5 h-2.5" />
                                  {t.goal_title} +{t.goal_increment}
                                  {t.goal_unit ? ` ${t.goal_unit}` : ''}
                                </button>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-2.5 mt-1.5 text-[11px] text-txt-muted">
                              <WbDatePicker
                                variant="inline"
                                value={t.due_date || ''}
                                placeholder="设置日期"
                                danger={Boolean(isOverdue)}
                                displaySuffix={isOverdue ? ' · 逾期' : ''}
                                onChange={(val) =>
                                  handleInlinePatch(t.id, { due_date: val || null })
                                }
                              />
                              <span className="inline-flex items-center gap-1 tabular-nums">
                                <Timer className="w-3 h-3" />
                                {t.actual_pomodoros}/{t.estimated_pomodoros} 番茄
                              </span>
                              {t.subtasks.length > 0 && (
                                <span className="tabular-nums">
                                  子任务 {t.subtasks.filter((s) => s.done === 1).length}/
                                  {t.subtasks.length}
                                </span>
                              )}
                            </div>

                            {/* Subtask progress bar */}
                            {t.subtasks.length > 0 && (
                              <div className="flex items-center gap-2 mt-2">
                                <div className="flex-1 h-1.5 rounded-full bg-elevated overflow-hidden">
                                  <div
                                    className="h-full rounded-full bg-primary transition-all duration-300"
                                    style={{ width: `${t.progress}%` }}
                                  />
                                </div>
                                <span className="text-[10px] font-semibold text-primary tabular-nums w-8 text-right">
                                  {t.progress}%
                                </span>
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                            <button
                              type="button"
                              title="立即开始番茄钟专注此任务"
                              onClick={(e) => {
                                e.stopPropagation();
                                startForTodo(t.id, t.title);
                              }}
                              className="wb-icon-btn border border-border bg-card hover:border-primary/40 hover:text-primary"
                            >
                              <Play className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              title="删除待办"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDirectDelete(t);
                              }}
                              className="wb-icon-btn border border-border bg-card hover:border-danger/40 hover:text-danger hover:bg-danger/10"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {((tab === 'daily' && selectedTodo) || (tab === 'plans' && selectedPlan)) && (
        <div
          aria-hidden="true"
          onClick={() => {
            setSelectedId(null);
            setSelectedPlanId(null);
          }}
          className="absolute inset-0 z-20 bg-black/[0.04] dark:bg-black/25 transition-opacity"
        />
      )}

      {tab === 'daily' && selectedTodo && (
        <TodoDetailDrawer
          todo={selectedTodo}
          notes={notes}
          goals={goals}
          categories={allCategories}
          onClose={() => setSelectedId(null)}
          onChanged={() => load()}
          onDeleted={() => setSelectedId(null)}
        />
      )}

      {tab === 'plans' && selectedPlan && (
        <PlanDetailDrawer
          plan={selectedPlan}
          categories={allCategories}
          onClose={() => setSelectedPlanId(null)}
          onChanged={() => load()}
          onDeleted={() => setSelectedPlanId(null)}
        />
      )}

      <Modal
        open={confirmClearOpen}
        onClose={() => setConfirmClearOpen(false)}
        title="清理已完成待办"
        maxWidthClass="max-w-sm"
      >
        <div className="space-y-4">
          <p className="text-sm text-txt-secondary">
            确定删除全部 {doneCount} 条已完成待办吗？该操作不可撤销，已同步的长期计划进度会保留。
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmClearOpen(false)}
              className="wb-btn-outline h-9 px-4 text-xs"
            >
              取消
            </button>
            <button
              type="button"
              onClick={handleClearCompleted}
              className="h-9 px-4 rounded-xl bg-danger text-white text-xs font-medium hover:brightness-105 transition"
            >
              确认清理
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
