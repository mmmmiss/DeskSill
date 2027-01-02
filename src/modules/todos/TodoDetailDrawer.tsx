import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Circle,
  FileText,
  Play,
  Plus,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import { WbCategorySelect } from '../../components/common/WbCategorySelect';
import { WbDatePicker } from '../../components/common/WbDatePicker';
import { WbSelect, type WbSelectOption } from '../../components/common/WbSelect';
import { useAppStore } from '../../store/useAppStore';
import { useDataStore } from '../../store/useDataStore';
import { usePomodoroStore } from '../../store/usePomodoroStore';
import type { NoteMeta, Priority, TodoGoal, TodoItem } from '../../types/workbench';

interface TodoDetailDrawerProps {
  todo: TodoItem | null;
  notes: NoteMeta[];
  goals: TodoGoal[];
  categories: string[];
  onClose: () => void;
  onChanged: (updated: TodoItem) => void;
  onDeleted: () => void;
}

const PRIORITY_OPTIONS: WbSelectOption[] = [
  { value: 'high', label: '高优先级', dotClass: 'bg-red-500' },
  { value: 'medium', label: '中优先级', dotClass: 'bg-amber-500' },
  { value: 'low', label: '低优先级', dotClass: 'bg-slate-400' },
];

export const TodoDetailDrawer: React.FC<TodoDetailDrawerProps> = ({
  todo,
  notes,
  goals,
  categories,
  onClose,
  onChanged,
  onDeleted,
}) => {
  const pushToast = useAppStore((s) => s.pushToast);
  const navigateTo = useAppStore((s) => s.navigateTo);
  const startForTodo = usePomodoroStore((s) => s.startForTodo);
  const bumpTodos = useDataStore((s) => s.bumpTodos);
  const bumpCheckin = useDataStore((s) => s.bumpCheckin);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('学习');
  const [priority, setPriority] = useState<Priority>('medium');
  const [dueDate, setDueDate] = useState('');
  const [estPomoDraft, setEstPomoDraft] = useState('1');
  const [linkedNote, setLinkedNote] = useState('');
  const [linkedGoalId, setLinkedGoalId] = useState('');
  const [goalIncrementDraft, setGoalIncrementDraft] = useState('1');
  const [newSubtask, setNewSubtask] = useState('');
  const titleInputRef = useRef<HTMLInputElement>(null);
  const descInputRef = useRef<HTMLTextAreaElement>(null);
  const prevTodoIdRef = useRef<number | null>(null);

  const todoId = todo?.id ?? null;

  useEffect(() => {
    if (!todo) {
      prevTodoIdRef.current = null;
      return;
    }
    const idChanged = prevTodoIdRef.current !== todo.id;
    prevTodoIdRef.current = todo.id;
    if (idChanged || document.activeElement !== titleInputRef.current) {
      setTitle(todo.title);
    }
    if (idChanged || document.activeElement !== descInputRef.current) {
      setDescription(todo.description);
    }
    setCategory(todo.category);
    setPriority(todo.priority);
    setDueDate(todo.due_date || '');
    setEstPomoDraft(String(todo.estimated_pomodoros || 1));
    setLinkedNote(todo.linked_note_path || '');
    setLinkedGoalId(todo.goal_id ? String(todo.goal_id) : '');
    setGoalIncrementDraft(String(todo.goal_increment || 1));
    if (idChanged) setNewSubtask('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    todoId,
    todo?.updated_at,
    todo?.title,
    todo?.description,
    todo?.category,
    todo?.priority,
    todo?.due_date,
    todo?.estimated_pomodoros,
    todo?.linked_note_path,
    todo?.goal_id,
    todo?.goal_increment,
  ]);

  const selectableGoals = useMemo(
    () => goals.filter((g) => g.status !== 'archived'),
    [goals]
  );

  const goalOptions = useMemo<WbSelectOption[]>(
    () => [
      { value: '', label: '不关联' },
      ...selectableGoals.map((g) => ({
        value: String(g.id),
        label: g.title,
        hint: `${g.current_value}/${g.target_value}${g.unit}`,
      })),
    ],
    [selectableGoals]
  );

  const noteOptions = useMemo<WbSelectOption[]>(
    () => [
      { value: '', label: '不关联笔记' },
      ...notes.map((n) => ({
        value: n.path,
        label: n.title,
      })),
    ],
    [notes]
  );

  if (!todo) return null;

  const saveField = async (patch: Record<string, unknown>) => {
    const updated = await window.workbenchAPI.todo.update(todo.id, patch);
    onChanged(updated);
    bumpTodos();
  };

  const handleAddSubtask = async () => {
    if (!newSubtask.trim()) return;
    const updated = await window.workbenchAPI.todo.addSubtask(todo.id, newSubtask.trim());
    setNewSubtask('');
    onChanged(updated);
    bumpTodos();
  };

  const handleDelete = async () => {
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
    bumpTodos();
    bumpCheckin();
    onDeleted();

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

  return (
    <aside
      onClick={(e) => e.stopPropagation()}
      className="w-[360px] max-w-[90vw] shrink-0 border-l border-border bg-card flex flex-col absolute inset-y-0 right-0 z-30 shadow-2xl overflow-hidden wb-drawer-enter"
    >
      <div className="px-4 py-3 border-b border-border flex items-center justify-between">
        <span className="text-xs font-semibold text-txt-muted uppercase tracking-wider">任务详情</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            title="用番茄钟专注此任务"
            onClick={() => startForTodo(todo.id, todo.title)}
            className="wb-btn-primary h-7 py-0 px-2.5 text-xs"
          >
            <Play className="w-3 h-3" /> 专注
          </button>
          <button
            type="button"
            title="删除任务"
            onClick={handleDelete}
            className="wb-icon-btn hover:text-danger hover:bg-danger/10"
          >
            <Trash2 className="w-4 h-4" />
          </button>
          <button type="button" onClick={onClose} className="wb-icon-btn">
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* Title */}
        <div>
          <input
            ref={titleInputRef}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => {
              const trimmed = title.trim();
              if (!trimmed) {
                setTitle(todo.title);
                return;
              }
              if (trimmed !== todo.title) saveField({ title: trimmed });
            }}
            className="w-full bg-transparent text-base font-semibold text-txt focus:outline-none border-b border-transparent focus:border-primary pb-1"
          />
        </div>

        {/* Completion bar */}
        <div className="p-3 rounded-xl bg-elevated border border-border">
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="text-txt-secondary font-medium">任务完成度</span>
            <span className="font-bold text-primary tabular-nums">{todo.progress}%</span>
          </div>
          <div className="h-2 rounded-full bg-card overflow-hidden">
            <div
              className="h-full rounded-full bg-primary transition-all duration-300"
              style={{ width: `${todo.progress}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] text-txt-muted mt-1.5">
            <span>
              子任务 {todo.subtasks.filter((s) => s.done === 1).length}/{todo.subtasks.length}
            </span>
            <span>
              已专注 {todo.actual_pomodoros}/{todo.estimated_pomodoros} 番茄 · {todo.actual_minutes} 分钟
            </span>
          </div>
        </div>

        {/* Metadata */}
        <div className="grid grid-cols-2 gap-3 text-xs">
          <div>
            <label className="text-txt-muted block mb-1">分类</label>
            <WbCategorySelect
              value={category}
              onChange={(cat) => {
                setCategory(cat);
                saveField({ category: cat });
              }}
              categories={categories}
              className="w-full"
            />
          </div>
          <div>
            <label className="text-txt-muted block mb-1">优先级</label>
            <WbSelect
              value={priority}
              onChange={(val) => {
                const p = val as Priority;
                setPriority(p);
                saveField({ priority: p });
              }}
              options={PRIORITY_OPTIONS}
              className="w-full"
            />
          </div>
          <div>
            <label className="text-txt-muted block mb-1">截止日期</label>
            <WbDatePicker
              value={dueDate}
              onChange={(val) => {
                setDueDate(val);
                saveField({ due_date: val || null });
              }}
              placeholder="无截止日期"
            />
          </div>
          <div>
            <label className="text-txt-muted block mb-1">预估番茄数</label>
            <input
              type="text"
              inputMode="numeric"
              value={estPomoDraft}
              onChange={(e) => {
                const digits = e.target.value.replace(/[^\d]/g, '').replace(/^0+(?=\d)/, '');
                setEstPomoDraft(digits);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  (e.currentTarget as HTMLInputElement).blur();
                }
              }}
              onBlur={() => {
                const parsed = parseInt(estPomoDraft, 10);
                const clamped = Number.isFinite(parsed)
                  ? Math.max(1, Math.min(99, parsed))
                  : 1;
                setEstPomoDraft(String(clamped));
                if (clamped !== todo.estimated_pomodoros) {
                  saveField({ estimated_pomodoros: clamped });
                }
              }}
              className="wb-input text-xs h-8 py-1 tabular-nums"
            />
          </div>
        </div>

        {/* Linked long-term goal */}
        {selectableGoals.length > 0 && (
          <div className="p-3 rounded-xl bg-elevated/60 border border-border space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-medium text-txt-secondary">
              <Target className="w-3.5 h-3.5 text-primary" /> 关联长期进度目标
            </div>
            <div className="flex gap-2">
              <WbSelect
                value={linkedGoalId}
                onChange={(val) => {
                  setLinkedGoalId(val);
                  saveField({ goal_id: val ? Number(val) : null });
                }}
                options={goalOptions}
                minPanelWidth={220}
                className="flex-1 min-w-0"
              />
              {linkedGoalId && (
                <div className="flex items-center gap-1 shrink-0">
                  <span className="text-[11px] text-txt-muted">+</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={goalIncrementDraft}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/[^\d]/g, '').replace(/^0+(?=\d)/, '');
                      setGoalIncrementDraft(digits);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        (e.currentTarget as HTMLInputElement).blur();
                      }
                    }}
                    onBlur={() => {
                      const parsed = parseInt(goalIncrementDraft, 10);
                      const clamped = Number.isFinite(parsed)
                        ? Math.max(1, Math.min(9999, parsed))
                        : 1;
                      setGoalIncrementDraft(String(clamped));
                      if (clamped !== todo.goal_increment) {
                        saveField({ goal_increment: clamped });
                      }
                    }}
                    title="勾选完成此待办时，长期目标增加的数量"
                    className="wb-input w-16 text-xs h-8 py-1 tabular-nums"
                  />
                </div>
              )}
            </div>
          </div>
        )}

        {/* Linked note */}
        <div>
          <label className="text-xs text-txt-muted block mb-1">关联知识笔记</label>
          <div className="flex gap-1.5">
            <WbSelect
              value={linkedNote}
              onChange={(val) => {
                setLinkedNote(val);
                saveField({ linked_note_path: val || null });
              }}
              options={noteOptions}
              minPanelWidth={240}
              className="flex-1 min-w-0"
            />
            {linkedNote && (
              <button
                type="button"
                title="打开关联笔记"
                onClick={() => navigateTo({ module: 'notes', notePath: linkedNote })}
                className="wb-btn-outline h-8 px-2.5 py-0"
              >
                <FileText className="w-3.5 h-3.5 text-primary" />
              </button>
            )}
          </div>
        </div>

        {/* Description */}
        <div>
          <label className="text-xs text-txt-muted block mb-1">备注说明</label>
          <textarea
            ref={descInputRef}
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            onBlur={() => saveField({ description })}
            placeholder="补充任务背景、验收标准或参考资料…"
            className="wb-input text-xs resize-none"
          />
        </div>

        {/* Subtasks */}
        <div>
          <div className="text-xs font-semibold text-txt-secondary mb-2">子任务拆分</div>
          <div className="space-y-1.5 mb-2.5">
            {todo.subtasks.map((sub) => (
              <div
                key={sub.id}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-elevated/60 group"
              >
                <button
                  type="button"
                  onClick={async () => {
                    const updated = await window.workbenchAPI.todo.toggleSubtask(sub.id, sub.done !== 1);
                    onChanged(updated);
                    bumpTodos();
                  }}
                  className="text-txt-muted hover:text-primary shrink-0"
                >
                  {sub.done === 1 ? (
                    <CheckCircle2 className="w-4 h-4 text-success" />
                  ) : (
                    <Circle className="w-4 h-4" />
                  )}
                </button>
                <span
                  className={`flex-1 text-xs ${
                    sub.done === 1 ? 'line-through text-txt-muted' : 'text-txt'
                  }`}
                >
                  {sub.title}
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    const updated = await window.workbenchAPI.todo.deleteSubtask(sub.id);
                    onChanged(updated);
                    bumpTodos();
                  }}
                  className="opacity-0 group-hover:opacity-100 p-0.5 text-txt-muted hover:text-danger transition"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex gap-1.5">
            <input
              value={newSubtask}
              onChange={(e) => setNewSubtask(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleAddSubtask();
              }}
              placeholder="输入子任务，回车添加…"
              className="wb-input text-xs h-8 py-1 flex-1"
            />
            <button type="button" onClick={handleAddSubtask} className="wb-btn-outline h-8 px-2.5 py-0">
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
};
