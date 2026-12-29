import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  Flame,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { playChime } from '../../core/sound';
import { useAppStore } from '../../store/useAppStore';
import { useDataStore } from '../../store/useDataStore';
import type { CheckinRecord, CheckinSummary } from '../../types/workbench';
import { YearlyHeatmap } from './YearlyHeatmap';

const MOODS = [
  { id: 'great', emoji: '😄', label: '状态爆棚' },
  { id: 'good', emoji: '🙂', label: '稳步推进' },
  { id: 'neutral', emoji: '😐', label: '平静专注' },
  { id: 'tired', emoji: '😴', label: '有点疲惫' },
  { id: 'stressed', emoji: '😤', label: '顶住压力' },
];

function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const CheckinView: React.FC = () => {
  const pushToast = useAppStore((s) => s.pushToast);
  const checkinVersion = useDataStore((s) => s.checkinVersion);
  const bumpCheckin = useDataStore((s) => s.bumpCheckin);

  const [summary, setSummary] = useState<CheckinSummary | null>(null);
  const [records, setRecords] = useState<CheckinRecord[]>([]);
  const [selectedDate, setSelectedDate] = useState(todayStr());
  const [mood, setMood] = useState('good');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const dirtyRef = useRef(false);
  const prevDateRef = useRef(selectedDate);

  const now = new Date();
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth()); // 0..11

  const loadData = useCallback(async () => {
    const [sum, recs] = await Promise.all([
      window.workbenchAPI.checkin.getSummary(),
      window.workbenchAPI.checkin.getRecords(),
    ]);
    setSummary(sum);
    setRecords(recs);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData, checkinVersion]);

  useEffect(() => {
    const dateChanged = prevDateRef.current !== selectedDate;
    if (dateChanged) {
      prevDateRef.current = selectedDate;
      dirtyRef.current = false;
    }
    if (!dateChanged && dirtyRef.current) return;
    const existing = records.find((r) => r.date === selectedDate);
    if (existing) {
      setMood(existing.mood);
      setNote(existing.note);
    } else {
      setMood('good');
      setNote('');
    }
  }, [selectedDate, records]);

  const recordMap = useMemo(() => {
    const map = new Map<string, CheckinRecord>();
    for (const r of records) map.set(r.date, r);
    return map;
  }, [records]);

  const calendarDays = useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1);
    const offset = (first.getDay() + 6) % 7;
    const total = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{ date: string; day: number } | null> = [];
    for (let i = 0; i < offset; i++) cells.push(null);
    for (let d = 1; d <= total; d++) {
      cells.push({
        day: d,
        date: `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
      });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const today = todayStr();
  const isFutureSelected = selectedDate > today;

  const handleCheckIn = async () => {
    const currentToday = todayStr();
    if (selectedDate > currentToday) {
      pushToast('未来日期不可签到', 'info');
      return;
    }
    setSubmitting(true);
    try {
      await window.workbenchAPI.checkin.checkIn({
        date: selectedDate,
        mood,
        note: note.trim(),
      });
      dirtyRef.current = false;
      playChime('checkin');
      pushToast(selectedDate === currentToday ? '今日签到成功！继续保持节奏' : `已保存 ${selectedDate} 打卡记录`, 'success');
      bumpCheckin();
    } catch (err) {
      pushToast(`签到失败: ${String(err)}`, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const selectedExists = recordMap.has(selectedDate);
  const isToday = selectedDate === today;

  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="max-w-5xl mx-auto space-y-5">
        {/* Top stats */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="wb-card p-5 flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center">
              <Flame className="w-6 h-6" />
            </div>
            <div>
              <div className="text-xs text-txt-muted">当前连续签到</div>
              <div className="text-2xl font-bold text-txt tabular-nums">
                {summary?.currentStreak ?? 0} <span className="text-sm font-normal text-txt-muted">天</span>
              </div>
            </div>
          </div>

          <div className="wb-card p-5 flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-primary-soft text-primary flex items-center justify-center">
              <Trophy className="w-6 h-6" />
            </div>
            <div>
              <div className="text-xs text-txt-muted">历史最长连续</div>
              <div className="text-2xl font-bold text-txt tabular-nums">
                {summary?.longestStreak ?? 0} <span className="text-sm font-normal text-txt-muted">天</span>
              </div>
            </div>
          </div>

          <div className="wb-card p-5 flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center">
              <CalendarCheck className="w-6 h-6" />
            </div>
            <div>
              <div className="text-xs text-txt-muted">累计签到天数</div>
              <div className="text-2xl font-bold text-txt tabular-nums">
                {summary?.totalDays ?? 0} <span className="text-sm font-normal text-txt-muted">天</span>
              </div>
            </div>
          </div>
        </div>

        {/* Main checkin card + Monthly calendar */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 wb-card p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-txt flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-primary" />
                {isToday
                  ? '今日签到'
                  : isFutureSelected
                    ? `未来日期：${selectedDate}`
                    : `补记 / 编辑：${selectedDate}`}
              </h2>
              {!isToday && (
                <button
                  type="button"
                  onClick={() => {
                    const current = new Date();
                    setViewYear(current.getFullYear());
                    setViewMonth(current.getMonth());
                    setSelectedDate(todayStr());
                  }}
                  className="wb-btn-outline text-xs py-1.5"
                >
                  回到今天
                </button>
              )}
            </div>

            <div>
              <div className="text-xs font-medium text-txt-secondary mb-2">今天状态如何？</div>
              <div className="grid grid-cols-5 gap-2">
                {MOODS.map((m) => {
                  const active = mood === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      disabled={isFutureSelected}
                      onClick={() => {
                        dirtyRef.current = true;
                        setMood(m.id);
                      }}
                      className={`flex flex-col items-center gap-1 py-2.5 px-1 rounded-xl border text-xs transition ${
                        isFutureSelected
                          ? 'bg-elevated/40 border-transparent text-txt-muted/60 opacity-60 cursor-not-allowed'
                          : active
                            ? 'bg-primary-soft border-primary text-primary font-semibold'
                            : 'bg-elevated/60 border-transparent hover:border-border-strong text-txt-secondary'
                      }`}
                    >
                      <span className="text-xl">{m.emoji}</span>
                      <span>{m.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="text-xs font-medium text-txt-secondary mb-2">一句话学习心得 / 今日目标</div>
              <textarea
                rows={4}
                disabled={isFutureSelected}
                value={note}
                onChange={(e) => {
                  dirtyRef.current = true;
                  setNote(e.target.value);
                }}
                placeholder={
                  isFutureSelected
                    ? '未到该日期，暂不可填写签到心得…'
                    : '例如：今天搞懂了递归与动态规划的区别，并完成了 3 个番茄钟专注…'
                }
                className={`wb-input resize-none ${
                  isFutureSelected ? 'opacity-60 cursor-not-allowed bg-elevated/40' : ''
                }`}
              />
            </div>

            <button
              type="button"
              disabled={submitting || isFutureSelected}
              onClick={handleCheckIn}
              className={
                isFutureSelected
                  ? 'wb-btn w-full py-2.5 text-sm bg-elevated text-txt-muted border border-border cursor-not-allowed opacity-100'
                  : 'wb-btn-primary w-full py-2.5 text-sm disabled:opacity-50 disabled:cursor-not-allowed'
              }
            >
              <CalendarCheck className="w-4 h-4" />
              {isFutureSelected
                ? '未来日期不可签到'
                : selectedExists
                  ? '更新签到记录'
                  : isToday
                    ? '立即签到打卡'
                    : '补记该日签到'}
            </button>
          </div>

          {/* Monthly calendar */}
          <div className="lg:col-span-5 wb-card p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-txt">
                {viewYear} 年 {viewMonth + 1} 月
              </h3>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    if (viewMonth === 0) {
                      setViewYear((y) => y - 1);
                      setViewMonth(11);
                    } else setViewMonth((m) => m - 1);
                  }}
                  className="p-1.5 rounded-lg hover:bg-hover text-txt-secondary"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (viewMonth === 11) {
                      setViewYear((y) => y + 1);
                      setViewMonth(0);
                    } else setViewMonth((m) => m + 1);
                  }}
                  title="下个月"
                  className="p-1.5 rounded-lg hover:bg-hover text-txt-secondary transition"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-txt-muted mb-1.5">
              {['一', '二', '三', '四', '五', '六', '日'].map((w) => (
                <div key={w}>{w}</div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1.5">
              {calendarDays.map((cell, idx) => {
                if (!cell) return <div key={`e-${idx}`} />;
                const isFuture = cell.date > today;
                const rec = isFuture ? undefined : recordMap.get(cell.date);
                const selected = cell.date === selectedDate;
                const isTodayCell = cell.date === today;
                return (
                  <button
                    key={cell.date}
                    type="button"
                    onClick={() => setSelectedDate(cell.date)}
                    className={`relative h-9 rounded-xl text-xs font-medium flex flex-col items-center justify-center transition ${
                      selected
                        ? isFuture
                          ? 'bg-primary/75 text-white shadow-sm'
                          : 'bg-primary text-white shadow-sm'
                        : isFuture
                          ? 'text-txt-muted/65 hover:bg-hover'
                          : rec
                            ? 'bg-primary-soft text-primary'
                            : 'hover:bg-hover text-txt-secondary'
                    } ${isTodayCell && !selected ? 'ring-1 ring-primary' : ''}`}
                  >
                    <span>{cell.day}</span>
                    {rec && !selected && <span className="w-1 h-1 rounded-full bg-primary mt-0.5" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Yearly heatmap */}
        <div className="wb-card p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-txt">365 天学习活跃热力图</h3>
          </div>
          {summary && (
            <YearlyHeatmap
              heatmap={summary.heatmap}
              onSelectDate={(d) => {
                if (d <= today) setSelectedDate(d);
              }}
            />
          )}
        </div>

        {/* Recent logs */}
        <div className="wb-card p-5">
          <h3 className="text-sm font-semibold text-txt mb-3">近期打卡心得</h3>
          {records.length === 0 ? (
            <div className="text-sm text-txt-muted py-6 text-center">还没有打卡记录，点上方按钮开始第一天吧！</div>
          ) : (
            <div className="divide-y divide-border">
              {records.slice(0, 12).map((r) => {
                const m = MOODS.find((x) => x.id === r.mood);
                return (
                  <div
                    key={r.id}
                    onClick={() => setSelectedDate(r.date)}
                    className="py-3 flex items-start gap-3 cursor-pointer hover:bg-hover/50 px-2 rounded-lg transition"
                  >
                    <span className="text-xl leading-none mt-0.5">{m?.emoji || '🙂'}</span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 text-xs text-txt-muted">
                        <span className="font-semibold text-txt">{r.date}</span>
                        <span>{m?.label || '不错'}</span>
                        <span>· 专注 {r.focus_minutes} 分钟</span>
                        <span>· 完成 {r.completed_todos} 项</span>
                      </div>
                      <p className="text-sm text-txt-secondary mt-1 break-words">
                        {r.note || '未填写心得'}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
