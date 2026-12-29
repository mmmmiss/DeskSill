import React, { useMemo, useState } from 'react';
import type { CheckinSummary } from '../../types/workbench';

interface YearlyHeatmapProps {
  heatmap: CheckinSummary['heatmap'];
  onSelectDate?: (date: string) => void;
  compact?: boolean;
}

const MOOD_LABEL: Record<string, string> = {
  great: '超棒',
  good: '不错',
  neutral: '平静',
  tired: '略累',
  stressed: '压力',
};

export function computeHeatmapMonthLabels(
  columns: Array<Array<CheckinSummary['heatmap'][number] | null>>,
  minColGap = 3
): Array<{ col: number; text: string }> {
  const labels: Array<{ col: number; text: string }> = [];
  let lastMonth = '';
  columns.forEach((col, colIdx) => {
    const firstValid = col.find((c) => c !== null);
    if (!firstValid) return;
    const m = firstValid.date.slice(0, 7);
    if (m === lastMonth) return;
    lastMonth = m;
    const text = `${Number(m.slice(5))}月`;
    if (labels.length > 0 && colIdx - labels[labels.length - 1].col < minColGap) {
      // Drop cramped starting sliver (e.g. 1-2 weeks of Dec before Jan) so labels never overlap
      if (labels[labels.length - 1].col === 0) {
        labels[labels.length - 1] = { col: colIdx, text };
      }
      return;
    }
    labels.push({ col: colIdx, text });
  });
  return labels;
}

export const YearlyHeatmap: React.FC<YearlyHeatmapProps> = ({ heatmap, onSelectDate, compact = false }) => {
  const [hovered, setHovered] = useState<{
    item: CheckinSummary['heatmap'][number];
    x: number;
    y: number;
  } | null>(null);

  const cellSize = compact ? 11 : 13;
  const gap = compact ? 3 : 3.5;
  const step = cellSize + gap;

  const { columns, monthLabels } = useMemo(() => {
    if (heatmap.length === 0) return { columns: [], monthLabels: [] };
    const firstDate = new Date(`${heatmap[0].date}T00:00:00`);
    const leadingEmpty = (firstDate.getDay() + 6) % 7; // Mon=0..Sun=6
    const padded: Array<CheckinSummary['heatmap'][number] | null> = [
      ...Array.from({ length: leadingEmpty }, () => null),
      ...heatmap,
    ];
    const cols: Array<Array<CheckinSummary['heatmap'][number] | null>> = [];
    for (let i = 0; i < padded.length; i += 7) {
      cols.push(padded.slice(i, i + 7));
    }
    const labels = computeHeatmapMonthLabels(cols, 3);
    return { columns: cols, monthLabels: labels };
  }, [heatmap]);

  const svgWidth = columns.length * step + 28;
  const svgHeight = 7 * step + 24;

  const levelColor = (level: number) => `var(--heatmap-${level})`;

  return (
    <div className="relative overflow-x-auto pb-1">
      <svg width={svgWidth} height={svgHeight} className="block">
        {/* Month headers */}
        {monthLabels.map((ml) => (
          <text
            key={`${ml.col}-${ml.text}`}
            x={26 + ml.col * step}
            y={12}
            fontSize="10"
            fill="var(--text-muted)"
          >
            {ml.text}
          </text>
        ))}

        {/* Weekday labels */}
        {['一', '', '三', '', '五', '', '日'].map((lbl, i) =>
          lbl ? (
            <text key={lbl} x={4} y={24 + i * step + cellSize * 0.78} fontSize="10" fill="var(--text-muted)">
              {lbl}
            </text>
          ) : null
        )}

        {/* Cells */}
        {columns.map((col, ci) =>
          col.map((cell, ri) => {
            if (!cell) return null;
            const x = 26 + ci * step;
            const y = 20 + ri * step;
            return (
              <rect
                key={cell.date}
                x={x}
                y={y}
                width={cellSize}
                height={cellSize}
                rx={3}
                fill={levelColor(cell.level)}
                className="cursor-pointer transition-opacity hover:opacity-80"
                onClick={() => onSelectDate?.(cell.date)}
                onMouseEnter={(e) => {
                  const rect = e.currentTarget.ownerSVGElement?.getBoundingClientRect();
                  setHovered({
                    item: cell,
                    x: rect ? e.clientX - rect.left : x,
                    y: rect ? e.clientY - rect.top : y,
                  });
                }}
                onMouseLeave={() => setHovered(null)}
              />
            );
          })
        )}
      </svg>

      {hovered && (
        <div
          className="pointer-events-none absolute z-20 rounded-lg bg-[#171a23] border border-white/15 text-white px-2.5 py-1.5 text-[11px] shadow-float whitespace-nowrap"
          style={{
            left: Math.max(4, Math.min(hovered.x - 45, svgWidth - 190)),
            top: hovered.y < 52 ? hovered.y + 18 : hovered.y - 54,
          }}
        >
          <div className="font-semibold">{hovered.item.date}</div>
          <div className="text-slate-300">
            {hovered.item.checked
              ? `已签到 · ${MOOD_LABEL[hovered.item.mood] || '良好'}`
              : '未签到'}{' '}
            · 专注 {hovered.item.focusMinutes} 分钟 · 完成 {hovered.item.completedTodos} 项
          </div>
        </div>
      )}

      <div className="flex items-center justify-end gap-1.5 mt-1 text-[11px] text-txt-muted pr-2">
        <span>少</span>
        {[0, 1, 2, 3, 4].map((lv) => (
          <span
            key={lv}
            className="inline-block w-3 h-3 rounded-[3px]"
            style={{ background: levelColor(lv) }}
          />
        ))}
        <span>多</span>
      </div>
    </div>
  );
};
