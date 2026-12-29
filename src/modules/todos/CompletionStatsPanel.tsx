import React, { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CheckCircle2, Flame, Target, Timer } from 'lucide-react';
import { ProgressRing } from '../../components/common/ProgressRing';
import { useDataStore } from '../../store/useDataStore';
import type { TodoStats } from '../../types/workbench';

const TOOLTIP_STYLE = {
  background: 'var(--bg-card)',
  border: '1px solid var(--border-subtle)',
  borderRadius: 12,
  fontSize: 12,
  color: 'var(--text-primary)',
  boxShadow: '0 10px 28px rgba(15, 23, 42, 0.12)',
};

export const CompletionStatsPanel: React.FC = () => {
  const todosVersion = useDataStore((s) => s.todosVersion);
  const pomoVersion = useDataStore((s) => s.pomodoroVersion);
  const [days, setDays] = useState(14);
  const [metric, setMetric] = useState<'tasks' | 'focus'>('tasks');
  const [stats, setStats] = useState<TodoStats | null>(null);

  useEffect(() => {
    let cancelled = false;
    window.workbenchAPI.todo
      .getStats(days)
      .then((data) => {
        if (!cancelled) setStats(data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [days, todosVersion, pomoVersion]);

  const sortedCategories = useMemo(() => {
    if (!stats) return [];
    return [...stats.byCategory].sort((a, b) => b.total - a.total || b.rate - a.rate);
  }, [stats]);

  const totalFocusInRange = useMemo(() => {
    if (!stats) return 0;
    return stats.dailyTrend.reduce((sum, d) => sum + d.focusMinutes, 0);
  }, [stats]);

  if (!stats) {
    return <div className="p-8 text-sm text-txt-muted text-center">正在加载统计数据…</div>;
  }

  const cards = [
    { label: '今日完成率', data: stats.today, color: 'var(--accent)' },
    { label: '本周完成率', data: stats.week, color: 'var(--success)' },
    { label: '本月完成率', data: stats.month, color: 'var(--warning)' },
    { label: '累计总完成率', data: stats.overall, color: '#8b5cf6' },
  ];

  return (
    <div className="space-y-5">
      {/* 4 ring cards */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        {cards.map((c) => (
          <div key={c.label} className="wb-card p-5 flex items-center gap-4">
            <ProgressRing progress={c.data.rate / 100} size={72} strokeWidth={7} color={c.color}>
              <span className="text-sm font-bold text-txt tabular-nums">{c.data.rate}%</span>
            </ProgressRing>
            <div className="min-w-0">
              <div className="text-xs text-txt-muted">{c.label}</div>
              <div className="text-xl font-bold text-txt tabular-nums mt-0.5 leading-tight">
                {c.data.done}{' '}
                <span className="text-xs font-normal text-txt-muted">/ {c.data.total}</span>
              </div>
              {c.label === '累计总完成率' && stats.overall.overdue > 0 && (
                <span className="inline-flex items-center mt-1 px-1.5 py-0.5 rounded-md text-[10px] font-medium bg-danger/10 text-danger tabular-nums">
                  已逾期 {stats.overall.overdue} 项
                </span>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Long-term goals summary */}
      {stats.goals && stats.goals.total > 0 && (
        <div className="wb-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="h-8 w-8 rounded-xl bg-primary-soft flex items-center justify-center shrink-0">
                <Target className="w-4 h-4 text-primary" />
              </div>
              <h3 className="text-sm font-semibold text-txt">长期目标达成总览</h3>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
              <span className="px-2.5 py-1 rounded-lg bg-elevated text-txt-secondary">
                进行中 <strong className="text-txt">{stats.goals.active}</strong>
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-success/10 text-success">
                已达成 <strong>{stats.goals.completed}</strong>
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-elevated text-txt-secondary">
                <Flame className="w-3.5 h-3.5 text-amber-500" />
                今日推进 <strong className="text-txt">{stats.goals.todayLogsCount}</strong> 次
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-primary-soft text-primary font-semibold">
                均达成 {stats.goals.avgProgress}%
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {stats.goals.items.map((g) => {
              const isDone = g.status === 'completed';
              const remaining = Math.max(0, g.target_value - g.current_value);
              return (
                <div
                  key={g.id}
                  className={`rounded-xl border p-3.5 transition ${
                    isDone
                      ? 'bg-success/5 border-success/25'
                      : 'bg-elevated/45 border-border hover:border-border-strong'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-xs font-semibold text-txt truncate">{g.title}</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-card border border-border text-txt-muted shrink-0">
                        {g.category}
                      </span>
                    </div>
                    <span
                      className={`text-xs font-semibold tabular-nums shrink-0 ${
                        isDone ? 'text-success' : 'text-primary'
                      }`}
                    >
                      {g.current_value}/{g.target_value} {g.unit} · {g.progress}%
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-card overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        isDone ? 'bg-success' : 'bg-primary'
                      }`}
                      style={{ width: `${g.progress}%` }}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mt-2 text-[11px] text-txt-muted tabular-nums">
                    <div className="flex items-center gap-1.5">
                      {g.today_delta > 0 && (
                        <span className="px-1.5 py-0.5 rounded-md bg-primary-soft text-primary font-medium">
                          今日 +{g.today_delta} {g.unit}
                        </span>
                      )}
                      <span>
                        近 7 天 +{g.recent_7d_delta} {g.unit}
                      </span>
                    </div>
                    {isDone ? (
                      <span className="inline-flex items-center gap-1 text-success font-medium">
                        <CheckCircle2 className="w-3 h-3" /> 已达成
                      </span>
                    ) : (
                      <span>
                        还剩 {remaining} {g.unit}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Trend chart */}
      <div className="wb-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-txt">
              {metric === 'tasks' ? '任务完成与新增趋势' : '每日专注时长趋势'}
            </h3>
            {metric === 'focus' && (
              <p className="text-xs text-txt-muted mt-0.5 tabular-nums">
                近 {days} 天累计专注 {totalFocusInRange} 分钟
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="wb-segment">
              <button
                type="button"
                onClick={() => setMetric('tasks')}
                className={`wb-segment-item py-1 px-2.5 ${
                  metric === 'tasks' ? 'wb-segment-item-active' : ''
                }`}
              >
                任务数量
              </button>
              <button
                type="button"
                onClick={() => setMetric('focus')}
                className={`wb-segment-item py-1 px-2.5 ${
                  metric === 'focus' ? 'wb-segment-item-active' : ''
                }`}
              >
                <Timer className="w-3 h-3" /> 专注时长
              </button>
            </div>
            <div className="wb-segment">
              {[7, 14, 30].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDays(d)}
                  className={`wb-segment-item py-1 px-2.5 tabular-nums ${
                    days === d ? 'wb-segment-item-active' : ''
                  }`}
                >
                  近 {d} 天
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Inline legend */}
        <div className="flex items-center gap-4 text-[11px] text-txt-muted">
          {metric === 'tasks' ? (
            <>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-success" /> 已完成任务
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-primary" /> 新增任务
              </span>
            </>
          ) : (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-primary" /> 专注分钟数
            </span>
          )}
        </div>

        <div className="h-[240px]">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={stats.dailyTrend}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: 'var(--text-muted)' }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: 'var(--text-muted)' }}
                axisLine={false}
                tickLine={false}
                width={32}
                allowDecimals={false}
              />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              {metric === 'tasks' && (
                <Area
                  key="completed"
                  type="monotone"
                  dataKey="completed"
                  name="已完成任务"
                  stroke="var(--success)"
                  fill="rgba(16, 185, 129, 0.16)"
                  strokeWidth={2}
                  activeDot={{ r: 4 }}
                />
              )}
              {metric === 'tasks' && (
                <Area
                  key="created"
                  type="monotone"
                  dataKey="created"
                  name="新增任务"
                  stroke="var(--accent)"
                  fill="rgb(var(--accent-rgb) / 0.14)"
                  strokeWidth={2}
                  activeDot={{ r: 4 }}
                />
              )}
              {metric === 'focus' && (
                <Area
                  key="focusMinutes"
                  type="monotone"
                  dataKey="focusMinutes"
                  name="专注分钟"
                  stroke="var(--accent)"
                  fill="rgb(var(--accent-rgb) / 0.18)"
                  strokeWidth={2}
                  activeDot={{ r: 4 }}
                />
              )}
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Category & Priority breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="wb-card p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-txt">各分类达成率</h3>
            <span className="text-[11px] text-txt-muted tabular-nums">
              {sortedCategories.length} 个分类
            </span>
          </div>
          {sortedCategories.length === 0 ? (
            <div className="text-xs text-txt-muted py-10 text-center">暂无分类数据</div>
          ) : (
            <div className="space-y-3.5">
              {sortedCategories.map((cat) => (
                <div key={cat.category}>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-medium text-txt">{cat.category}</span>
                    <span className="inline-flex items-center gap-1.5 tabular-nums">
                      <span className="text-txt-muted">
                        {cat.done}/{cat.total}
                      </span>
                      <span className="px-1.5 py-0.5 rounded-md bg-elevated text-[11px] font-semibold text-txt-secondary">
                        {cat.rate}%
                      </span>
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-elevated overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        cat.rate === 100 ? 'bg-success' : 'bg-primary'
                      }`}
                      style={{ width: `${cat.rate}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="wb-card p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-txt">按优先级分布</h3>
            <div className="flex items-center gap-3 text-[11px] text-txt-muted">
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-sm bg-success" /> 已完成
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-sm bg-primary" /> 待完成
              </span>
            </div>
          </div>
          <div className="h-[196px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={stats.byPriority.map((p) => ({
                  name:
                    p.priority === 'high'
                      ? '高优先级'
                      : p.priority === 'medium'
                        ? '中优先级'
                        : '低优先级',
                  已完成: p.done,
                  待完成: Math.max(0, p.total - p.done),
                }))}
                barSize={40}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 12, fill: 'var(--text-muted)' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: 'var(--text-muted)' }}
                  axisLine={false}
                  tickLine={false}
                  width={28}
                  allowDecimals={false}
                />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="已完成" stackId="a" fill="var(--success)" radius={[0, 0, 4, 4]} />
                <Bar dataKey="待完成" stackId="a" fill="var(--accent)" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
};
