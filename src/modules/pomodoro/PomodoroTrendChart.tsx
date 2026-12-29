import React from 'react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

interface DailyPoint {
  date: string;
  label: string;
  minutes: number;
}

export const PomodoroTrendChart: React.FC<{ data: DailyPoint[] }> = ({ data }) => (
  <ResponsiveContainer width="100%" height="100%">
    <BarChart data={data}>
      <XAxis
        dataKey="label"
        tick={{ fontSize: 10, fill: 'rgba(255,255,255,0.6)' }}
        axisLine={false}
        tickLine={false}
      />
      <YAxis
        tick={{ fontSize: 10, fill: 'rgba(255,255,255,0.55)' }}
        axisLine={false}
        tickLine={false}
        width={24}
      />
      <Tooltip
        contentStyle={{
          background: 'rgba(15,18,28,0.92)',
          border: '1px solid rgba(255,255,255,0.16)',
          borderRadius: 10,
          fontSize: 11,
          color: '#fff',
        }}
        formatter={(val) => [`${val} 分钟`, '专注时长']}
      />
      <Bar dataKey="minutes" fill="rgba(186,230,253,0.88)" radius={[4, 4, 0, 0]} />
    </BarChart>
  </ResponsiveContainer>
);
