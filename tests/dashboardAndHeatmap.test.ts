import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DASHBOARD_CARDS,
  sanitizeAccentColor,
  sanitizeDashboardSettings,
} from '../electron/config';
import { computeHeatmapMonthLabels } from '../src/modules/checkin/YearlyHeatmap';
import type { CheckinSummary } from '../src/types/workbench';

function buildDateColumns(startDate: string, days: number): Array<Array<CheckinSummary['heatmap'][number] | null>> {
  const start = new Date(`${startDate}T00:00:00`);
  const leadingEmpty = (start.getDay() + 6) % 7;
  const padded: Array<CheckinSummary['heatmap'][number] | null> = Array.from(
    { length: leadingEmpty },
    () => null
  );
  for (let i = 0; i < days; i++) {
    const d = new Date(start.getTime());
    d.setDate(start.getDate() + i);
    const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}`;
    padded.push({
      date: dateStr,
      checked: false,
      mood: '',
      note: '',
      focusMinutes: 0,
      completedTodos: 0,
      level: 0,
    });
  }
  const cols: Array<Array<CheckinSummary['heatmap'][number] | null>> = [];
  for (let i = 0; i < padded.length; i += 7) {
    cols.push(padded.slice(i, i + 7));
  }
  return cols;
}

describe('heatmap month label spacing', () => {
  it('avoids overlapping 12月 and 1月 on Dec 28 (365-day window starting Dec 29)', () => {
    const cols = buildDateColumns('2025-12-29', 365);
    const labels = computeHeatmapMonthLabels(cols, 3);
    expect(labels[0]?.text).toBe('1月');
    for (let i = 1; i < labels.length; i++) {
      expect(labels[i].col - labels[i - 1].col).toBeGreaterThanOrEqual(3);
    }
  });

  it('maintains minimum gap across mid-month boundaries too', () => {
    const cols = buildDateColumns('2025-05-25', 365);
    const labels = computeHeatmapMonthLabels(cols, 3);
    for (let i = 1; i < labels.length; i++) {
      expect(labels[i].col - labels[i - 1].col).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('accent & dashboard config sanitization', () => {
  it('keeps only sky, indigo, emerald and falls back removed presets to sky', () => {
    expect(sanitizeAccentColor('sky')).toBe('sky');
    expect(sanitizeAccentColor('indigo')).toBe('indigo');
    expect(sanitizeAccentColor('emerald')).toBe('emerald');
    expect(sanitizeAccentColor('amber')).toBe('sky');
    expect(sanitizeAccentColor('rose')).toBe('sky');
    expect(sanitizeAccentColor('violet')).toBe('sky');
    expect(sanitizeAccentColor(undefined)).toBe('sky');
  });

  it('preserves pinned plugins, deduplicates, clamps span/rows, and restores missing built-ins', () => {
    const out = sanitizeDashboardSettings({
      showKpi: false,
      cards: [
        { id: 'plugin:countdown', visible: true, span: 99, rows: 9 },
        { id: 'builtin:todos', visible: true, span: 12, rows: 2 },
        { id: 'builtin:todos', visible: false, span: 6, rows: 1 }, // duplicate ignored
        { id: 'invalid-id', visible: true, span: 6, rows: 1 }, // invalid ignored
      ],
    });
    expect(out.showKpi).toBe(false);
    expect(out.cards[0]).toEqual({ id: 'plugin:countdown', visible: true, span: 6, rows: 1 });
    expect(out.cards[1]).toEqual({ id: 'builtin:todos', visible: true, span: 12, rows: 2 });
    // All default built-ins must be present exactly once
    for (const def of DEFAULT_DASHBOARD_CARDS) {
      expect(out.cards.filter((c) => c.id === def.id)).toHaveLength(1);
    }
  });
});
