import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Calendar,
  CheckCircle2,
  Circle,
  ListTodo,
  Play,
  Plus,
  Timer,
} from 'lucide-react';
import { EmptyState } from '../../components/common/EmptyState';
import { useAppStore } from '../../store/useAppStore';
import { useDataStore } from '../../store/useDataStore';
import { usePomodoroStore } from '../../store/usePomodoroStore';
import type { NoteMeta, Priority, TodoItem } from '../../types/workbench';
import { CompletionStatsPanel } from './CompletionStatsPanel';
import { TodoDetailDrawer } from './TodoDetailDrawer';

function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const PRIORITY_STYLE: Record<Priority, { label: string; cls: string }> = {
  high: { label: '高', cls: 'bg-red-500/15 text-red-600 dark:text-red-400' },
  medium: { label: '中', cls: 'bg-amber-500/15 text-amber-600 dark:text-amber-400' },
  low: { label: '低', cls: 'bg-slate-500/15 text-slate-600 dark:text-slate-400' },
};

export const TodosView: React.FC = () => {
  const consumePendingNavigation = useAppStore((s) => s.consumePendingNavigation);
  const pushToast = useAppStore((s) => s.pushToast);
  const todosVersion = useDataStore((s) => s.todosVersion);
  const bumpTodos = useDataStore((s) => s.bumpTodos);
  const bumpCheckin = useDataStore((s) => s.bumpCheckin);
  const startForTodo = usePomodoroStore((s) => s.startForTodo);

  const [tab, setTab] = useState<'list' | 'stats'>('list');
  const [filter, setFilter] = useState<'all' | 'today' | 'todo' | 'done'>('todo');
  const [todos, setTodos] = useState<TodoItem[]>([]);
  const [notes, setNotes] = useState<NoteMeta[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const [newTitle, setNewTitle] = useState('');
  const [newPriority, setNewPriority] = useState<Priority>('medium');
  const [newCategory, setNewCategory] = useState('学习');
  const inputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const [list, noteList] = await Promise.all([
      window.workbenchAPI.todo.list(),
      window.workbenchAPI.notes.list(),
    ]);
    setTodos(list);
    setNotes(noteList);
  }, []);

  useEffect(() => {
    load();
  }, [load, todosVersion]);

  useEffect(() => {
    const nav = consumePendingNavigation();
    if (nav?.module === 'todos') {
      if (nav.todoId) {
        setTab('list');
        setFilter('all');
        setSelectedId(nav.todoId);
      } else if (nav.action === 'new-todo') {
        setTab('list');
        setTimeout(() => inputRef.current?.focus(), 60);
      }
    }
  }, [consumePendingNavigation]);

  const today = todayStr();
  const filtered = useMemo(() => {
    return todos.filter((t) => {
      if (filter === 'today') return t.due_date === today;
      if (filter === 'todo') return t.status === 'todo';
      if (filter === 'done') return t.status === 'done';
      return true;
    });
  }, [todos, filter, today]);

  const selectedTodo = useMemo(
    () => todos.find((t) => t.id === selectedId) || null,
    [todos, selectedId]
  );

  const handleQuickAdd = async () => {
    if (!newTitle.trim()) return;
    const created = await window.workbenchAPI.todo.create({
      title: newTitle.trim(),
      priority: newPriority,
      category: newCategory.trim() || '学习',
      due_date: today,
    });
    setNewTitle('');
    setSelectedId(created.id);
    bumpTodos();
    pushToast('已添加待办任务', 'success');
  };

  const toggleStatus = async (todo: TodoItem) => {
    const next = todo.status === 'done' ? 'todo' : 'done';
    await window.workbenchAPI.todo.update(todo.id, { status: next });
    bumpTodos();
    bumpCheckin();
  };

  const todayCount = todos.filter((t) => t.due_date === today).length;
  const todoCount = todos.filter((t) => t.status === 'todo').length;
  const doneCount = todos.filter((t) => t.status === 'done').length;

  return (
    <div className="h-full flex overflow-hidden">
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        {/* Top sub-header */}
        <div className="px-6 py-3.5 border-b border-border bg-card flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-elevated border border-border">
            <button
              type="button"
              onClick={() => setTab('list')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                tab === 'list' ? 'bg-card text-txt shadow-sm' : 'text-txt-muted hover:text-txt'
              }`}
            >
              <ListTodo className="w-3.5 h-3.5" /> 待办清单
            </button>
            <button
              type="button"
              onClick={() => setTab('stats')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                tab === 'stats' ? 'bg-card text-txt shadow-sm' : 'text-txt-muted hover:text-txt'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" /> 完成度统计
            </button>
          </div>

          {tab === 'list' && (
            <div className="flex items-center gap-1.5 text-xs">
              {[
                { id: 'todo', label: `待完成 (${todoCount})` },
                { id: 'today', label: `今日 (${todayCount})` },
                { id: 'done', label: `已完成 (${doneCount})` },
                { id: 'all', label: `全部 (${todos.length})` },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id as typeof filter)}
                  className={`px-2.5 py-1 rounded-lg transition ${
                    filter === f.id
                      ? 'bg-primary-soft text-primary font-medium'
                      : 'text-txt-muted hover:bg-hover hover:text-txt'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6">
          {tab === 'stats' ? (
            <div className="max-w-5xl mx-auto">
              <CompletionStatsPanel />
            </div>
          ) : (
            <div className="max-w-3xl mx-auto space-y-4">
              {/* Quick add */}
              <div className="wb-card p-3 flex flex-wrap items-center gap-2">
                <Plus className="w-4 h-4 text-primary ml-1 shrink-0" />
                <input
                  ref={inputRef}
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleQuickAdd();
                  }}
                  placeholder="添加新待办，按 Enter 快速创建…"
                  className="flex-1 min-w-[180px] bg-transparent text-sm text-txt placeholder:text-txt-muted focus:outline-none"
                />
                <input
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  className="w-20 rounded-lg border border-border bg-elevated px-2 py-1 text-xs text-txt focus:outline-none focus:border-primary"
                  placeholder="分类"
                />
                <select
                  value={newPriority}
                  onChange={(e) => setNewPriority(e.target.value as Priority)}
                  className="rounded-lg border border-border bg-elevated px-2 py-1 text-xs text-txt focus:outline-none focus:border-primary"
                >
                  <option value="high">高优</option>
                  <option value="medium">中优</option>
                  <option value="low">低优</option>
                </select>
                <button type="button" onClick={handleQuickAdd} className="wb-btn-primary text-xs py-1.5 px-3">
                  添加
                </button>
              </div>

              {/* List */}
              {filtered.length === 0 ? (
                <EmptyState
                  icon={<ListTodo className="w-6 h-6" />}
                  title="当前筛选下没有任务"
                  description="在上方输入任务标题并回车即可快速创建，点击任务可拆分长周期子任务。"
                />
              ) : (
                <div className="space-y-2">
                  {filtered.map((t) => {
                    const selected = t.id === selectedId;
                    const pStyle = PRIORITY_STYLE[t.priority];
                    const isOverdue = t.status === 'todo' && t.due_date && t.due_date < today;
                    return (
                      <div
                        key={t.id}
                        onClick={() => setSelectedId(t.id)}
                        className={`wb-card p-3.5 cursor-pointer transition group ${
                          selected ? 'border-primary ring-1 ring-primary/30' : 'hover:border-border-strong'
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleStatus(t);
                            }}
                            className="mt-0.5 text-txt-muted hover:text-primary shrink-0"
                          >
                            {t.status === 'done' ? (
                              <CheckCircle2 className="w-5 h-5 text-success" />
                            ) : (
                              <Circle className="w-5 h-5" />
                            )}
                          </button>

                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <span
                                className={`text-sm font-medium truncate ${
                                  t.status === 'done' ? 'line-through text-txt-muted' : 'text-txt'
                                }`}
                              >
                                {t.title}
                              </span>
                              <span className={`text-[10px] px-1.5 py-0.5 rounded font-medium shrink-0 ${pStyle.cls}`}>
                                {pStyle.label}
                              </span>
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-elevated text-txt-secondary shrink-0">
                                {t.category}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-3 mt-1.5 text-[11px] text-txt-muted">
                              {t.due_date && (
                                <span className={`inline-flex items-center gap-1 ${isOverdue ? 'text-danger font-medium' : ''}`}>
                                  <Calendar className="w-3 h-3" />
                                  {t.due_date}
                                  {isOverdue ? ' (逾期)' : ''}
                                </span>
                              )}
                              <span className="inline-flex items-center gap-1 tabular-nums">
                                <Timer className="w-3 h-3" />
                                {t.actual_pomodoros}/{t.estimated_pomodoros} 番茄
                              </span>
                              {t.subtasks.length > 0 && (
                                <span className="tabular-nums">
                                  子任务 {t.subtasks.filter((s) => s.done === 1).length}/{t.subtasks.length}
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

                          <button
                            type="button"
                            title="立即开始番茄钟专注此任务"
                            onClick={(e) => {
                              e.stopPropagation();
                              startForTodo(t.id, t.title);
                            }}
                            className="opacity-0 group-hover:opacity-100 wb-btn-outline py-1 px-2 text-xs shrink-0 transition"
                          >
                            <Play className="w-3 h-3 text-primary" />
                          </button>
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

      {tab === 'list' && selectedTodo && (
        <TodoDetailDrawer
          todo={selectedTodo}
          notes={notes}
          onClose={() => setSelectedId(null)}
          onChanged={() => load()}
          onDeleted={() => setSelectedId(null)}
        />
      )}
    </div>
  );
};
