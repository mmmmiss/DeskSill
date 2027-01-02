import { ipcMain } from 'electron';
import { getDb, type LocalDatabase } from '../db/database';

function formatDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function isoToLocalDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return formatDate(d);
}

function addDays(dateStr: string, delta: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + delta);
  return formatDate(dt);
}

export interface CheckinRow {
  id: number;
  date: string;
  mood: string;
  note: string;
  focus_minutes: number;
  completed_todos: number;
  created_at: string;
}

/** Explicitly deletes check-in rows after `today`. Must NOT be called automatically on read paths
 * because timezone travel or clock drift can make legitimate records appear temporarily in the future. */
export function pruneFutureCheckins(db: LocalDatabase, today = formatDate(new Date())): number {
  const row = db.get<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM checkins WHERE date > ?', [today]);
  const count = Number(row?.cnt || 0);
  if (count > 0) {
    db.run('DELETE FROM checkins WHERE date > ?', [today], true);
  }
  return count;
}

export function computeCheckinSummary(db: LocalDatabase, today = formatDate(new Date())) {
  const allRows = db.all<CheckinRow>('SELECT * FROM checkins WHERE date <= ? ORDER BY date ASC', [today]);
  const byDate = new Map<string, CheckinRow>();
  for (const r of allRows) byDate.set(r.date, r);

  // Pull live focus minutes & completed todos per day to enrich heatmap
  const focusRows = db.all<{ date: string; mins: number }>(
    `SELECT date, CAST(ROUND(SUM(duration_seconds) / 60.0) AS INTEGER) AS mins
     FROM pomodoro_sessions WHERE mode IN ('focus', 'stopwatch') GROUP BY date`
  );
  const focusByDate = new Map<string, number>();
  for (const r of focusRows) focusByDate.set(r.date, Number(r.mins || 0));

  const doneRows = db.all<{ completed_at: string }>(
    `SELECT completed_at FROM todos WHERE status = 'done' AND completed_at IS NOT NULL`
  );
  const doneByDate = new Map<string, number>();
  for (const r of doneRows) {
    const localDt = isoToLocalDate(r.completed_at);
    if (localDt) {
      doneByDate.set(localDt, (doneByDate.get(localDt) || 0) + 1);
    }
  }

  // Compute current streak (ending today or yesterday if not checked in yet today)
  let currentStreak = 0;
  let cursor = byDate.has(today) ? today : addDays(today, -1);
  while (byDate.has(cursor)) {
    currentStreak++;
    cursor = addDays(cursor, -1);
  }

  // Compute longest streak
  let longestStreak = 0;
  let running = 0;
  let prevDate: string | null = null;
  for (const row of allRows) {
    if (prevDate && addDays(prevDate, 1) === row.date) {
      running++;
    } else {
      running = 1;
    }
    if (running > longestStreak) longestStreak = running;
    prevDate = row.date;
  }

  // 365-day heatmap ending today
  const heatmap = [];
  for (let i = 364; i >= 0; i--) {
    const dt = addDays(today, -i);
    const rec = byDate.get(dt);
    const focusMinutes = Math.max(rec?.focus_minutes || 0, focusByDate.get(dt) || 0);
    const completedTodos = Math.max(rec?.completed_todos || 0, doneByDate.get(dt) || 0);
    const score = (rec ? 1 : 0) + (focusMinutes >= 25 ? 1 : 0) + (focusMinutes >= 90 ? 1 : 0) + (completedTodos >= 1 ? 1 : 0);
    const level = Math.min(4, Math.max(0, score)) as 0 | 1 | 2 | 3 | 4;
    heatmap.push({
      date: dt,
      checked: Boolean(rec),
      mood: rec?.mood || '',
      note: rec?.note || '',
      focusMinutes,
      completedTodos,
      level,
    });
  }

  const todayRecord = byDate.get(today)
    ? {
        ...byDate.get(today)!,
        focus_minutes: Math.max(byDate.get(today)!.focus_minutes, focusByDate.get(today) || 0),
        completed_todos: Math.max(byDate.get(today)!.completed_todos, doneByDate.get(today) || 0),
      }
    : null;

  return {
    checkedInToday: Boolean(todayRecord),
    todayRecord,
    currentStreak,
    longestStreak,
    totalDays: allRows.length,
    heatmap,
  };
}

export function performCheckIn(
  db: LocalDatabase,
  payload: { date?: string; mood?: string; note?: string },
  today = formatDate(new Date())
): CheckinRow {
  const date = payload.date || today;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error('日期格式无效，应为 YYYY-MM-DD');
  }
  if (date > today) {
    throw new Error('不能提前签到未到的日期');
  }
  const mood = payload.mood || 'good';
  const note = payload.note ?? '';
  const now = new Date().toISOString();

  const focusRow = db.get<{ mins: number }>(
    `SELECT CAST(ROUND(COALESCE(SUM(duration_seconds), 0) / 60.0) AS INTEGER) AS mins
     FROM pomodoro_sessions WHERE mode IN ('focus', 'stopwatch') AND date = ?`,
    [date]
  );
  const doneRows = db.all<{ completed_at: string }>(
    `SELECT completed_at FROM todos WHERE status = 'done' AND completed_at IS NOT NULL`
  );
  let completedTodos = 0;
  for (const r of doneRows) {
    if (isoToLocalDate(r.completed_at) === date) {
      completedTodos++;
    }
  }

  const focusMinutes = Number(focusRow?.mins || 0);

  const existing = db.get<CheckinRow>('SELECT * FROM checkins WHERE date = ?', [date]);
  if (existing) {
    const preservedCompletedTodos = Math.max(existing.completed_todos || 0, completedTodos);
    db.run(
      `UPDATE checkins SET mood = ?, note = ?, focus_minutes = ?, completed_todos = ? WHERE date = ?`,
      [mood, note, focusMinutes, preservedCompletedTodos, date],
      true
    );
  } else {
    db.run(
      `INSERT INTO checkins (date, mood, note, focus_minutes, completed_todos, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [date, mood, note, focusMinutes, completedTodos, now],
      true
    );
  }
  return db.get<CheckinRow>('SELECT * FROM checkins WHERE date = ?', [date])!;
}

export function listCheckinRecords(
  db: LocalDatabase,
  month?: string,
  today = formatDate(new Date())
): CheckinRow[] {
  if (month && /^\d{4}-\d{2}$/.test(month)) {
    return db.all<CheckinRow>(
      'SELECT * FROM checkins WHERE date LIKE ? AND date <= ? ORDER BY date DESC',
      [`${month}-%`, today]
    );
  }
  return db.all<CheckinRow>('SELECT * FROM checkins WHERE date <= ? ORDER BY date DESC LIMIT 120', [today]);
}

export function registerCheckinIpc(): void {
  ipcMain.handle('checkin:getSummary', () => {
    const db = getDb();
    const today = formatDate(new Date());
    return computeCheckinSummary(db, today);
  });

  ipcMain.handle('checkin:getRecords', (_e, month?: string) => {
    const db = getDb();
    const today = formatDate(new Date());
    return listCheckinRecords(db, month, today);
  });

  ipcMain.handle('checkin:checkIn', (_e, payload: { date?: string; mood: string; note: string }) => {
    return performCheckIn(getDb(), payload);
  });
}
