import { ipcMain } from 'electron';
import { getDb, type LocalDatabase } from '../db/database';

function formatDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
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

export function hydrateTodo(db: LocalDatabase, row: RawTodoRow) {
  const subtasks = db.all<RawSubtaskRow>(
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

export function computeTodoStats(db: LocalDatabase, days = 14) {
  const all = db.all<RawTodoRow>('SELECT * FROM todos');
  const today = formatDate(new Date());

  // Monday of current week
  const now = new Date();
  const dow = now.getDay() === 0 ? 7 : now.getDay();
  const weekStartDt = new Date(now);
  weekStartDt.setDate(now.getDate() - (dow - 1));
  const weekStart = formatDate(weekStartDt);
  const monthPrefix = today.slice(0, 7);

  const calcRate = (done: number, total: number) => (total === 0 ? 0 : Math.round((done / total) * 100));

  // Today scope: due today OR completed today OR created today with no due date
  const todayItems = all.filter(
    (t) =>
      t.due_date === today ||
      (t.completed_at && t.completed_at.slice(0, 10) === today) ||
      (!t.due_date && t.created_at.slice(0, 10) === today)
  );
  const todayDone = todayItems.filter((t) => t.status === 'done').length;

  const weekItems = all.filter((t) => {
    const dueInWeek = t.due_date && t.due_date >= weekStart && t.due_date <= today;
    const compInWeek = t.completed_at && t.completed_at.slice(0, 10) >= weekStart;
    const createdInWeek = t.created_at.slice(0, 10) >= weekStart;
    return Boolean(dueInWeek || compInWeek || createdInWeek);
  });
  const weekDone = weekItems.filter((t) => t.status === 'done').length;

  const monthItems = all.filter((t) => {
    return (
      (t.due_date && t.due_date.startsWith(monthPrefix)) ||
      (t.completed_at && t.completed_at.startsWith(monthPrefix)) ||
      t.created_at.startsWith(monthPrefix)
    );
  });
  const monthDone = monthItems.filter((t) => t.status === 'done').length;

  const overallDone = all.filter((t) => t.status === 'done').length;
  const overdue = all.filter((t) => t.status === 'todo' && t.due_date && t.due_date < today).length;

  // Daily trend
  const dailyTrend = [];
  for (let i = days - 1; i >= 0; i--) {
    const dt = new Date();
    dt.setDate(dt.getDate() - i);
    const dStr = formatDate(dt);
    const created = all.filter((t) => t.created_at.slice(0, 10) === dStr).length;
    const completed = all.filter((t) => t.completed_at && t.completed_at.slice(0, 10) === dStr).length;
    const fRow = db.get<{ secs: number }>(
      `SELECT COALESCE(SUM(duration_seconds), 0) AS secs
       FROM pomodoro_sessions WHERE date = ? AND mode IN ('focus', 'stopwatch')`,
      [dStr]
    );
    dailyTrend.push({
      date: dStr,
      label: dStr.slice(5),
      created,
      completed,
      focusMinutes: Math.round(Number(fRow?.secs || 0) / 60),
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

  return {
    today: { total: todayItems.length, done: todayDone, rate: calcRate(todayDone, todayItems.length) },
    week: { total: weekItems.length, done: weekDone, rate: calcRate(weekDone, weekItems.length) },
    month: { total: monthItems.length, done: monthDone, rate: calcRate(monthDone, monthItems.length) },
    overall: { total: all.length, done: overallDone, rate: calcRate(overallDone, all.length), overdue },
    dailyTrend,
    byCategory,
    byPriority,
  };
}

function clampEstimatedPomodoros(val: unknown, fallback = 1): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(1, Math.min(99, Math.round(n)));
}

function syncTodayCheckinCompletedTodos(db: LocalDatabase): void {
  const today = formatDate(new Date());
  const cntRow = db.get<{ cnt: number }>(
    `SELECT COUNT(*) AS cnt FROM todos WHERE status = 'done' AND substr(completed_at, 1, 10) = ?`,
    [today]
  );
  db.run('UPDATE checkins SET completed_todos = ? WHERE date = ?', [Number(cntRow?.cnt || 0), today]);
}

export function registerTodoIpc(): void {
  ipcMain.handle('todo:list', () => {
    const db = getDb();
    const rows = db.all<RawTodoRow>(
      `SELECT * FROM todos ORDER BY CASE WHEN status = 'todo' THEN 0 ELSE 1 END, sort_order ASC, id DESC`
    );
    return rows.map((r) => hydrateTodo(db, r));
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
        subtasks?: string[];
      }
    ) => {
      const db = getDb();
      const title = String(payload.title || '').trim();
      if (!title) {
        throw new Error('待办标题不能为空');
      }
      const now = new Date().toISOString();
      const minOrder = db.get<{ m: number }>('SELECT COALESCE(MIN(sort_order), 0) AS m FROM todos');
      const res = db.run(
        `INSERT INTO todos
         (title, description, category, tags_json, priority, due_date, status, estimated_pomodoros, linked_note_path, sort_order, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'todo', ?, ?, ?, ?, ?)`,
        [
          title.slice(0, 200),
          payload.description || '',
          (payload.category || '学习').trim() || '学习',
          JSON.stringify(payload.tags || []),
          payload.priority || 'medium',
          payload.due_date ?? formatDate(new Date()),
          clampEstimatedPomodoros(payload.estimated_pomodoros, 1),
          payload.linked_note_path ?? null,
          Number(minOrder?.m || 0) - 1,
          now,
          now,
        ],
        true
      );
      if (Array.isArray(payload.subtasks)) {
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
      return getTodoById(db, res.lastInsertRowid);
    }
  );

  ipcMain.handle(
    'todo:update',
    (_e, id: number, patch: Record<string, unknown>) => {
      const db = getDb();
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
          patch.sort_order !== undefined && Number.isFinite(Number(patch.sort_order))
            ? Number(patch.sort_order)
            : existing.sort_order,
          completedAt,
          now,
          id,
        ],
        true
      );
      if (patch.status !== undefined) {
        syncTodayCheckinCompletedTodos(db);
        db.persistNow();
      }
      return getTodoById(db, id);
    }
  );

  ipcMain.handle('todo:remove', (_e, id: number) => {
    const db = getDb();
    db.run('DELETE FROM todo_subtasks WHERE todo_id = ?', [id]);
    db.run('DELETE FROM todos WHERE id = ?', [id], true);
    syncTodayCheckinCompletedTodos(db);
    db.persistNow();
  });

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
}
