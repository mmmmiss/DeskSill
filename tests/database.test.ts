import { describe, expect, it } from 'vitest';
import { LocalDatabase } from '../electron/db/database';
import {
  computeCheckinSummary,
  listCheckinRecords,
  performCheckIn,
  pruneFutureCheckins,
} from '../electron/ipc/checkin.ipc';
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

    // Pruning deletes invalid future rows cleanly when invoked explicitly
    const pruned = pruneFutureCheckins(db, '2026-12-24');
    expect(pruned).toBe(2);
    expect(db.all('SELECT * FROM checkins')).toHaveLength(1);
    db.close();
  });

  it('does not delete valid check-ins on read paths during timezone travel', async () => {
    const db = await LocalDatabase.openMemory();
    performCheckIn(db, { date: '2026-12-25', mood: 'great', note: 'Morning check-in in UTC+8' }, '2026-12-25');

    // User flies west so local date temporarily appears as 2026-12-24
    const summaryBehind = computeCheckinSummary(db, '2026-12-24');
    expect(summaryBehind.totalDays).toBe(0);
    expect(listCheckinRecords(db, undefined, '2026-12-24')).toHaveLength(0);

    // Record MUST remain intact in the database
    expect(db.all('SELECT * FROM checkins')).toHaveLength(1);

    // Once local date reaches 2026-12-25 again, record is visible with original note/mood
    const summaryRestored = computeCheckinSummary(db, '2026-12-25');
    expect(summaryRestored.checkedInToday).toBe(true);
    expect(summaryRestored.todayRecord?.mood).toBe('great');
    expect(summaryRestored.todayRecord?.note).toBe('Morning check-in in UTC+8');
    db.close();
  });

  it('allows mindmap and flowchart to share the same id via composite PK (kind, id)', async () => {
    const fs = await import('node:fs');
    const os = await import('node:os');
    const path = await import('node:path');
    const { closeDatabase, initDatabase } = await import('../electron/db/database');
    const { ensureWorkspaceDirs, reindexWorkspace } = await import('../electron/workspace');

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'desksill-diagpk-'));
    try {
      ensureWorkspaceDirs(tmpDir);
      const db = await initDatabase(tmpDir);
      const versions = db.all<{ version: number }>('SELECT version FROM schema_migrations ORDER BY version');
      expect(versions.map((v) => v.version)).toContain(6);

      fs.writeFileSync(
        path.join(tmpDir, 'mindmaps', 'roadmap.mindmap.json'),
        JSON.stringify({ id: 'roadmap', kind: 'mindmap', title: '路线导图', root: { id: 'r', text: 'Root', children: [] } }),
        'utf-8'
      );
      fs.writeFileSync(
        path.join(tmpDir, 'flowcharts', 'roadmap.flowchart.json'),
        JSON.stringify({ id: 'roadmap', kind: 'flowchart', title: '路线流程图', nodes: [], edges: [] }),
        'utf-8'
      );

      const indexed = reindexWorkspace(tmpDir);
      expect(indexed.diagrams).toBe(2);
      const rows = db.all<{ id: string; kind: string; title: string }>(
        'SELECT id, kind, title FROM diagrams_index WHERE id = ? ORDER BY kind',
        ['roadmap']
      );
      expect(rows).toEqual([
        { id: 'roadmap', kind: 'flowchart', title: '路线流程图' },
        { id: 'roadmap', kind: 'mindmap', title: '路线导图' },
      ]);
      closeDatabase();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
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

  it('migrates v1.3.0 (schema v4) database cleanly to v1.4.0 (schema v5) without data loss', async () => {
    const fs = await import('node:fs');
    const os = await import('node:os');
    const path = await import('node:path');
    const initSqlJs = (await import('sql.js')).default;
    const { MIGRATIONS } = await import('../electron/db/migrations');

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'desksill-mig-'));
    const dbPath = path.join(tmpDir, 'legacy-v4.db');
    try {
      const wasmPath = require.resolve('sql.js/dist/sql-wasm.wasm');
      const wasm = fs.readFileSync(wasmPath);
      const SQL = await initSqlJs({
        wasmBinary: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) as ArrayBuffer,
      });
      const legacy = new SQL.Database();
      for (const m of MIGRATIONS.filter((x) => x.version <= 4)) {
        legacy.run(m.sql);
        legacy.run('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)', [
          m.version,
          m.name,
          '2026-12-01T00:00:00Z',
        ]);
      }
      // Seed realistic v1.3.0 user records
      legacy.run(
        `INSERT INTO checkins (date, mood, note, focus_minutes, completed_todos, created_at)
         VALUES ('2026-12-01', 'great', '旧版打卡', 50, 2, '2026-12-01T08:00:00Z')`
      );
      legacy.run(
        `INSERT INTO todo_goals (title, category, target_value, current_value, unit, status, created_at, updated_at)
         VALUES ('旧版刷题目标', '算法', 100, 42, '题', 'active', '2026-12-01T08:00:00Z', '2026-12-01T08:00:00Z')`
      );
      legacy.run(
        `INSERT INTO todos (title, category, priority, due_date, status, goal_id, created_at, updated_at)
         VALUES ('旧版未完成待办', '学习', 'high', '2026-12-29', 'todo', 1, '2026-12-01T08:00:00Z', '2026-12-01T08:00:00Z')`
      );
      legacy.run(
        `INSERT INTO plugin_kv (plugin_id, key, value_json, updated_at)
         VALUES ('exam-countdown', 'goals_v2', '[{"title":"考研"}]', '2026-12-01T08:00:00Z')`
      );
      fs.writeFileSync(dbPath, Buffer.from(legacy.export()));
      legacy.close();

      // Open with latest LocalDatabase (runs migrations v5 & v6)
      const upgraded = await LocalDatabase.open(dbPath);
      const versions = upgraded.all<{ version: number }>('SELECT version FROM schema_migrations ORDER BY version');
      expect(versions.map((v) => v.version)).toContain(5);
      expect(versions.map((v) => v.version)).toContain(6);
      expect(upgraded.get<{ note: string }>('SELECT note FROM checkins WHERE date = ?', ['2026-12-01'])?.note).toBe('旧版打卡');
      expect(upgraded.get<{ current_value: number }>('SELECT current_value FROM todo_goals WHERE title = ?', ['旧版刷题目标'])?.current_value).toBe(42);
      expect(upgraded.get<{ title: string }>('SELECT title FROM todos WHERE goal_id = 1')?.title).toBe('旧版未完成待办');
      expect(upgraded.get<{ value_json: string }>('SELECT value_json FROM plugin_kv WHERE plugin_id = ?', ['exam-countdown'])?.value_json).toContain('考研');
      upgraded.close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
