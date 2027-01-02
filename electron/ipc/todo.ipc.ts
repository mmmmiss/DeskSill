import { ipcMain } from 'electron';
import { getDb, type LocalDatabase } from '../db/database';

function formatDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function isoToLocalDate(val: string | null | undefined): string | null {
  if (!val) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(val)) return val;
  if (val.includes('T')) {
    const dt = new Date(val);
    if (!Number.isNaN(dt.getTime())) return formatDate(dt);
  }
  return val.slice(0, 10);
}

function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return formatDate(dt);
}

function diffDays(fromStr: string, toStr: string): number {
  const [fy, fm, fd] = fromStr.split('-').map(Number);
  const [ty, tm, td] = toStr.split('-').map(Number);
  const fromMs = Date.UTC(fy, fm - 1, fd);
  const toMs = Date.UTC(ty, tm - 1, td);
  return Math.round((toMs - fromMs) / 86_400_000);
}

interface RawTodoRow {
  id: number;
  title: string;
  description: string;
  category: string;
  tags_json: string;
  priority: 'high' | 'medium' | 'low';
  due_date: string | null;
  status: 'todo' | 'done';
  estimated_pomodoros: number;
  actual_pomodoros: number;
  actual_minutes: number;
  linked_note_path: string | null;
  goal_id: number | null;
  goal_increment: number;
  sort_order: number;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

interface RawSubtaskRow {
  id: number;
  todo_id: number;
  title: string;
  done: number;
  sort_order: number;
  created_at: string;
}

interface RawGoalRow {
  id: number;
  title: string;
  category: string;
  notes?: string;
  duration_text?: string;
  progress_mode?: string;
  current_value: number;
  target_value: number;
  unit: string;
  step: number;
  daily_target: number;
  deadline: string | null;
  pinned: number;
  auto_daily: number;
  last_auto_date: string | null;
  status: 'not_started' | 'active' | 'completed' | 'archived';
  sort_order: number;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

interface RawGoalLogRow {
  id: number;
  goal_id: number;
  date: string;
  delta: number;
  note: string;
  created_at: string;
}

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function clampEstimatedPomodoros(val: unknown, fallback = 1): number {
  return clampInt(val, 1, 99, fallback);
}

export function hydrateGoal(db: LocalDatabase, row: RawGoalRow, todayOverride?: string) {
  const today = todayOverride || formatDate(new Date());
  const windowStart = addDays(today, -6);

  const currentValue = Math.max(0, Number(row.current_value || 0));
  const targetValue = Math.max(1, Number(row.target_value || 1));
  const dailyTarget = Math.max(0, Number(row.daily_target || 0));
  const progress = Math.min(100, Math.round((currentValue / targetValue) * 100));
  const remaining = Math.max(0, targetValue - currentValue);

  const todayRow = db.get<{ s: number }>(
    'SELECT COALESCE(SUM(delta), 0) AS s FROM todo_goal_logs WHERE goal_id = ? AND date = ?',
    [row.id, today]
  );
  const weekRow = db.get<{ s: number }>(
    'SELECT COALESCE(SUM(delta), 0) AS s FROM todo_goal_logs WHERE goal_id = ? AND date >= ? AND date <= ?',
    [row.id, windowStart, today]
  );

  const todayDelta = Math.max(0, Number(todayRow?.s || 0));
  const recent7dDelta = Math.max(0, Number(weekRow?.s || 0));
  const hasTodayTodo = Boolean(
    db.get<{ id: number }>(
      'SELECT id FROM todos WHERE goal_id = ? AND due_date = ? LIMIT 1',
      [row.id, today]
    )
  );

  let estimatedDaysLeft: number | null = null;
  if (remaining === 0) {
    estimatedDaysLeft = 0;
  } else if (dailyTarget > 0) {
    estimatedDaysLeft = Math.ceil(remaining / dailyTarget);
  } else if (recent7dDelta > 0) {
    estimatedDaysLeft = Math.ceil(remaining / (recent7dDelta / 7));
  }

  const estimatedFinishDate =
    estimatedDaysLeft !== null && estimatedDaysLeft >= 1 && estimatedDaysLeft <= 3650
      ? addDays(today, estimatedDaysLeft)
      : null;

  let requiredDailyForDeadline: number | null = null;
  if (row.deadline && remaining > 0) {
    const daysLeft = Math.max(1, diffDays(today, row.deadline));
    requiredDailyForDeadline = Math.round((remaining / daysLeft) * 10) / 10;
  }

  const progressMode: 'percent' | 'count' = row.progress_mode === 'percent' ? 'percent' : 'count';

  return {
    id: Number(row.id),
    title: row.title,
    category: row.category || '学习',
    notes: String(row.notes || ''),
    duration_text: String(row.duration_text || ''),
    progress_mode: progressMode,
    current_value: currentValue,
    target_value: targetValue,
    unit: progressMode === 'percent' ? '%' : row.unit || '题',
    step: Math.max(1, Number(row.step || 1)),
    daily_target: dailyTarget,
    deadline: row.deadline || null,
    pinned: Number(row.pinned || 0),
    auto_daily: Number(row.auto_daily || 0),
    last_auto_date: row.last_auto_date || null,
    has_today_todo: hasTodayTodo,
    status: row.status,
    sort_order: Number(row.sort_order || 0),
    completed_at: row.completed_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
    progress,
    remaining,
    today_delta: todayDelta,
    recent_7d_delta: recent7dDelta,
    estimated_days_left: estimatedDaysLeft,
    estimated_finish_date: estimatedFinishDate,
    required_daily_for_deadline: requiredDailyForDeadline,
  };
}

export function listGoals(db: LocalDatabase, todayOverride?: string) {
  const rows = db.all<RawGoalRow>(
    `SELECT * FROM todo_goals
     ORDER BY
       pinned DESC,
       CASE status WHEN 'active' THEN 0 WHEN 'not_started' THEN 1 WHEN 'completed' THEN 2 ELSE 3 END,
       sort_order ASC,
       id DESC`
  );
  return rows.map((r) => hydrateGoal(db, r, todayOverride));
}

export function listGoalLogs(db: LocalDatabase, goalId: number, limit = 20) {
  const safeLimit = clampInt(limit, 1, 100, 20);
  const rows = db.all<RawGoalLogRow>(
    'SELECT * FROM todo_goal_logs WHERE goal_id = ? ORDER BY date DESC, id DESC LIMIT ?',
    [goalId, safeLimit]
  );
  return rows.map((r) => ({
    id: Number(r.id),
    goal_id: Number(r.goal_id),
    date: r.date,
    delta: Number(r.delta),
    note: r.note || '',
    created_at: r.created_at,
  }));
}

export function getGoalById(db: LocalDatabase, id: number, todayOverride?: string) {
  const row = db.get<RawGoalRow>('SELECT * FROM todo_goals WHERE id = ?', [id]);
  if (!row) throw new Error(`Goal not found: ${id}`);
  return hydrateGoal(db, row, todayOverride);
}

export function createGoal(
  db: LocalDatabase,
  payload: {
    title: string;
    category?: string;
    notes?: string;
    duration_text?: string;
    progress_mode?: 'percent' | 'count';
    status?: 'not_started' | 'active' | 'completed';
    current_value?: number;
    target_value: number;
    unit?: string;
    step?: number;
    daily_target?: number;
    deadline?: string | null;
    pinned?: boolean | number;
    auto_daily?: boolean | number;
  },
  todayOverride?: string
) {
  const title = String(payload.title || '').trim();
  if (!title) throw new Error('计划名称不能为空');

  const progressMode: 'percent' | 'count' = payload.progress_mode === 'percent' ? 'percent' : 'count';
  const targetValue = progressMode === 'percent' ? 100 : clampInt(payload.target_value, 1, 1_000_000, 100);
  let currentValue = clampInt(payload.current_value ?? 0, 0, targetValue, 0);
  const step = clampInt(
    payload.step ?? (progressMode === 'percent' ? 5 : 1),
    1,
    targetValue,
    progressMode === 'percent' ? 5 : 1
  );
  const dailyTarget = clampInt(payload.daily_target ?? 0, 0, targetValue, 0);
  const unit = progressMode === 'percent' ? '%' : String(payload.unit || '题').trim().slice(0, 12) || '题';
  const category = String(payload.category || '学习').trim().slice(0, 20) || '学习';
  const notes = String(payload.notes || '').slice(0, 2000);
  const durationText = String(payload.duration_text || '').trim().slice(0, 40);
  const deadline = payload.deadline && /^\d{4}-\d{2}-\d{2}$/.test(payload.deadline) ? payload.deadline : null;
  const pinned = payload.pinned ? 1 : 0;
  const autoDaily = payload.auto_daily ? 1 : 0;

  let status: 'not_started' | 'active' | 'completed';
  if (payload.status === 'completed') {
    status = 'completed';
    currentValue = targetValue;
  } else if (payload.status === 'active' || payload.status === 'not_started') {
    status = currentValue >= targetValue ? 'completed' : payload.status;
  } else {
    status = currentValue >= targetValue ? 'completed' : currentValue > 0 ? 'active' : 'not_started';
  }

  const now = new Date().toISOString();
  const completedAt = status === 'completed' ? now : null;
  const minOrder = db.get<{ m: number }>('SELECT COALESCE(MIN(sort_order), 0) AS m FROM todo_goals');

  const res = db.run(
    `INSERT INTO todo_goals
     (title, category, notes, duration_text, progress_mode, current_value, target_value, unit, step, daily_target, deadline, pinned, auto_daily, last_auto_date, status, sort_order, completed_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?)`,
    [
      title.slice(0, 120),
      category,
      notes,
      durationText,
      progressMode,
      currentValue,
      targetValue,
      unit,
      step,
      dailyTarget,
      deadline,
      pinned,
      autoDaily,
      status,
      Number(minOrder?.m || 0) - 1,
      completedAt,
      now,
      now,
    ],
    true
  );

  return getGoalById(db, res.lastInsertRowid, todayOverride);
}

export function updateGoal(
  db: LocalDatabase,
  id: number,
  patch: Partial<{
    title: string;
    category: string;
    notes: string;
    duration_text: string;
    progress_mode: 'percent' | 'count';
    current_value: number;
    target_value: number;
    unit: string;
    step: number;
    daily_target: number;
    deadline: string | null;
    pinned: boolean | number;
    auto_daily: boolean | number;
    status: 'not_started' | 'active' | 'completed' | 'archived';
    sort_order: number;
  }>,
  todayOverride?: string
) {
  const existing = db.get<RawGoalRow>('SELECT * FROM todo_goals WHERE id = ?', [id]);
  if (!existing) throw new Error(`Goal not found: ${id}`);

  const today = todayOverride || formatDate(new Date());
  const now = new Date().toISOString();
  const nextTitle =
    patch.title !== undefined ? String(patch.title).trim().slice(0, 120) || existing.title : existing.title;
  const nextCategory =
    patch.category !== undefined ? String(patch.category).trim().slice(0, 20) || '学习' : existing.category;
  const nextNotes =
    patch.notes !== undefined ? String(patch.notes).slice(0, 2000) : String(existing.notes || '');
  const nextDurationText =
    patch.duration_text !== undefined
      ? String(patch.duration_text).trim().slice(0, 40)
      : String(existing.duration_text || '');
  const nextProgressMode: 'percent' | 'count' =
    patch.progress_mode !== undefined
      ? patch.progress_mode === 'percent'
        ? 'percent'
        : 'count'
      : existing.progress_mode === 'percent'
        ? 'percent'
        : 'count';

  let nextTarget =
    patch.target_value !== undefined
      ? clampInt(patch.target_value, 1, 1_000_000, existing.target_value)
      : existing.target_value;
  if (patch.progress_mode === 'percent' && patch.target_value === undefined) {
    nextTarget = 100;
  }

  let nextCurrent =
    patch.current_value !== undefined
      ? clampInt(patch.current_value, 0, nextTarget, existing.current_value)
      : Math.min(existing.current_value, nextTarget);

  if (
    patch.progress_mode !== undefined &&
    patch.progress_mode !== existing.progress_mode &&
    patch.current_value === undefined &&
    nextProgressMode === 'percent'
  ) {
    nextCurrent = Math.min(100, Math.round((existing.current_value / Math.max(1, existing.target_value)) * 100));
  }

  const nextUnit =
    nextProgressMode === 'percent'
      ? '%'
      : patch.unit !== undefined
        ? String(patch.unit).trim().slice(0, 12) || existing.unit
        : existing.unit === '%'
          ? '题'
          : existing.unit;
  const nextStep =
    patch.step !== undefined ? clampInt(patch.step, 1, nextTarget, existing.step) : Math.min(existing.step, nextTarget);
  const nextDailyTarget =
    patch.daily_target !== undefined ? clampInt(patch.daily_target, 0, nextTarget, existing.daily_target) : existing.daily_target;
  const nextDeadline =
    patch.deadline !== undefined
      ? patch.deadline && /^\d{4}-\d{2}-\d{2}$/.test(patch.deadline)
        ? patch.deadline
        : null
      : existing.deadline;
  const nextPinned = patch.pinned !== undefined ? (patch.pinned ? 1 : 0) : existing.pinned;
  const nextAutoDaily =
    patch.auto_daily !== undefined ? (patch.auto_daily ? 1 : 0) : Number(existing.auto_daily || 0);
  const nextSortOrder =
    patch.sort_order !== undefined && Number.isFinite(Number(patch.sort_order))
      ? Number(patch.sort_order)
      : existing.sort_order;

  let nextStatus = patch.status ?? existing.status;
  let completedAt = existing.completed_at;
  if (patch.status === 'archived') {
    nextStatus = 'archived';
  } else if (patch.status === 'completed') {
    nextStatus = 'completed';
    nextCurrent = nextTarget;
    completedAt = existing.completed_at || now;
  } else if (patch.status === 'not_started') {
    nextStatus = 'not_started';
    completedAt = null;
    if (existing.status === 'completed' && patch.current_value === undefined) {
      nextCurrent = 0;
    }
  } else if (patch.status === 'active') {
    nextStatus = 'active';
    completedAt = null;
    if (existing.status === 'completed' && patch.current_value === undefined && nextCurrent >= nextTarget) {
      nextCurrent = Math.max(0, nextTarget - nextStep);
    }
  } else if (existing.status !== 'archived') {
    if (nextCurrent >= nextTarget) {
      nextStatus = 'completed';
      completedAt = existing.completed_at || now;
    } else if (nextCurrent > 0) {
      nextStatus = 'active';
      completedAt = null;
    } else {
      nextStatus = 'not_started';
      completedAt = null;
    }
  }

  const delta = nextCurrent - existing.current_value;

  db.run(
    `UPDATE todo_goals SET
      title = ?,
      category = ?,
      notes = ?,
      duration_text = ?,
      progress_mode = ?,
      current_value = ?,
      target_value = ?,
      unit = ?,
      step = ?,
      daily_target = ?,
      deadline = ?,
      pinned = ?,
      auto_daily = ?,
      status = ?,
      sort_order = ?,
      completed_at = ?,
      updated_at = ?
     WHERE id = ?`,
    [
      nextTitle,
      nextCategory,
      nextNotes,
      nextDurationText,
      nextProgressMode,
      nextCurrent,
      nextTarget,
      nextUnit,
      nextStep,
      nextDailyTarget,
      nextDeadline,
      nextPinned,
      nextAutoDaily,
      nextStatus,
      nextSortOrder,
      completedAt,
      now,
      id,
    ],
    true
  );

  if ((patch.current_value !== undefined || patch.status !== undefined) && delta !== 0) {
    db.run(
      'INSERT INTO todo_goal_logs (goal_id, date, delta, note, created_at) VALUES (?, ?, ?, ?, ?)',
      [id, today, delta, '手动调整进度', now],
      true
    );
  }

  return getGoalById(db, id, todayOverride);
}

export function advanceGoal(
  db: LocalDatabase,
  id: number,
  delta: number,
  note = '',
  todayOverride?: string
) {
  const existing = db.get<RawGoalRow>('SELECT * FROM todo_goals WHERE id = ?', [id]);
  if (!existing) throw new Error(`Goal not found: ${id}`);

  const safeDelta = Number.isFinite(Number(delta)) ? Math.round(Number(delta)) : 0;
  const nextCurrent = Math.max(0, Math.min(existing.target_value, existing.current_value + safeDelta));
  const actualDelta = nextCurrent - existing.current_value;

  const today = todayOverride || formatDate(new Date());
  const now = new Date().toISOString();
  let nextStatus = existing.status;
  let completedAt = existing.completed_at;
  if (existing.status !== 'archived') {
    if (nextCurrent >= existing.target_value) {
      nextStatus = 'completed';
      completedAt = existing.completed_at || now;
    } else if (nextCurrent > 0) {
      nextStatus = 'active';
      completedAt = null;
    } else {
      nextStatus = 'not_started';
      completedAt = null;
    }
  }

  db.run(
    `UPDATE todo_goals SET
      current_value = ?,
      status = ?,
      completed_at = ?,
      updated_at = ?
     WHERE id = ?`,
    [nextCurrent, nextStatus, completedAt, now, id],
    true
  );

  if (actualDelta !== 0) {
    db.run(
      'INSERT INTO todo_goal_logs (goal_id, date, delta, note, created_at) VALUES (?, ?, ?, ?, ?)',
      [id, today, actualDelta, String(note || '').slice(0, 120), now],
      true
    );
  }

  return getGoalById(db, id, todayOverride);
}

export function removeGoal(db: LocalDatabase, id: number): void {
  db.run('UPDATE todos SET goal_id = NULL WHERE goal_id = ?', [id]);
  db.run('DELETE FROM todo_goal_logs WHERE goal_id = ?', [id]);
  db.run('DELETE FROM todo_goals WHERE id = ?', [id], true);
}

export function hydrateTodo(
  db: LocalDatabase,
  row: RawTodoRow,
  preloaded?: {
    subtasks?: RawSubtaskRow[];
    goal?: { title: string; unit: string } | null;
  }
) {
  const subtasks =
    preloaded?.subtasks ??
    db.all<RawSubtaskRow>(
      'SELECT * FROM todo_subtasks WHERE todo_id = ? ORDER BY sort_order ASC, id ASC',
      [row.id]
    );
  let tags: string[] = [];
  try {
    tags = JSON.parse(row.tags_json || '[]');
  } catch {
    tags = [];
  }
  const progress =
    subtasks.length > 0
      ? Math.round((subtasks.filter((s) => Number(s.done) === 1).length / subtasks.length) * 100)
      : row.status === 'done'
        ? 100
        : 0;

  let goalTitle: string | null = null;
  let goalUnit: string | null = null;
  const goalId = row.goal_id !== null && row.goal_id !== undefined ? Number(row.goal_id) : null;
  if (goalId) {
    const g =
      preloaded && 'goal' in preloaded
        ? preloaded.goal
        : db.get<{ title: string; unit: string }>(
            'SELECT title, unit FROM todo_goals WHERE id = ?',
            [goalId]
          );
    if (g) {
      goalTitle = g.title;
      goalUnit = g.unit;
    }
  }

  return {
    id: Number(row.id),
    title: row.title,
    description: row.description,
    category: row.category,
    tags,
    priority: row.priority,
    due_date: row.due_date,
    status: row.status,
    estimated_pomodoros: Number(row.estimated_pomodoros || 1),
    actual_pomodoros: Number(row.actual_pomodoros || 0),
    actual_minutes: Number(row.actual_minutes || 0),
    linked_note_path: row.linked_note_path,
    goal_id: goalId,
    goal_increment: Math.max(1, Number(row.goal_increment || 1)),
    goal_title: goalTitle,
    goal_unit: goalUnit,
    sort_order: Number(row.sort_order || 0),
    completed_at: row.completed_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
    subtasks,
    progress,
  };
}

export function getTodoById(db: LocalDatabase, id: number) {
  const row = db.get<RawTodoRow>('SELECT * FROM todos WHERE id = ?', [id]);
  if (!row) throw new Error(`Todo not found: ${id}`);
  return hydrateTodo(db, row);
}

export function spawnDailyTodoFromGoal(db: LocalDatabase, goalId: number, todayOverride?: string) {
  const goal = getGoalById(db, goalId, todayOverride);
  const inc = goal.daily_target > 0 ? goal.daily_target : goal.step;
  const today = todayOverride || formatDate(new Date());
  const now = new Date().toISOString();
  const minOrder = db.get<{ m: number }>('SELECT COALESCE(MIN(sort_order), 0) AS m FROM todos');
  const title =
    goal.progress_mode === 'percent'
      ? `${goal.title}（+${inc}%）`
      : `${goal.title}（+${inc} ${goal.unit}）`;

  const res = db.run(
    `INSERT INTO todos
     (title, description, category, tags_json, priority, due_date, status, estimated_pomodoros, linked_note_path, goal_id, goal_increment, sort_order, created_at, updated_at)
     VALUES (?, '', ?, '[]', 'medium', ?, 'todo', 1, NULL, ?, ?, ?, ?, ?)`,
    [
      title.slice(0, 200),
      goal.category || '学习',
      today,
      goal.id,
      inc,
      Number(minOrder?.m || 0) - 1,
      now,
      now,
    ],
    true
  );
  db.run('UPDATE todo_goals SET last_auto_date = ? WHERE id = ?', [today, goal.id], true);
  return getTodoById(db, res.lastInsertRowid);
}

export function spawnAllDailyTodos(db: LocalDatabase, todayOverride?: string) {
  return db.transaction(() => {
    const today = todayOverride || formatDate(new Date());
    const activeGoals = db.all<RawGoalRow>(
      `SELECT * FROM todo_goals WHERE status IN ('active', 'not_started') ORDER BY sort_order ASC, id DESC`
    );
    let createdCount = 0;
    let skippedCount = 0;
    for (const g of activeGoals) {
      const exists = db.get<{ id: number }>(
        'SELECT id FROM todos WHERE goal_id = ? AND due_date = ? LIMIT 1',
        [g.id, today]
      );
      if (exists) {
        skippedCount++;
        continue;
      }
      spawnDailyTodoFromGoal(db, Number(g.id), today);
      createdCount++;
    }
    return { createdCount, skippedCount };
  });
}

export function syncAutoDailyTodos(db: LocalDatabase, todayOverride?: string) {
  return db.transaction(() => {
    const today = todayOverride || formatDate(new Date());
    const dueGoals = db.all<RawGoalRow>(
      `SELECT * FROM todo_goals
       WHERE status IN ('active', 'not_started') AND auto_daily = 1 AND (last_auto_date IS NULL OR last_auto_date < ?)
       ORDER BY sort_order ASC, id DESC`,
      [today]
    );
    let createdCount = 0;
    for (const g of dueGoals) {
      const exists = db.get<{ id: number }>(
        'SELECT id FROM todos WHERE goal_id = ? AND due_date = ? LIMIT 1',
        [g.id, today]
      );
      if (exists) {
        db.run('UPDATE todo_goals SET last_auto_date = ? WHERE id = ?', [today, g.id], true);
      } else {
        spawnDailyTodoFromGoal(db, Number(g.id), today);
        createdCount++;
      }
    }
    return { createdCount };
  });
}

export function setAllAutoDaily(db: LocalDatabase, enabled: boolean, todayOverride?: string) {
  return db.transaction(() => {
    const flag = enabled ? 1 : 0;
    db.run(`UPDATE todo_goals SET auto_daily = ? WHERE status IN ('active', 'not_started')`, [flag], true);
    if (enabled) {
      syncAutoDailyTodos(db, todayOverride);
    }
    return listGoals(db, todayOverride);
  });
}

export function clearCompletedTodos(db: LocalDatabase) {
  return db.transaction(() => {
    const row = db.get<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM todos WHERE status = 'done'`);
    const deletedCount = Number(row?.cnt || 0);
    if (deletedCount > 0) {
      // Preserve today's completed count in checkins before deleting completed rows
      preserveTodayCheckinCompletedTodos(db);
      db.run(`DELETE FROM todos WHERE status = 'done'`, [], true);
    }
    return { deletedCount };
  });
}

function countTodayCompletedTodos(db: LocalDatabase, today: string): number {
  const doneRows = db.all<{ completed_at: string }>(
    `SELECT completed_at FROM todos WHERE status = 'done' AND completed_at IS NOT NULL`
  );
  let count = 0;
  for (const r of doneRows) {
    if (isoToLocalDate(r.completed_at) === today) count++;
  }
  return count;
}

function preserveTodayCheckinCompletedTodos(db: LocalDatabase): void {
  const today = formatDate(new Date());
  const count = countTodayCompletedTodos(db, today);
  if (count > 0) {
    db.run(
      'UPDATE checkins SET completed_todos = MAX(completed_todos, ?) WHERE date = ?',
      [count, today]
    );
  }
}

function syncTodayCheckinCompletedTodos(db: LocalDatabase): void {
  const today = formatDate(new Date());
  const count = countTodayCompletedTodos(db, today);
  db.run('UPDATE checkins SET completed_todos = ? WHERE date = ?', [count, today]);
}

export function updateTodo(
  db: LocalDatabase,
  id: number,
  patch: Record<string, unknown>,
  todayOverride?: string
) {
  const existing = db.get<RawTodoRow>('SELECT * FROM todos WHERE id = ?', [id]);
  if (!existing) throw new Error(`Todo not found: ${id}`);

  const now = new Date().toISOString();
  const status = (patch.status as 'todo' | 'done' | undefined) ?? existing.status;
  let completedAt = existing.completed_at;
  if (patch.status !== undefined) {
    completedAt = status === 'done' ? existing.completed_at || now : null;
  }

  const nextTitle =
    patch.title !== undefined ? String(patch.title).trim() || existing.title : existing.title;
  const nextEst =
    patch.estimated_pomodoros !== undefined
      ? clampEstimatedPomodoros(patch.estimated_pomodoros, existing.estimated_pomodoros)
      : existing.estimated_pomodoros;

  const nextGoalId =
    patch.goal_id !== undefined
      ? patch.goal_id === null || patch.goal_id === '' || Number(patch.goal_id) <= 0
        ? null
        : Number(patch.goal_id)
      : existing.goal_id !== null && existing.goal_id !== undefined
        ? Number(existing.goal_id)
        : null;

  const nextGoalIncrement =
    patch.goal_increment !== undefined
      ? clampInt(patch.goal_increment, 1, 9999, Number(existing.goal_increment || 1))
      : Math.max(1, Number(existing.goal_increment || 1));

  db.run(
    `UPDATE todos SET
      title = ?,
      description = ?,
      category = ?,
      tags_json = ?,
      priority = ?,
      due_date = ?,
      status = ?,
      estimated_pomodoros = ?,
      linked_note_path = ?,
      goal_id = ?,
      goal_increment = ?,
      sort_order = ?,
      completed_at = ?,
      updated_at = ?
     WHERE id = ?`,
    [
      nextTitle.slice(0, 200),
      patch.description !== undefined ? String(patch.description) : existing.description,
      patch.category !== undefined ? String(patch.category).trim() || '学习' : existing.category,
      patch.tags !== undefined ? JSON.stringify(patch.tags) : existing.tags_json,
      patch.priority !== undefined ? String(patch.priority) : existing.priority,
      patch.due_date !== undefined ? (patch.due_date as string | null) : existing.due_date,
      status,
      nextEst,
      patch.linked_note_path !== undefined
        ? (patch.linked_note_path as string | null)
        : existing.linked_note_path,
      nextGoalId,
      nextGoalIncrement,
      patch.sort_order !== undefined && Number.isFinite(Number(patch.sort_order))
        ? Number(patch.sort_order)
        : existing.sort_order,
      completedAt,
      now,
      id,
    ],
    true
  );

  // Bidirectional status ↔ long-term goal sync
  const prevGoalId =
    existing.goal_id !== null && existing.goal_id !== undefined ? Number(existing.goal_id) : null;
  const prevGoalInc = Math.max(1, Number(existing.goal_increment || 1));

  if (patch.status !== undefined && existing.status !== status) {
    if (existing.status === 'todo' && status === 'done' && nextGoalId) {
      const goalExists = db.get<{ id: number }>('SELECT id FROM todo_goals WHERE id = ?', [nextGoalId]);
      if (goalExists) {
        advanceGoal(db, nextGoalId, nextGoalIncrement, `完成待办：${nextTitle}`, todayOverride);
      }
    } else if (existing.status === 'done' && status === 'todo' && prevGoalId) {
      const goalExists = db.get<{ id: number }>('SELECT id FROM todo_goals WHERE id = ?', [prevGoalId]);
      if (goalExists) {
        advanceGoal(db, prevGoalId, -prevGoalInc, `撤回待办：${existing.title}`, todayOverride);
      }
    }
  } else if (existing.status === 'done' && status === 'done') {
    if (prevGoalId !== nextGoalId) {
      if (prevGoalId) {
        const oldGoalExists = db.get<{ id: number }>('SELECT id FROM todo_goals WHERE id = ?', [prevGoalId]);
        if (oldGoalExists) {
          advanceGoal(db, prevGoalId, -prevGoalInc, `解除关联待办：${existing.title}`, todayOverride);
        }
      }
      if (nextGoalId) {
        const newGoalExists = db.get<{ id: number }>('SELECT id FROM todo_goals WHERE id = ?', [nextGoalId]);
        if (newGoalExists) {
          advanceGoal(db, nextGoalId, nextGoalIncrement, `关联已完成待办：${nextTitle}`, todayOverride);
        }
      }
    } else if (nextGoalId && prevGoalInc !== nextGoalIncrement) {
      const goalExists = db.get<{ id: number }>('SELECT id FROM todo_goals WHERE id = ?', [nextGoalId]);
      if (goalExists) {
        advanceGoal(
          db,
          nextGoalId,
          nextGoalIncrement - prevGoalInc,
          `调整已完成待办步长：${nextTitle}`,
          todayOverride
        );
      }
    }
  }

  if (patch.status !== undefined) {
    syncTodayCheckinCompletedTodos(db);
    db.persistNow();
  }
  return getTodoById(db, id);
}

export function computeTodoStats(db: LocalDatabase, days = 14, todayOverride?: string) {
  const all = db.all<RawTodoRow>('SELECT * FROM todos');
  const today = todayOverride || formatDate(new Date());

  // Monday of current week
  const [ty, tm, td] = today.split('-').map(Number);
  const now = new Date(ty, tm - 1, td);
  const dow = now.getDay() === 0 ? 7 : now.getDay();
  const weekStartDt = new Date(now);
  weekStartDt.setDate(now.getDate() - (dow - 1));
  const weekStart = formatDate(weekStartDt);
  const weekEnd = addDays(weekStart, 6);
  const monthPrefix = today.slice(0, 7);

  const calcRate = (done: number, total: number) => (total === 0 ? 0 : Math.round((done / total) * 100));

  // Today scope: due today OR completed today OR created today with no due date
  const todayItems = all.filter((t) => {
    const compDate = isoToLocalDate(t.completed_at);
    const createdDate = isoToLocalDate(t.created_at);
    return t.due_date === today || compDate === today || (!t.due_date && createdDate === today);
  });
  const todayDone = todayItems.filter((t) => t.status === 'done').length;

  const weekItems = all.filter((t) => {
    const dueInWeek = t.due_date && t.due_date >= weekStart && t.due_date <= weekEnd;
    const compDate = isoToLocalDate(t.completed_at);
    const createdDate = isoToLocalDate(t.created_at);
    const compInWeek = compDate && compDate >= weekStart;
    const createdInWeek = createdDate && createdDate >= weekStart;
    return Boolean(dueInWeek || compInWeek || createdInWeek);
  });
  const weekDone = weekItems.filter((t) => t.status === 'done').length;

  const monthItems = all.filter((t) => {
    const compDate = isoToLocalDate(t.completed_at);
    const createdDate = isoToLocalDate(t.created_at);
    return (
      (t.due_date && t.due_date.startsWith(monthPrefix)) ||
      (compDate && compDate.startsWith(monthPrefix)) ||
      (createdDate && createdDate.startsWith(monthPrefix))
    );
  });
  const monthDone = monthItems.filter((t) => t.status === 'done').length;

  const overallDone = all.filter((t) => t.status === 'done').length;
  const overdue = all.filter((t) => t.status === 'todo' && t.due_date && t.due_date < today).length;

  // Daily trend (single GROUP BY query eliminates N+1 per day)
  const startDay = addDays(today, -(days - 1));
  const focusRows = db.all<{ date: string; secs: number }>(
    `SELECT date, COALESCE(SUM(duration_seconds), 0) AS secs
     FROM pomodoro_sessions
     WHERE date >= ? AND date <= ? AND mode IN ('focus', 'stopwatch')
     GROUP BY date`,
    [startDay, today]
  );
  const focusSecsByDay = new Map<string, number>();
  for (const r of focusRows) {
    focusSecsByDay.set(r.date, Number(r.secs || 0));
  }

  const dailyTrend = [];
  for (let i = days - 1; i >= 0; i--) {
    const dStr = addDays(today, -i);
    const created = all.filter((t) => isoToLocalDate(t.created_at) === dStr).length;
    const completed = all.filter((t) => isoToLocalDate(t.completed_at) === dStr).length;
    dailyTrend.push({
      date: dStr,
      label: dStr.slice(5),
      created,
      completed,
      focusMinutes: Math.round((focusSecsByDay.get(dStr) || 0) / 60),
    });
  }

  // By category
  const catMap = new Map<string, { total: number; done: number }>();
  for (const t of all) {
    const cat = t.category || '默认';
    const cur = catMap.get(cat) || { total: 0, done: 0 };
    cur.total++;
    if (t.status === 'done') cur.done++;
    catMap.set(cat, cur);
  }
  const byCategory = Array.from(catMap.entries()).map(([category, v]) => ({
    category,
    total: v.total,
    done: v.done,
    rate: calcRate(v.done, v.total),
  }));

  // By priority
  const byPriority = (['high', 'medium', 'low'] as const).map((priority) => {
    const list = all.filter((t) => t.priority === priority);
    return {
      priority,
      total: list.length,
      done: list.filter((t) => t.status === 'done').length,
    };
  });

  // Long-term goals summary
  const allGoals = listGoals(db, today).filter((g) => g.status !== 'archived');
  const activeGoals = allGoals.filter(
    (g) => g.status === 'active' || g.status === 'not_started'
  ).length;
  const completedGoals = allGoals.filter((g) => g.status === 'completed').length;
  const avgProgress =
    allGoals.length > 0
      ? Math.round(allGoals.reduce((sum, g) => sum + g.progress, 0) / allGoals.length)
      : 0;
  const todayLogsRow = db.get<{ cnt: number }>(
    'SELECT COUNT(*) AS cnt FROM todo_goal_logs WHERE date = ? AND delta > 0',
    [today]
  );

  return {
    today: { total: todayItems.length, done: todayDone, rate: calcRate(todayDone, todayItems.length) },
    week: { total: weekItems.length, done: weekDone, rate: calcRate(weekDone, weekItems.length) },
    month: { total: monthItems.length, done: monthDone, rate: calcRate(monthDone, monthItems.length) },
    overall: { total: all.length, done: overallDone, rate: calcRate(overallDone, all.length), overdue },
    dailyTrend,
    byCategory,
    byPriority,
    goals: {
      total: allGoals.length,
      active: activeGoals,
      completed: completedGoals,
      avgProgress,
      todayLogsCount: Number(todayLogsRow?.cnt || 0),
      items: allGoals.map((g) => ({
        id: g.id,
        title: g.title,
        category: g.category,
        current_value: g.current_value,
        target_value: g.target_value,
        unit: g.unit,
        progress: g.progress,
        today_delta: g.today_delta,
        recent_7d_delta: g.recent_7d_delta,
        status: g.status,
      })),
    },
  };
}

export function registerTodoIpc(): void {
  ipcMain.handle('todo:list', () => {
    const db = getDb();
    const rows = db.all<RawTodoRow>(
      `SELECT * FROM todos ORDER BY CASE WHEN status = 'todo' THEN 0 ELSE 1 END, sort_order ASC, id DESC`
    );
    const allSubs = db.all<RawSubtaskRow>(
      'SELECT * FROM todo_subtasks ORDER BY todo_id ASC, sort_order ASC, id ASC'
    );
    const subsByTodo = new Map<number, RawSubtaskRow[]>();
    for (const s of allSubs) {
      const tid = Number(s.todo_id);
      let arr = subsByTodo.get(tid);
      if (!arr) {
        arr = [];
        subsByTodo.set(tid, arr);
      }
      arr.push(s);
    }
    const allGoals = db.all<{ id: number; title: string; unit: string }>(
      'SELECT id, title, unit FROM todo_goals'
    );
    const goalById = new Map<number, { title: string; unit: string }>();
    for (const g of allGoals) {
      goalById.set(Number(g.id), { title: g.title, unit: g.unit });
    }
    return rows.map((r) => {
      const tid = Number(r.id);
      const gid = r.goal_id !== null && r.goal_id !== undefined ? Number(r.goal_id) : null;
      return hydrateTodo(db, r, {
        subtasks: subsByTodo.get(tid) || [],
        goal: gid ? goalById.get(gid) || null : null,
      });
    });
  });

  ipcMain.handle(
    'todo:create',
    (
      _e,
      payload: {
        title: string;
        description?: string;
        category?: string;
        tags?: string[];
        priority?: 'high' | 'medium' | 'low';
        due_date?: string | null;
        estimated_pomodoros?: number;
        linked_note_path?: string | null;
        goal_id?: number | null;
        goal_increment?: number;
        subtasks?: string[];
        status?: 'todo' | 'done';
        completed_at?: string | null;
        actual_pomodoros?: number;
        actual_minutes?: number;
        subtasks_with_state?: Array<{ title: string; done: boolean }>;
        skipGoalSync?: boolean;
      }
    ) => {
      const db = getDb();
      const title = String(payload.title || '').trim();
      if (!title) {
        throw new Error('待办标题不能为空');
      }
      const now = new Date().toISOString();
      const minOrder = db.get<{ m: number }>('SELECT COALESCE(MIN(sort_order), 0) AS m FROM todos');
      const goalId =
        payload.goal_id !== undefined && payload.goal_id !== null && Number(payload.goal_id) > 0
          ? Number(payload.goal_id)
          : null;
      const goalIncrement = clampInt(payload.goal_increment ?? 1, 1, 9999, 1);
      const initialStatus: 'todo' | 'done' = payload.status === 'done' ? 'done' : 'todo';
      const initialCompletedAt =
        initialStatus === 'done' ? payload.completed_at || now : null;
      const initialActualPomodoros = Math.max(0, Math.round(Number(payload.actual_pomodoros || 0)));
      const initialActualMinutes = Math.max(0, Math.round(Number(payload.actual_minutes || 0)));

      const res = db.run(
        `INSERT INTO todos
         (title, description, category, tags_json, priority, due_date, status, estimated_pomodoros, actual_pomodoros, actual_minutes, linked_note_path, goal_id, goal_increment, sort_order, completed_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          title.slice(0, 200),
          payload.description || '',
          (payload.category || '学习').trim() || '学习',
          JSON.stringify(payload.tags || []),
          payload.priority || 'medium',
          payload.due_date === undefined ? formatDate(new Date()) : payload.due_date,
          initialStatus,
          clampEstimatedPomodoros(payload.estimated_pomodoros, 1),
          initialActualPomodoros,
          initialActualMinutes,
          payload.linked_note_path ?? null,
          goalId,
          goalIncrement,
          Number(minOrder?.m || 0) - 1,
          initialCompletedAt,
          now,
          now,
        ],
        true
      );
      if (Array.isArray(payload.subtasks_with_state) && payload.subtasks_with_state.length > 0) {
        payload.subtasks_with_state
          .map((s) => ({ title: String(s.title || '').trim(), done: Boolean(s.done) }))
          .filter((s) => s.title)
          .forEach((s, idx) => {
            db.run(
              'INSERT INTO todo_subtasks (todo_id, title, done, sort_order, created_at) VALUES (?, ?, ?, ?, ?)',
              [res.lastInsertRowid, s.title, s.done ? 1 : 0, idx, now]
            );
          });
        db.persistNow();
      } else if (Array.isArray(payload.subtasks)) {
        payload.subtasks
          .map((s) => s.trim())
          .filter(Boolean)
          .forEach((s, idx) => {
            db.run(
              'INSERT INTO todo_subtasks (todo_id, title, done, sort_order, created_at) VALUES (?, ?, 0, ?, ?)',
              [res.lastInsertRowid, s, idx, now]
            );
          });
        db.persistNow();
      }
      if (initialStatus === 'done' && goalId && !payload.skipGoalSync) {
        const goalExists = db.get<{ id: number }>('SELECT id FROM todo_goals WHERE id = ?', [goalId]);
        if (goalExists) {
          advanceGoal(db, goalId, goalIncrement, `完成待办：${title.slice(0, 200)}`);
        }
      }
      if (initialStatus === 'done') {
        syncTodayCheckinCompletedTodos(db);
        db.persistNow();
      }
      return getTodoById(db, res.lastInsertRowid);
    }
  );

  ipcMain.handle('todo:update', (_e, id: number, patch: Record<string, unknown>) => {
    return updateTodo(getDb(), id, patch);
  });

  ipcMain.handle('todo:remove', (_e, id: number) => {
    const db = getDb();
    db.transaction(() => {
      db.run('DELETE FROM todo_subtasks WHERE todo_id = ?', [id]);
      db.run('DELETE FROM todos WHERE id = ?', [id], true);
      syncTodayCheckinCompletedTodos(db);
    });
  });

  ipcMain.handle('todo:clearCompleted', () => clearCompletedTodos(getDb()));

  ipcMain.handle('todo:addSubtask', (_e, todoId: number, title: string) => {
    const clean = String(title || '').trim();
    if (!clean) throw new Error('子任务标题不能为空');
    const db = getDb();
    getTodoById(db, todoId);
    const maxRow = db.get<{ m: number }>(
      'SELECT COALESCE(MAX(sort_order), -1) AS m FROM todo_subtasks WHERE todo_id = ?',
      [todoId]
    );
    db.run(
      'INSERT INTO todo_subtasks (todo_id, title, done, sort_order, created_at) VALUES (?, ?, 0, ?, ?)',
      [todoId, clean.slice(0, 200), Number(maxRow?.m ?? -1) + 1, new Date().toISOString()],
      true
    );
    db.run('UPDATE todos SET updated_at = ? WHERE id = ?', [new Date().toISOString(), todoId], true);
    return getTodoById(db, todoId);
  });

  ipcMain.handle('todo:toggleSubtask', (_e, subtaskId: number, done: boolean) => {
    const db = getDb();
    const sub = db.get<RawSubtaskRow>('SELECT * FROM todo_subtasks WHERE id = ?', [subtaskId]);
    if (!sub) throw new Error(`Subtask not found: ${subtaskId}`);
    db.run('UPDATE todo_subtasks SET done = ? WHERE id = ?', [done ? 1 : 0, subtaskId], true);
    db.run('UPDATE todos SET updated_at = ? WHERE id = ?', [new Date().toISOString(), sub.todo_id], true);
    return getTodoById(db, sub.todo_id);
  });

  ipcMain.handle('todo:updateSubtaskTitle', (_e, subtaskId: number, title: string) => {
    const clean = String(title || '').trim();
    if (!clean) throw new Error('子任务标题不能为空');
    const db = getDb();
    const sub = db.get<RawSubtaskRow>('SELECT * FROM todo_subtasks WHERE id = ?', [subtaskId]);
    if (!sub) throw new Error(`Subtask not found: ${subtaskId}`);
    db.run('UPDATE todo_subtasks SET title = ? WHERE id = ?', [clean.slice(0, 200), subtaskId], true);
    return getTodoById(db, sub.todo_id);
  });

  ipcMain.handle('todo:deleteSubtask', (_e, subtaskId: number) => {
    const db = getDb();
    const sub = db.get<RawSubtaskRow>('SELECT * FROM todo_subtasks WHERE id = ?', [subtaskId]);
    if (!sub) throw new Error(`Subtask not found: ${subtaskId}`);
    db.run('DELETE FROM todo_subtasks WHERE id = ?', [subtaskId], true);
    return getTodoById(db, sub.todo_id);
  });

  ipcMain.handle('todo:getStats', (_e, days?: number) => {
    return computeTodoStats(getDb(), Math.max(7, Math.min(90, days || 14)));
  });

  ipcMain.handle('todo:listGoals', () => listGoals(getDb()));

  ipcMain.handle('todo:listGoalLogs', (_e, goalId: number) => listGoalLogs(getDb(), goalId));

  ipcMain.handle(
    'todo:createGoal',
    (
      _e,
      payload: {
        title: string;
        category?: string;
        notes?: string;
        duration_text?: string;
        progress_mode?: 'percent' | 'count';
        status?: 'not_started' | 'active' | 'completed';
        current_value?: number;
        target_value: number;
        unit?: string;
        step?: number;
        daily_target?: number;
        deadline?: string | null;
        pinned?: boolean | number;
        auto_daily?: boolean | number;
      }
    ) => createGoal(getDb(), payload)
  );

  ipcMain.handle('todo:updateGoal', (_e, id: number, patch: Record<string, unknown>) =>
    updateGoal(getDb(), id, patch)
  );

  ipcMain.handle('todo:advanceGoal', (_e, id: number, delta: number, note?: string) =>
    advanceGoal(getDb(), id, delta, note)
  );

  ipcMain.handle('todo:removeGoal', (_e, id: number) => {
    removeGoal(getDb(), id);
  });

  ipcMain.handle('todo:spawnDailyTodo', (_e, goalId: number) =>
    spawnDailyTodoFromGoal(getDb(), goalId)
  );

  ipcMain.handle('todo:spawnAllDailyTodos', () => spawnAllDailyTodos(getDb()));

  ipcMain.handle('todo:syncAutoDailyTodos', () => syncAutoDailyTodos(getDb()));

  ipcMain.handle('todo:setAllAutoDaily', (_e, enabled: boolean) =>
    setAllAutoDaily(getDb(), Boolean(enabled))
  );
}
