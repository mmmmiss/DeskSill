import { describe, expect, it } from 'vitest';
import { LocalDatabase } from '../electron/db/database';
import { computeCheckinSummary, performCheckIn, pruneFutureCheckins } from '../electron/ipc/checkin.ipc';
import { computeTodoStats, getTodoById } from '../electron/ipc/todo.ipc';

describe('LocalDatabase & core metrics', () => {
  it('runs migrations, tracks checkin streaks, and builds 365-day heatmap', async () => {
    const db = await LocalDatabase.openMemory();
    performCheckIn(db, { date: '2026-12-22', mood: 'good', note: 'Day 1' }, '2026-12-24');
    performCheckIn(db, { date: '2026-12-23', mood: 'great', note: 'Day 2' }, '2026-12-24');
    performCheckIn(db, { date: '2026-12-24', mood: 'good', note: 'Day 3' }, '2026-12-24');

    const sum = computeCheckinSummary(db, '2026-12-24');
    expect(sum.checkedInToday).toBe(true);
    expect(sum.currentStreak).toBe(3);
    expect(sum.longestStreak).toBe(3);
    expect(sum.totalDays).toBe(3);
    expect(sum.heatmap.length).toBe(365);
    expect(sum.heatmap[364].checked).toBe(true);
    db.close();
  });

  it('rejects future check-in dates and prunes legacy future rows from summary', async () => {
    const db = await LocalDatabase.openMemory();
    performCheckIn(db, { date: '2026-12-24', mood: 'good', note: 'Today' }, '2026-12-24');

    // Reject checking in on a future date
    expect(() =>
      performCheckIn(db, { date: '2026-12-25', mood: 'good', note: 'Tomorrow' }, '2026-12-24')
    ).toThrow(/未到/);

    // Simulate dirty legacy future rows already present in DB
    db.run(
      `INSERT INTO checkins (date, mood, note, focus_minutes, completed_todos, created_at)
       VALUES ('2026-12-25', 'good', 'future', 0, 0, '2026-12-24T00:00:00Z'),
              ('2026-12-26', 'good', 'future2', 0, 0, '2026-12-24T00:00:00Z')`,
      [],
      true
    );

    // Summary must ignore future rows
    const sumBefore = computeCheckinSummary(db, '2026-12-24');
    expect(sumBefore.totalDays).toBe(1);
    expect(sumBefore.longestStreak).toBe(1);
    expect(sumBefore.currentStreak).toBe(1);

    // Pruning deletes invalid future rows cleanly
    const pruned = pruneFutureCheckins(db, '2026-12-24');
    expect(pruned).toBe(2);
    expect(db.all('SELECT * FROM checkins')).toHaveLength(1);
    db.close();
  });

  it('calculates subtask progress and todo completion stats accurately', async () => {
    const db = await LocalDatabase.openMemory();
    const now = new Date().toISOString();
    const today = now.slice(0, 10);

    const r1 = db.run(
      `INSERT INTO todos (title, category, priority, due_date, status, created_at, updated_at)
       VALUES (?, '算法', 'high', ?, 'todo', ?, ?)`,
      ['刷完动态规划专题', today, now, now]
    );
    db.run('INSERT INTO todo_subtasks (todo_id, title, done, sort_order, created_at) VALUES (?, ?, 1, 0, ?)', [
      r1.lastInsertRowid,
      '背包问题',
      now,
    ]);
    db.run('INSERT INTO todo_subtasks (todo_id, title, done, sort_order, created_at) VALUES (?, ?, 0, 1, ?)', [
      r1.lastInsertRowid,
      '区间 DP',
      now,
    ]);

    const todo1 = getTodoById(db, r1.lastInsertRowid);
    expect(todo1.progress).toBe(50);

    db.run(
      `INSERT INTO todos (title, category, priority, due_date, status, completed_at, created_at, updated_at)
       VALUES (?, '阅读', 'low', ?, 'done', ?, ?, ?)`,
      ['读完第一章', today, now, now, now]
    );

    const stats = computeTodoStats(db, 7);
    expect(stats.overall.total).toBe(2);
    expect(stats.overall.done).toBe(1);
    expect(stats.overall.rate).toBe(50);
    expect(stats.dailyTrend.length).toBe(7);
    expect(stats.byCategory.length).toBe(2);
    db.close();
  });
});
