import React, { useEffect, useState } from 'react';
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
import { ProgressRing } from '../../components/common/ProgressRing';
import { useDataStore } from '../../store/useDataStore';
import type { TodoStats } from '../../types/workbench';

export const CompletionStatsPanel: React.FC = () => {
  const todosVersion = useDataStore((s) => s.todosVersion);
  const pomoVersion = useDataStore((s) => s.pomodoroVersion);
  const [days, setDays] = useState(14);
  const [stats, setStats] = useState<TodoStats | null>(null);

  useEffect(() => {
    window.workbenchAPI.todo.getStats(days).then(setStats);
  }, [days, todosVersion, pomoVersion]);

  if (!stats) {
    return <div className="p-8 text-sm text-txt-muted text-center">正在加载统计数据…</div>;
  }

  const cards = [
    { label: '今日完成率', data: stats.today, color: 'var(--accent)' },
    { label: '本周完成率', data: stats.week, color: 'var(--success)' },
    { label: '本月完成率', data: stats.month, color: '#f59e0b' },
    { label: '累计总完成率', data: stats.overall, color: '#8b5cf6' },
  ];

  return (
    <div className="space-y-5">
      {/* 4 ring cards */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        {cards.map((c) => (
          <div key={c.label} className="wb-card p-5 flex items-center gap-4">
            <ProgressRing progress={c.data.rate / 100} size={74} strokeWidth={7} color={c.color}>
              <span className="text-sm font-bold text-txt tabular-nums">{c.data.rate}%</span>
            </ProgressRing>
            <div>
              <div className="text-xs text-txt-muted">{c.label}</div>
              <div className="text-lg font-bold text-txt tabular-nums mt-0.5">
                {c.data.done} <span className="text-xs font-normal text-txt-muted">/ {c.data.total}</span>
              </div>
              {c.label === '累计总完成率' && stats.overall.overdue > 0 && (
                <div className="text-[11px] text-danger mt-0.5">已逾期 {stats.overall.overdue} 项</div>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Trend chart */}
      <div className="wb-card p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-sm font-semibold text-txt">任务完成与专注时长趋势</h3>
            <p className="text-xs text-txt-muted">对比每日任务完成量与新增量</p>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-xl bg-elevated border border-border">
            {[7, 14, 30].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDays(d)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition ${
                  days === d ? 'bg-card text-txt shadow-sm' : 'text-txt-muted hover:text-txt'
                }`}
              >
                近 {d} 天
              </button>
            ))}
          </div>
        </div>
        <div className="h-[240px]">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={stats.dailyTrend}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} width={28} />
              <Tooltip
                contentStyle={{
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 10,
                  fontSize: 12,
                }}
              />
              <Area
                type="monotone"
                dataKey="completed"
                name="已完成任务"
                stroke="var(--success)"
                fill="rgba(16, 185, 129, 0.16)"
                strokeWidth={2}
              />
              <Area
                type="monotone"
                dataKey="created"
                name="新增任务"
                stroke="var(--accent)"
                fill="rgba(99, 102, 241, 0.12)"
                strokeWidth={2}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Category & Priority breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="wb-card p-5">
          <h3 className="text-sm font-semibold text-txt mb-3">各分类达成率</h3>
          {stats.byCategory.length === 0 ? (
            <div className="text-xs text-txt-muted py-10 text-center">暂无分类数据</div>
          ) : (
            <div className="space-y-3">
              {stats.byCategory.map((cat) => (
                <div key={cat.category}>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-medium text-txt">{cat.category}</span>
                    <span className="text-txt-muted tabular-nums">
                      {cat.done}/{cat.total}（{cat.rate}%）
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-elevated overflow-hidden">
                    <div
                      className="h-full rounded-full bg-primary transition-all duration-300"
                      style={{ width: `${cat.rate}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="wb-card p-5">
          <h3 className="text-sm font-semibold text-txt mb-3">按优先级分布</h3>
          <div className="h-[190px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={stats.byPriority.map((p) => ({
                  name: p.priority === 'high' ? '高优先级' : p.priority === 'medium' ? '中优先级' : '低优先级',
                  已完成: p.done,
                  待完成: Math.max(0, p.total - p.done),
                }))}
              >
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} width={28} />
                <Tooltip
                  contentStyle={{
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 10,
                    fontSize: 12,
                  }}
                />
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
