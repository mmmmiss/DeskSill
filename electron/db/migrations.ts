export interface Migration {
  version: number;
  name: string;
  sql: string;
}

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'initial_schema',
    sql: `
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS checkins (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        date TEXT NOT NULL UNIQUE,
        mood TEXT NOT NULL DEFAULT 'good',
        note TEXT NOT NULL DEFAULT '',
        focus_minutes INTEGER NOT NULL DEFAULT 0,
        completed_todos INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS todos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL DEFAULT '学习',
        tags_json TEXT NOT NULL DEFAULT '[]',
        priority TEXT NOT NULL DEFAULT 'medium',
        due_date TEXT,
        status TEXT NOT NULL DEFAULT 'todo',
        estimated_pomodoros INTEGER NOT NULL DEFAULT 1,
        actual_pomodoros INTEGER NOT NULL DEFAULT 0,
        actual_minutes INTEGER NOT NULL DEFAULT 0,
        linked_note_path TEXT,
        sort_order INTEGER NOT NULL DEFAULT 0,
        completed_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS todo_subtasks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        todo_id INTEGER NOT NULL,
        title TEXT NOT NULL,
        done INTEGER NOT NULL DEFAULT 0,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        FOREIGN KEY (todo_id) REFERENCES todos(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS pomodoro_sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        todo_id INTEGER,
        topic TEXT NOT NULL DEFAULT '自由专注',
        mode TEXT NOT NULL DEFAULT 'focus',
        duration_seconds INTEGER NOT NULL DEFAULT 0,
        started_at TEXT NOT NULL,
        ended_at TEXT NOT NULL,
        date TEXT NOT NULL,
        completed INTEGER NOT NULL DEFAULT 1
      );

      CREATE TABLE IF NOT EXISTS notes_index (
        path TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        folder TEXT NOT NULL DEFAULT '',
        tags_json TEXT NOT NULL DEFAULT '[]',
        pinned INTEGER NOT NULL DEFAULT 0,
        excerpt TEXT NOT NULL DEFAULT '',
        word_count INTEGER NOT NULL DEFAULT 0,
        links_json TEXT NOT NULL DEFAULT '[]',
        updated_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS diagrams_index (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL,
        title TEXT NOT NULL,
        path TEXT NOT NULL,
        tags_json TEXT NOT NULL DEFAULT '[]',
        item_count INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_checkins_date ON checkins(date);
      CREATE INDEX IF NOT EXISTS idx_todos_status ON todos(status);
      CREATE INDEX IF NOT EXISTS idx_todos_due ON todos(due_date);
      CREATE INDEX IF NOT EXISTS idx_subtasks_todo ON todo_subtasks(todo_id);
      CREATE INDEX IF NOT EXISTS idx_pomodoro_date ON pomodoro_sessions(date);
      CREATE INDEX IF NOT EXISTS idx_pomodoro_todo ON pomodoro_sessions(todo_id);
      CREATE INDEX IF NOT EXISTS idx_notes_folder ON notes_index(folder);
      CREATE INDEX IF NOT EXISTS idx_diagrams_kind ON diagrams_index(kind);
    `,
  },
  {
    version: 2,
    name: 'plugin_kv_storage',
    sql: `
      CREATE TABLE IF NOT EXISTS plugin_kv (
        plugin_id TEXT NOT NULL,
        key TEXT NOT NULL,
        value_json TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (plugin_id, key)
      );
      CREATE INDEX IF NOT EXISTS idx_plugin_kv_plugin ON plugin_kv(plugin_id);
    `,
  },
  {
    version: 3,
    name: 'todo_long_term_goals',
    sql: `
      CREATE TABLE IF NOT EXISTS todo_goals (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT '学习',
        current_value INTEGER NOT NULL DEFAULT 0,
        target_value INTEGER NOT NULL DEFAULT 100,
        unit TEXT NOT NULL DEFAULT '题',
        step INTEGER NOT NULL DEFAULT 1,
        daily_target INTEGER NOT NULL DEFAULT 0,
        deadline TEXT,
        pinned INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'active',
        sort_order INTEGER NOT NULL DEFAULT 0,
        completed_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS todo_goal_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        goal_id INTEGER NOT NULL,
        date TEXT NOT NULL,
        delta INTEGER NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        FOREIGN KEY (goal_id) REFERENCES todo_goals(id) ON DELETE CASCADE
      );

      ALTER TABLE todos ADD COLUMN goal_id INTEGER;
      ALTER TABLE todos ADD COLUMN goal_increment INTEGER NOT NULL DEFAULT 1;

      CREATE INDEX IF NOT EXISTS idx_todo_goals_status ON todo_goals(status);
      CREATE INDEX IF NOT EXISTS idx_todo_goals_pinned ON todo_goals(pinned);
      CREATE INDEX IF NOT EXISTS idx_todo_goal_logs_goal_date ON todo_goal_logs(goal_id, date);
      CREATE INDEX IF NOT EXISTS idx_todos_goal ON todos(goal_id);
    `,
  },
  {
    version: 4,
    name: 'todo_goal_auto_daily',
    sql: `
      ALTER TABLE todo_goals ADD COLUMN auto_daily INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE todo_goals ADD COLUMN last_auto_date TEXT;
    `,
  },
  {
    version: 5,
    name: 'todo_goal_plans_v2',
    sql: `
      ALTER TABLE todo_goals ADD COLUMN notes TEXT NOT NULL DEFAULT '';
      ALTER TABLE todo_goals ADD COLUMN duration_text TEXT NOT NULL DEFAULT '';
      ALTER TABLE todo_goals ADD COLUMN progress_mode TEXT NOT NULL DEFAULT 'count';
      UPDATE todo_goals SET status = 'not_started' WHERE status = 'active' AND current_value = 0;
    `,
  },
  {
    version: 6,
    name: 'diagrams_index_composite_pk',
    sql: `
      CREATE TABLE IF NOT EXISTS diagrams_index_new (
        id TEXT NOT NULL,
        kind TEXT NOT NULL,
        title TEXT NOT NULL,
        path TEXT NOT NULL,
        tags_json TEXT NOT NULL DEFAULT '[]',
        item_count INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (kind, id)
      );
      INSERT OR REPLACE INTO diagrams_index_new (id, kind, title, path, tags_json, item_count, updated_at, created_at)
      SELECT id, kind, title, path, tags_json, item_count, updated_at, created_at FROM diagrams_index;
      DROP TABLE diagrams_index;
      ALTER TABLE diagrams_index_new RENAME TO diagrams_index;
      CREATE INDEX IF NOT EXISTS idx_diagrams_kind ON diagrams_index(kind);
    `,
  },
];
