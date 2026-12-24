import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Circle,
  FileText,
  Play,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useDataStore } from '../../store/useDataStore';
import { usePomodoroStore } from '../../store/usePomodoroStore';
import type { NoteMeta, Priority, TodoItem } from '../../types/workbench';

interface TodoDetailDrawerProps {
  todo: TodoItem | null;
  notes: NoteMeta[];
  onClose: () => void;
  onChanged: (updated: TodoItem) => void;
  onDeleted: () => void;
}

export const TodoDetailDrawer: React.FC<TodoDetailDrawerProps> = ({
  todo,
  notes,
  onClose,
  onChanged,
  onDeleted,
}) => {
  const pushToast = useAppStore((s) => s.pushToast);
  const navigateTo = useAppStore((s) => s.navigateTo);
  const startForTodo = usePomodoroStore((s) => s.startForTodo);
  const bumpTodos = useDataStore((s) => s.bumpTodos);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('学习');
  const [priority, setPriority] = useState<Priority>('medium');
  const [dueDate, setDueDate] = useState('');
  const [estPomo, setEstPomo] = useState(1);
  const [linkedNote, setLinkedNote] = useState('');
  const [newSubtask, setNewSubtask] = useState('');

  useEffect(() => {
    if (!todo) return;
    setTitle(todo.title);
    setDescription(todo.description);
    setCategory(todo.category);
    setPriority(todo.priority);
    setDueDate(todo.due_date || '');
    setEstPomo(todo.estimated_pomodoros);
    setLinkedNote(todo.linked_note_path || '');
    setNewSubtask('');
  }, [todo]);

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

  return (
    <aside className="w-[360px] shrink-0 border-l border-border bg-card flex flex-col h-full overflow-hidden">
      <div className="px-4 py-3 border-b border-border flex items-center justify-between">
        <span className="text-xs font-semibold text-txt-muted uppercase tracking-wider">任务详情</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            title="用番茄钟专注此任务"
            onClick={() => startForTodo(todo.id, todo.title)}
            className="wb-btn-primary py-1 px-2.5 text-xs"
          >
            <Play className="w-3 h-3" /> 专注
          </button>
          <button
            type="button"
            onClick={async () => {
              await window.workbenchAPI.todo.remove(todo.id);
              const pomo = usePomodoroStore.getState();
              if (pomo.boundTodoId === todo.id) {
                pomo.bindTodo(null, '');
              }
              pushToast('已删除任务', 'info');
              bumpTodos();
              onDeleted();
            }}
            className="p-1.5 rounded-lg text-txt-muted hover:text-danger hover:bg-hover transition"
          >
            <Trash2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-txt-muted hover:text-txt hover:bg-hover transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* Title */}
        <div>
          <input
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
              已专注 {todo.actual_pomodoros}/{todo.estimated_pomodoros} 番茄 ({todo.actual_minutes}m)
            </span>
          </div>
        </div>

        {/* Metadata */}
        <div className="grid grid-cols-2 gap-3 text-xs">
          <div>
            <label className="text-txt-muted block mb-1">分类</label>
            <input
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              onBlur={() => saveField({ category: category.trim() || '学习' })}
              className="wb-input text-xs py-1.5"
            />
          </div>
          <div>
            <label className="text-txt-muted block mb-1">优先级</label>
            <select
              value={priority}
              onChange={(e) => {
                const p = e.target.value as Priority;
                setPriority(p);
                saveField({ priority: p });
              }}
              className="wb-input text-xs py-1.5"
            >
              <option value="high">高优先级</option>
              <option value="medium">中优先级</option>
              <option value="low">低优先级</option>
            </select>
          </div>
          <div>
            <label className="text-txt-muted block mb-1">截止日期</label>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => {
                setDueDate(e.target.value);
                saveField({ due_date: e.target.value || null });
              }}
              className="wb-input text-xs py-1.5"
            />
          </div>
          <div>
            <label className="text-txt-muted block mb-1">预估番茄数</label>
            <input
              type="number"
              min={1}
              max={99}
              value={estPomo}
              onChange={(e) => setEstPomo(Number(e.target.value))}
              onBlur={() => {
                const clamped = Number.isFinite(estPomo) ? Math.max(1, Math.min(99, Math.round(estPomo))) : 1;
                setEstPomo(clamped);
                saveField({ estimated_pomodoros: clamped });
              }}
              className="wb-input text-xs py-1.5"
            />
          </div>
        </div>

        {/* Linked note */}
        <div>
          <label className="text-xs text-txt-muted block mb-1">关联知识笔记</label>
          <div className="flex gap-1.5">
            <select
              value={linkedNote}
              onChange={(e) => {
                setLinkedNote(e.target.value);
                saveField({ linked_note_path: e.target.value || null });
              }}
              className="wb-input text-xs py-1.5 flex-1"
            >
              <option value="">不关联笔记</option>
              {notes.map((n) => (
                <option key={n.path} value={n.path}>
                  {n.title}
                </option>
              ))}
            </select>
            {linkedNote && (
              <button
                type="button"
                title="打开关联笔记"
                onClick={() => navigateTo({ module: 'notes', notePath: linkedNote })}
                className="wb-btn-outline px-2 py-1.5"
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
              className="wb-input text-xs py-1.5 flex-1"
            />
            <button type="button" onClick={handleAddSubtask} className="wb-btn-outline px-2.5 py-1.5">
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
};
