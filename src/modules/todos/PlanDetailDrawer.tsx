import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  History,
  ListPlus,
  Pin,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { Modal } from '../../components/common/Modal';
import { WbCategorySelect } from '../../components/common/WbCategorySelect';
import { WbDatePicker } from '../../components/common/WbDatePicker';
import { WbSelect, type WbSelectOption } from '../../components/common/WbSelect';
import { useAppStore } from '../../store/useAppStore';
import { useDataStore } from '../../store/useDataStore';
import type { TodoGoal, TodoGoalLog, TodoGoalStatus } from '../../types/workbench';

interface PlanDetailDrawerProps {
  plan: TodoGoal | null;
  categories: string[];
  onClose: () => void;
  onChanged: () => void;
  onDeleted: () => void;
}

const STATUS_OPTIONS: WbSelectOption[] = [
  { value: 'not_started', label: '未开始', dotClass: 'bg-slate-400' },
  { value: 'active', label: '进行中', dotClass: 'bg-amber-500' },
  { value: 'completed', label: '已完成', dotClass: 'bg-emerald-500' },
];

export const PlanDetailDrawer: React.FC<PlanDetailDrawerProps> = ({
  plan,
  categories,
  onClose,
  onChanged,
  onDeleted,
}) => {
  const pushToast = useAppStore((s) => s.pushToast);
  const bumpTodos = useDataStore((s) => s.bumpTodos);

  const [title, setTitle] = useState('');
  const [status, setStatus] = useState<TodoGoalStatus>('not_started');
  const [category, setCategory] = useState('学习');
  const [progressMode, setProgressMode] = useState<'percent' | 'count'>('count');
  const [currentValue, setCurrentValue] = useState(0);
  const [targetValue, setTargetValue] = useState(100);
  const [unit, setUnit] = useState('题');
  const [step, setStep] = useState(1);
  const [dailyTarget, setDailyTarget] = useState(0);
  const [durationText, setDurationText] = useState('');
  const [deadline, setDeadline] = useState('');
  const [notes, setNotes] = useState('');
  const [autoDaily, setAutoDaily] = useState(false);
  const [logs, setLogs] = useState<TodoGoalLog[]>([]);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const planId = plan?.id ?? null;

  useEffect(() => {
    if (!plan) return;
    setTitle(plan.title);
    setStatus(plan.status);
    setCategory(plan.category);
    setProgressMode(plan.progress_mode);
    setCurrentValue(plan.current_value);
    setTargetValue(plan.target_value);
    setUnit(plan.unit);
    setStep(plan.step);
    setDailyTarget(plan.daily_target);
    setDurationText(plan.duration_text || '');
    setDeadline(plan.deadline || '');
    setNotes(plan.notes || '');
    setAutoDaily(plan.auto_daily === 1);
  }, [
    planId,
    plan?.title,
    plan?.status,
    plan?.category,
    plan?.progress_mode,
    plan?.current_value,
    plan?.target_value,
    plan?.unit,
    plan?.step,
    plan?.daily_target,
    plan?.duration_text,
    plan?.deadline,
    plan?.notes,
    plan?.auto_daily,
  ]);

  useEffect(() => {
    if (!planId) return;
    let cancelled = false;
    window.workbenchAPI.todo
      .listGoalLogs(planId)
      .then((list) => {
        if (!cancelled) setLogs(list);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [planId, plan?.updated_at]);

  if (!plan) return null;

  const savePatch = async (patch: Parameters<typeof window.workbenchAPI.todo.updateGoal>[1]) => {
    await window.workbenchAPI.todo.updateGoal(plan.id, patch);
    onChanged();
    bumpTodos();
  };

  const handleTogglePin = async () => {
    await savePatch({ pinned: plan.pinned ? 0 : 1 });
    pushToast(plan.pinned ? '已取消置顶' : '已置顶计划', 'info');
  };

  const handleAdvance = async (delta: number) => {
    await window.workbenchAPI.todo.advanceGoal(plan.id, delta, '计划详情推进');
    onChanged();
    bumpTodos();
  };

  const handleSpawnToday = async () => {
    await window.workbenchAPI.todo.spawnDailyTodo(plan.id);
    onChanged();
    bumpTodos();
    pushToast(`已将「${plan.title}」加入今日待办`, 'success');
  };

  const handleConfirmDelete = async () => {
    await window.workbenchAPI.todo.removeGoal(plan.id);
    setConfirmDeleteOpen(false);
    onChanged();
    bumpTodos();
    onDeleted();
    pushToast(`已删除计划「${plan.title}」`, 'info');
  };

  const pct =
    progressMode === 'percent'
      ? Math.max(0, Math.min(100, currentValue))
      : Math.min(100, Math.round((currentValue / Math.max(1, targetValue)) * 100));

  return (
    <>
      <aside
        onClick={(e) => e.stopPropagation()}
        className="w-[380px] max-w-[90vw] shrink-0 border-l border-border bg-card flex flex-col absolute inset-y-0 right-0 z-30 shadow-2xl overflow-hidden wb-drawer-enter"
      >
        <div className="px-4 py-3 border-b border-border flex items-center justify-between">
          <span className="text-xs font-semibold text-txt-muted uppercase tracking-wider">
            计划详情
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              title={plan.pinned ? '取消置顶' : '置顶'}
              onClick={handleTogglePin}
              className={`wb-icon-btn ${
                plan.pinned ? 'text-primary bg-primary-soft' : 'hover:text-primary'
              }`}
            >
              <Pin className="w-4 h-4" />
            </button>
            <button
              type="button"
              title="删除计划"
              onClick={() => setConfirmDeleteOpen(true)}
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
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={() => {
                const clean = title.trim();
                if (!clean) {
                  setTitle(plan.title);
                  return;
                }
                if (clean !== plan.title) savePatch({ title: clean });
              }}
              className="w-full bg-transparent text-base font-semibold text-txt focus:outline-none border-b border-transparent focus:border-primary pb-1"
            />
          </div>

          {/* Status & Category */}
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="text-txt-muted block mb-1">状态</label>
              <WbSelect
                value={status}
                onChange={(val) => {
                  const next = val as TodoGoalStatus;
                  setStatus(next);
                  savePatch({ status: next });
                }}
                options={STATUS_OPTIONS}
                className="w-full"
              />
            </div>
            <div>
              <label className="text-txt-muted block mb-1">任务类别</label>
              <WbCategorySelect
                value={category}
                onChange={(cat) => {
                  setCategory(cat);
                  savePatch({ category: cat });
                }}
                categories={categories}
                className="w-full"
              />
            </div>
          </div>

          {/* Progress card */}
          <div className="p-3.5 rounded-2xl bg-elevated border border-border space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-txt-secondary">进度模式</span>
              <div className="wb-segment p-0.5 h-7 rounded-xl">
                <button
                  type="button"
                  onClick={() => {
                    if (progressMode === 'percent') return;
                    setProgressMode('percent');
                    savePatch({ progress_mode: 'percent' });
                  }}
                  className={`wb-segment-item h-full px-2.5 text-[11px] rounded-lg ${
                    progressMode === 'percent' ? 'wb-segment-item-active' : ''
                  }`}
                >
                  百分比
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (progressMode === 'count') return;
                    setProgressMode('count');
                    savePatch({ progress_mode: 'count' });
                  }}
                  className={`wb-segment-item h-full px-2.5 text-[11px] rounded-lg ${
                    progressMode === 'count' ? 'wb-segment-item-active' : ''
                  }`}
                >
                  量化计数
                </button>
              </div>
            </div>

            {progressMode === 'percent' ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-txt-muted">当前进度</span>
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={currentValue}
                      onChange={(e) =>
                        setCurrentValue(
                          Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0)))
                        )
                      }
                      onBlur={() => savePatch({ current_value: currentValue, target_value: 100 })}
                      className="wb-input w-16 h-7 text-xs text-right tabular-nums px-2"
                    />
                    <span className="text-xs font-semibold text-primary">%</span>
                  </div>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={pct}
                  onChange={(e) => setCurrentValue(Number(e.target.value))}
                  onMouseUp={() => savePatch({ current_value: currentValue, target_value: 100 })}
                  onTouchEnd={() => savePatch({ current_value: currentValue, target_value: 100 })}
                  className="w-full accent-primary cursor-pointer"
                />
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-txt-muted tabular-nums">
                    已完成 {currentValue} / {targetValue} {unit}
                  </span>
                  <span className="font-bold text-primary tabular-nums">{pct}%</span>
                </div>
                <div className="h-2 rounded-full bg-card overflow-hidden">
                  <div
                    className="h-full rounded-full bg-primary transition-all duration-300"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <div className="grid grid-cols-4 gap-2 text-xs">
                  <div>
                    <label className="text-[11px] text-txt-muted block mb-1">当前</label>
                    <input
                      type="number"
                      min={0}
                      max={targetValue}
                      value={currentValue}
                      onChange={(e) => setCurrentValue(Math.max(0, Number(e.target.value) || 0))}
                      onBlur={() => savePatch({ current_value: currentValue })}
                      className="wb-input h-7 text-xs px-2 tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-txt-muted block mb-1">目标</label>
                    <input
                      type="number"
                      min={1}
                      max={1_000_000}
                      value={targetValue}
                      onChange={(e) => setTargetValue(Math.max(1, Number(e.target.value) || 1))}
                      onBlur={() => savePatch({ target_value: targetValue })}
                      className="wb-input h-7 text-xs px-2 tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-txt-muted block mb-1">单位</label>
                    <input
                      value={unit}
                      onChange={(e) => setUnit(e.target.value)}
                      onBlur={() => savePatch({ unit: unit.trim() || '题' })}
                      className="wb-input h-7 text-xs px-2"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-txt-muted block mb-1">步长</label>
                    <input
                      type="number"
                      min={1}
                      max={targetValue}
                      value={step}
                      onChange={(e) => setStep(Math.max(1, Number(e.target.value) || 1))}
                      onBlur={() => savePatch({ step })}
                      className="wb-input h-7 text-xs px-2 tabular-nums"
                    />
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => handleAdvance(-step)}
                    className="wb-btn-outline h-7 px-2.5 text-xs tabular-nums whitespace-nowrap"
                  >
                    -{step}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAdvance(step)}
                    className="wb-btn-primary h-7 px-3 text-xs tabular-nums whitespace-nowrap"
                  >
                    <Plus className="w-3 h-3" /> {step} {unit}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Duration & Deadline */}
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="text-txt-muted flex items-center gap-1 mb-1">
                <Clock className="w-3 h-3" /> 耗时 / 周期
              </label>
              <input
                value={durationText}
                onChange={(e) => setDurationText(e.target.value)}
                onBlur={() => savePatch({ duration_text: durationText })}
                placeholder="如：四个月、持续"
                className="wb-input text-xs h-8 py-1"
              />
            </div>
            <div>
              <label className="text-txt-muted block mb-1">截止日期</label>
              <WbDatePicker
                value={deadline}
                onChange={(val) => {
                  setDeadline(val);
                  savePatch({ deadline: val || null });
                }}
                placeholder="无截止日期"
              />
            </div>
          </div>

          {/* Daily todo integration */}
          <div className="p-3 rounded-2xl bg-elevated/70 border border-border space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-medium text-txt-secondary">每日待办联动</span>
              <button
                type="button"
                onClick={handleSpawnToday}
                className="wb-btn-outline h-7 px-2.5 text-[11px] whitespace-nowrap shrink-0"
              >
                <ListPlus className="w-3.5 h-3.5 text-primary shrink-0" /> 加入今日待办
              </button>
            </div>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="text-txt-muted">每日目标量</span>
                <input
                  type="number"
                  min={0}
                  max={targetValue}
                  value={dailyTarget}
                  onChange={(e) => setDailyTarget(Math.max(0, Number(e.target.value) || 0))}
                  onBlur={() => savePatch({ daily_target: dailyTarget })}
                  className="wb-input w-16 h-7 text-xs px-2 tabular-nums"
                />
                <span className="text-txt-muted">{progressMode === 'percent' ? '%' : unit}</span>
              </div>
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={autoDaily}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setAutoDaily(checked);
                    savePatch({ auto_daily: checked ? 1 : 0 });
                  }}
                  className="accent-primary rounded"
                />
                <span className="text-txt-secondary">每日自动加入</span>
              </label>
            </div>
          </div>

          {/* Notes */}
          <div>
            <label className="text-xs font-medium text-txt-secondary block mb-1.5">
              计划详情 / 备注
            </label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              onBlur={() => {
                if (notes !== (plan.notes || '')) {
                  savePatch({ notes });
                }
              }}
              rows={5}
              placeholder="记录执行策略、参考资料、复盘心得…"
              className="wb-input w-full text-xs py-2 resize-y min-h-[100px] leading-relaxed"
            />
          </div>

          {/* Recent logs */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-txt-secondary flex items-center gap-1.5">
                <History className="w-3.5 h-3.5 text-primary" /> 推进记录
              </span>
              {plan.completed_at && (
                <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="w-3 h-3" /> 已完成
                </span>
              )}
            </div>
            {logs.length === 0 ? (
              <div className="text-xs text-txt-muted py-2">暂无推进记录</div>
            ) : (
              <div className="space-y-1.5">
                {logs.map((log) => (
                  <div
                    key={log.id}
                    className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-elevated text-xs"
                  >
                    <div className="min-w-0 truncate">
                      <span className="text-txt-muted tabular-nums mr-2">{log.date}</span>
                      <span className="text-txt-secondary">{log.note || '进度更新'}</span>
                    </div>
                    <span
                      className={`font-semibold tabular-nums shrink-0 ml-2 ${
                        log.delta >= 0 ? 'text-primary' : 'text-danger'
                      }`}
                    >
                      {log.delta >= 0 ? `+${log.delta}` : log.delta}
                      {progressMode === 'percent' ? '%' : ` ${unit}`}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </aside>

      <Modal
        open={confirmDeleteOpen}
        onClose={() => setConfirmDeleteOpen(false)}
        title="删除长期计划"
        maxWidthClass="max-w-sm"
      >
        <div className="space-y-4">
          <p className="text-sm text-txt-secondary">
            确定删除「{plan.title}」吗？已关联的每日待办会保留并解除关联。
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(false)}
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
    </>
  );
};
