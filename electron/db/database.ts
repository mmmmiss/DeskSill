import fs from 'node:fs';
import path from 'node:path';
import initSqlJs, { type Database, type SqlValue } from 'sql.js';
import { MIGRATIONS } from './migrations';

export type SqlRow = Record<string, SqlValue>;

let cachedSqlJs: Awaited<ReturnType<typeof initSqlJs>> | null = null;

function resolveSqlWasmBinary(): Buffer {
  const candidates: string[] = [];
  try {
    candidates.push(require.resolve('sql.js/dist/sql-wasm.wasm'));
  } catch {
    // ignore
  }
  const appPath = process.resourcesPath
    ? path.join(process.resourcesPath, 'app.asar.unpacked', 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm')
    : '';
  if (appPath) candidates.push(appPath);
  candidates.push(path.join(process.cwd(), 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm'));

  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) {
      return fs.readFileSync(candidate);
    }
  }
  throw new Error(`Could not locate sql-wasm.wasm. Tried: ${candidates.join(', ')}`);
}

async function getSqlJs() {
  if (!cachedSqlJs) {
    const wasmBinary = resolveSqlWasmBinary();
    const arrayBuffer = wasmBinary.buffer.slice(
      wasmBinary.byteOffset,
      wasmBinary.byteOffset + wasmBinary.byteLength
    ) as ArrayBuffer;
    cachedSqlJs = await initSqlJs({ wasmBinary: arrayBuffer });
  }
  return cachedSqlJs;
}

export class LocalDatabase {
  private db: Database;
  private filePath: string | null;
  private persistTimer: NodeJS.Timeout | null = null;
  private dirty = false;

  private constructor(db: Database, filePath: string | null) {
    this.db = db;
    this.filePath = filePath;
    this.db.run('PRAGMA foreign_keys = ON;');
    this.runMigrations();
  }

  static async open(filePath: string): Promise<LocalDatabase> {
    const SQL = await getSqlJs();
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    let db: Database;
    if (fs.existsSync(filePath)) {
      const data = fs.readFileSync(filePath);
      db = new SQL.Database(data);
    } else {
      db = new SQL.Database();
    }
    const instance = new LocalDatabase(db, filePath);
    instance.persistNow();
    return instance;
  }

  static async openMemory(): Promise<LocalDatabase> {
    const SQL = await getSqlJs();
    const db = new SQL.Database();
    return new LocalDatabase(db, null);
  }

  private runMigrations(): void {
    this.db.run(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL
      );
    `);

    const appliedRows = this.all<{ version: number }>('SELECT version FROM schema_migrations');
    const applied = new Set(appliedRows.map((r) => Number(r.version)));

    for (const migration of MIGRATIONS) {
      if (!applied.has(migration.version)) {
        this.db.run(migration.sql);
        this.db.run(
          'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
          [migration.version, migration.name, new Date().toISOString()]
        );
        this.dirty = true;
      }
    }
  }

  all<T = SqlRow>(sql: string, params: SqlValue[] = []): T[] {
    const stmt = this.db.prepare(sql);
    try {
      stmt.bind(params);
      const rows: T[] = [];
      while (stmt.step()) {
        rows.push(stmt.getAsObject() as T);
      }
      return rows;
    } finally {
      stmt.free();
    }
  }

  get<T = SqlRow>(sql: string, params: SqlValue[] = []): T | null {
    const rows = this.all<T>(sql, params);
    return rows.length > 0 ? rows[0] : null;
  }

  run(sql: string, params: SqlValue[] = [], immediatePersist = false): { changes: number; lastInsertRowid: number } {
    this.db.run(sql, params);
    const changesRow = this.get<{ c: number }>('SELECT changes() AS c');
    const idRow = this.get<{ id: number }>('SELECT last_insert_rowid() AS id');
    this.dirty = true;
    if (immediatePersist) {
      this.persistNow();
    } else {
      this.schedulePersist();
    }
    return {
      changes: Number(changesRow?.c ?? 0),
      lastInsertRowid: Number(idRow?.id ?? 0),
    };
  }

  exec(sql: string): void {
    this.db.run(sql);
    this.dirty = true;
    this.persistNow();
  }

  transaction<T>(fn: () => T): T {
    this.db.run('BEGIN TRANSACTION;');
    try {
      const result = fn();
      this.db.run('COMMIT;');
      this.dirty = true;
      this.persistNow();
      return result;
    } catch (err) {
      this.db.run('ROLLBACK;');
      throw err;
    }
  }

  private schedulePersist(): void {
    if (!this.filePath) return;
    if (this.persistTimer) return;
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      this.persistNow();
    }, 120);
  }

  persistNow(): void {
    if (!this.filePath) return;
    if (!this.dirty && fs.existsSync(this.filePath)) return;
    const data = Buffer.from(this.db.export());
    const dir = path.dirname(this.filePath);
    fs.mkdirSync(dir, { recursive: true });
    const tmpPath = `${this.filePath}.tmp`;
    fs.writeFileSync(tmpPath, data);
    fs.renameSync(tmpPath, this.filePath);
    this.dirty = false;
  }

  close(): void {
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
    if (this.dirty) {
      this.persistNow();
    }
    this.db.close();
  }
}

let activeDb: LocalDatabase | null = null;

export async function initDatabase(workspacePath: string): Promise<LocalDatabase> {
  if (activeDb) {
    activeDb.close();
    activeDb = null;
  }
  const dbPath = path.join(workspacePath, '.workbench', 'workbench.sqlite');
  activeDb = await LocalDatabase.open(dbPath);
  return activeDb;
}

export function getDb(): LocalDatabase {
  if (!activeDb) {
    throw new Error('Database has not been initialized yet.');
  }
  return activeDb;
}

export function closeDatabase(): void {
  if (activeDb) {
    activeDb.close();
    activeDb = null;
  }
}
