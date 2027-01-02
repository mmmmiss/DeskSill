import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import initSqlJs from 'sql.js';
import { describe, expect, it } from 'vitest';
import { LocalDatabase } from '../electron/db/database';
import { MIGRATIONS } from '../electron/db/migrations';
import {
  advanceGoal,
  clearCompletedTodos,
  computeTodoStats,
  createGoal,
  getGoalById,
  getTodoById,
  listGoalLogs,
  listGoals,
  removeGoal,
  setAllAutoDaily,
  spawnAllDailyTodos,
  spawnDailyTodoFromGoal,
  syncAutoDailyTodos,
  updateGoal,
  updateTodo,
} from '../electron/ipc/todo.ipc';

describe('Long-term goals & bidirectional todo sync', () => {
  it('runs migration v3 and creates, clamps, advances, and completes goals', async () => {
    const db = await LocalDatabase.openMemory();
    const today = '2026-12-28';

    const goal = createGoal(
      db,
      {
        title: '刷 LeetCode Hot100',
        target_value: 100,
        current_value: 95,
        step: 1,
        unit: '题',
        daily_target: 1,
        deadline: '2027-01-02',
        pinned: true,
      },
      today
    );

    expect(goal.progress).toBe(95);
    expect(goal.remaining).toBe(5);
    expect(goal.estimated_days_left).toBe(5);
    expect(goal.estimated_finish_date).toBe('2027-01-02');
    expect(goal.required_daily_for_deadline).toBe(1);
    expect(goal.pinned).toBe(1);
    expect(goal.status).toBe('active');

    // Advance by +10 clamps at target 100 and marks completed
    const completed = advanceGoal(db, goal.id, 10, '冲刺收官', today);
    expect(completed.current_value).toBe(100);
    expect(completed.progress).toBe(100);
    expect(completed.remaining).toBe(0);
    expect(completed.status).toBe('completed');
    expect(completed.completed_at).toBeTruthy();
    expect(completed.today_delta).toBe(5);
    expect(completed.recent_7d_delta).toBe(5);

    // Stepping back below target re-activates goal
    const reopened = advanceGoal(db, goal.id, -2, '订正回退', today);
    expect(reopened.current_value).toBe(98);
    expect(reopened.status).toBe('active');
    expect(reopened.completed_at).toBeNull();
    expect(reopened.today_delta).toBe(3);

    // Clamping lower bound at 0
    const zeroed = advanceGoal(db, goal.id, -999, '清零', today);
    expect(zeroed.current_value).toBe(0);
    db.close();
  });

  it('logs direct current_value edits via updateGoal and exposes pace ETA', async () => {
    const db = await LocalDatabase.openMemory();
    const today = '2026-12-28';

    const g = createGoal(
      db,
      {
        title: '操作系统网课',
        target_value: 200,
        step: 2,
        unit: '集',
      },
      today
    );
    expect(g.estimated_days_left).toBeNull();

    const updated = updateGoal(db, g.id, { current_value: 14 }, today);
    expect(updated.current_value).toBe(14);
    expect(updated.progress).toBe(7);
    expect(updated.today_delta).toBe(14);
    expect(updated.recent_7d_delta).toBe(14);
    // 14 in 7 days = 2/day, remaining 186 => 93 days
    expect(updated.estimated_days_left).toBe(93);
    db.close();
  });

  it('syncs todo status toggles bidirectionally with linked long-term goal', async () => {
    const db = await LocalDatabase.openMemory();
    const today = '2026-12-28';

    const goal = createGoal(
      db,
      {
        title: '英语真题精读',
        target_value: 20,
        current_value: 8,
        step: 1,
        unit: '篇',
        daily_target: 2,
      },
      today
    );

    const spawned = spawnDailyTodoFromGoal(db, goal.id, today);
    expect(spawned.goal_id).toBe(goal.id);
    expect(spawned.goal_increment).toBe(2);
    expect(spawned.goal_title).toBe('英语真题精读');
    expect(spawned.goal_unit).toBe('篇');
    expect(spawned.due_date).toBe(today);

    // Check off todo -> goal advances +2
    updateTodo(db, spawned.id, { status: 'done' }, today);
    expect(getGoalById(db, goal.id, today).current_value).toBe(10);
    expect(getGoalById(db, goal.id, today).today_delta).toBe(2);

    // Uncheck todo -> goal rolls back -2
    updateTodo(db, spawned.id, { status: 'todo' }, today);
    expect(getGoalById(db, goal.id, today).current_value).toBe(8);
    expect(getGoalById(db, goal.id, today).today_delta).toBe(0);

    // Removing goal preserves linked todo and clears its goal_id
    removeGoal(db, goal.id);
    expect(listGoals(db, today)).toHaveLength(0);
    const survivor = getTodoById(db, spawned.id);
    expect(survivor.goal_id).toBeNull();
    expect(survivor.goal_title).toBeNull();
    db.close();
  });

  it('includes long-term goal summary in computeTodoStats', async () => {
    const db = await LocalDatabase.openMemory();
    const today = '2026-12-28';

    const g1 = createGoal(db, { title: '目标A', target_value: 100, current_value: 50, unit: '题' }, today);
    createGoal(db, { title: '目标B', target_value: 10, current_value: 10, unit: '篇' }, today);
    advanceGoal(db, g1.id, 10, '刷题', today);

    const stats = computeTodoStats(db, 7, today);
    expect(stats.goals.total).toBe(2);
    expect(stats.goals.active).toBe(1);
    expect(stats.goals.completed).toBe(1);
    expect(stats.goals.avgProgress).toBe(80); // (60 + 100) / 2
    expect(stats.goals.todayLogsCount).toBe(1);
    expect(stats.goals.items).toHaveLength(2);
    db.close();
  });

  it('supports batch spawnAllDailyTodos and idempotent auto_daily sync', async () => {
    const db = await LocalDatabase.openMemory();
    const day1 = '2026-12-28';
    const day2 = '2026-12-29';

    const g1 = createGoal(
      db,
      { title: '刷 Hot100', target_value: 100, step: 1, unit: '题', daily_target: 1, auto_daily: true },
      day1
    );
    const g2 = createGoal(
      db,
      { title: '操作系统网课', target_value: 200, step: 2, unit: '集', auto_daily: false },
      day1
    );
    expect(g1.has_today_todo).toBe(false);
    expect(g2.has_today_todo).toBe(false);

    // syncAutoDailyTodos only creates for g1 (auto_daily = 1)
    const sync1 = syncAutoDailyTodos(db, day1);
    expect(sync1.createdCount).toBe(1);
    expect(getGoalById(db, g1.id, day1).has_today_todo).toBe(true);
    expect(getGoalById(db, g2.id, day1).has_today_todo).toBe(false);

    // Re-running syncAutoDailyTodos same day does nothing even if the todo is deleted
    const day1Todos = db.all<{ id: number }>('SELECT id FROM todos WHERE goal_id = ?', [g1.id]);
    expect(day1Todos).toHaveLength(1);
    db.run('DELETE FROM todos WHERE id = ?', [day1Todos[0].id], true);
    expect(syncAutoDailyTodos(db, day1).createdCount).toBe(0);

    // Next day, g1 auto-spawns again
    expect(syncAutoDailyTodos(db, day2).createdCount).toBe(1);

    // spawnAllDailyTodos on day2 only adds g2 (skips g1)
    const batch = spawnAllDailyTodos(db, day2);
    expect(batch.createdCount).toBe(1);
    expect(batch.skippedCount).toBe(1);
    expect(spawnAllDailyTodos(db, day2).createdCount).toBe(0);

    // setAllAutoDaily(true) turns on auto_daily for all active goals and syncs day3
    const day3 = '2026-12-30';
    const updated = setAllAutoDaily(db, true, day3);
    expect(updated.every((g) => g.auto_daily === 1)).toBe(true);
    expect(updated.every((g) => g.has_today_todo === true)).toBe(true);

    // setAllAutoDaily(false) disables all active goals
    const off = setAllAutoDaily(db, false, day3);
    expect(off.every((g) => g.auto_daily === 0)).toBe(true);
    db.close();
  });

  it('upgrades a legacy v1.3.0 (schema v2) SQLite file to v4 without losing todos, subtasks, checkins, pomodoro, or plugin_kv', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'desksill-v130-upgrade-'));
    const dbPath = path.join(tmpDir, 'workbench.sqlite');
    let upgraded: LocalDatabase | null = null;

    try {
      const wasmPath = require.resolve('sql.js/dist/sql-wasm.wasm');
      const wasmBuf = fs.readFileSync(wasmPath);
      const arrayBuffer = wasmBuf.buffer.slice(
        wasmBuf.byteOffset,
        wasmBuf.byteOffset + wasmBuf.byteLength
      ) as ArrayBuffer;
      const SQL = await initSqlJs({ wasmBinary: arrayBuffer });
      const rawDb = new SQL.Database();

      // Apply only v1 and v2 migrations to simulate a real v1.3.0 database file
      rawDb.run(MIGRATIONS[0].sql);
      rawDb.run(MIGRATIONS[1].sql);
      rawDb.run(
        'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
        [MIGRATIONS[0].version, MIGRATIONS[0].name, '2026-12-20T08:00:00.000Z']
      );
      rawDb.run(
        'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
        [MIGRATIONS[1].version, MIGRATIONS[1].name, '2026-12-20T08:00:00.000Z']
      );

      // Seed realistic v1.3.0 user records
      rawDb.run(
        `INSERT INTO todos (
          id, title, description, category, tags_json, priority, due_date, status,
          estimated_pomodoros, actual_pomodoros, actual_minutes, linked_note_path,
          sort_order, completed_at, created_at, updated_at
        ) VALUES
        (1, '背诵政治核心考点', '马原第三章', '考研', '["政治"]', 'high', '2026-12-28', 'todo', 3, 1, 25, NULL, 1, NULL, '2026-12-25T09:00:00.000Z', '2026-12-27T12:00:00.000Z'),
        (2, '完成英语阅读真题', '', '考研', '[]', 'medium', '2026-12-27', 'done', 2, 2, 50, NULL, 2, '2026-12-27T10:00:00.000Z', '2026-12-26T09:00:00.000Z', '2026-12-27T10:00:00.000Z')`
      );
      rawDb.run(
        `INSERT INTO todo_subtasks (todo_id, title, done, sort_order, created_at) VALUES
        (1, '梳理思维导图', 1, 1, '2026-12-25T09:05:00.000Z'),
        (1, '完成选择题 20 道', 0, 2, '2026-12-25T09:06:00.000Z')`
      );
      rawDb.run(
        `INSERT INTO checkins (date, mood, note, focus_minutes, completed_todos, created_at)
         VALUES ('2026-12-28', 'great', '状态不错', 25, 1, '2026-12-28T08:00:00.000Z')`
      );
      rawDb.run(
        `INSERT INTO pomodoro_sessions (todo_id, topic, mode, duration_seconds, started_at, ended_at, date, completed)
         VALUES (1, '背诵政治核心考点', 'focus', 1500, '2026-12-28T09:00:00.000Z', '2026-12-28T09:25:00.000Z', '2026-12-28', 1)`
      );
      rawDb.run(
        `INSERT INTO plugin_kv (plugin_id, key, value_json, updated_at)
         VALUES ('quick-scratchpad', 'items', '[{"text":"测试灵感"}]', '2026-12-28T09:30:00.000Z')`
      );

      fs.writeFileSync(dbPath, Buffer.from(rawDb.export()));
      rawDb.close();

      // Open with current LocalDatabase (runs Migrations v3, v4 & v5)
      upgraded = await LocalDatabase.open(dbPath);

      const versions = upgraded
        .all<{ version: number }>('SELECT version FROM schema_migrations ORDER BY version ASC')
        .map((r) => Number(r.version));
      expect(versions).toEqual([1, 2, 3, 4, 5, 6]);

      const todo1 = getTodoById(upgraded, 1);
      expect(todo1.title).toBe('背诵政治核心考点');
      expect(todo1.category).toBe('考研');
      expect(todo1.priority).toBe('high');
      expect(todo1.due_date).toBe('2026-12-28');
      expect(todo1.actual_minutes).toBe(25);
      expect(todo1.subtasks).toHaveLength(2);
      expect(todo1.progress).toBe(50);
      expect(todo1.goal_id).toBeNull();
      expect(todo1.goal_increment).toBe(1);

      const todo2 = getTodoById(upgraded, 2);
      expect(todo2.status).toBe('done');
      expect(todo2.completed_at).toBe('2026-12-27T10:00:00.000Z');

      expect(upgraded.all('SELECT * FROM checkins')).toHaveLength(1);
      expect(upgraded.all('SELECT * FROM pomodoro_sessions')).toHaveLength(1);
      expect(upgraded.all('SELECT * FROM plugin_kv')).toHaveLength(1);

      // Verify post-upgrade writes & stats work cleanly
      const toggled = updateTodo(upgraded, 1, { status: 'done' }, '2026-12-28');
      expect(toggled.status).toBe('done');
      const goal = createGoal(upgraded, { title: '刷 Hot100', target_value: 100, unit: '题' }, '2026-12-28');
      expect(goal.id).toBeGreaterThan(0);
      const stats = computeTodoStats(upgraded, 14, '2026-12-28');
      expect(stats.goals.total).toBe(1);
      expect(stats.overall.done).toBe(2);
    } finally {
      upgraded?.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('supports Feishu-style v5 plan fields (notes, duration_text, percent mode, 3-state status, logs) and clearCompletedTodos', async () => {
    const db = await LocalDatabase.openMemory();
    const today = '2026-12-29';

    const plan = createGoal(
      db,
      {
        title: '八股-MySQL（复习）',
        category: '八股文',
        notes: '重点梳理 InnoDB 事务与索引失效场景',
        duration_text: '持续',
        progress_mode: 'percent',
        target_value: 100,
      },
      today
    );
    expect(plan.status).toBe('not_started');
    expect(plan.progress_mode).toBe('percent');
    expect(plan.unit).toBe('%');
    expect(plan.notes).toBe('重点梳理 InnoDB 事务与索引失效场景');
    expect(plan.duration_text).toBe('持续');

    const activePlan = updateGoal(db, plan.id, { current_value: 42 }, today);
    expect(activePlan.status).toBe('active');
    expect(activePlan.progress).toBe(42);

    const donePlan = updateGoal(db, plan.id, { status: 'completed' }, today);
    expect(donePlan.status).toBe('completed');
    expect(donePlan.current_value).toBe(100);
    expect(donePlan.progress).toBe(100);

    const logs = listGoalLogs(db, plan.id);
    expect(logs.length).toBeGreaterThanOrEqual(2);

    // clearCompletedTodos removes only done todos
    const now = '2026-12-29T10:00:00.000Z';
    const r1 = db.run(
      `INSERT INTO todos (title, category, tags_json, priority, due_date, status, estimated_pomodoros, sort_order, created_at, updated_at)
       VALUES (?, '学习', '[]', 'medium', ?, 'todo', 1, 1, ?, ?)`,
      ['已完成任务', today, now, now],
      true
    );
    const r2 = db.run(
      `INSERT INTO todos (title, category, tags_json, priority, due_date, status, estimated_pomodoros, sort_order, created_at, updated_at)
       VALUES (?, '学习', '[]', 'medium', ?, 'todo', 1, 2, ?, ?)`,
      ['未完成任务', today, now, now],
      true
    );
    updateTodo(db, r1.lastInsertRowid, { status: 'done' }, today);
    const cleared = clearCompletedTodos(db);
    expect(cleared.deletedCount).toBe(1);
    expect(() => getTodoById(db, r1.lastInsertRowid)).toThrow();
    expect(getTodoById(db, r2.lastInsertRowid).title).toBe('未完成任务');

    db.close();
  });
});
