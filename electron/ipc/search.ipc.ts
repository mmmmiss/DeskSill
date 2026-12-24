import { ipcMain } from 'electron';
import { getDb } from '../db/database';

function parseTags(json: string): string[] {
  try {
    return JSON.parse(json || '[]');
  } catch {
    return [];
  }
}

export function escapeLikePattern(raw: string): string {
  return raw.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

export function registerSearchIpc(): void {
  ipcMain.handle('search:query', (_e, rawQuery: string) => {
    const q = (rawQuery || '').trim().toLowerCase();
    const db = getDb();
    const like = `%${escapeLikePattern(q)}%`;

    const results: Array<{
      id: string;
      kind: 'note' | 'todo' | 'mindmap' | 'flowchart';
      title: string;
      subtitle: string;
      tags: string[];
      target: string;
      updatedAt: string;
    }> = [];

    const notes = q
      ? db.all<{
          path: string;
          title: string;
          folder: string;
          tags_json: string;
          excerpt: string;
          updated_at: string;
        }>(
          `SELECT path, title, folder, tags_json, excerpt, updated_at FROM notes_index
           WHERE LOWER(title) LIKE ? ESCAPE '\\' OR LOWER(excerpt) LIKE ? ESCAPE '\\' OR LOWER(tags_json) LIKE ? ESCAPE '\\' OR LOWER(path) LIKE ? ESCAPE '\\'
           ORDER BY pinned DESC, updated_at DESC LIMIT 20`,
          [like, like, like, like]
        )
      : db.all<{
          path: string;
          title: string;
          folder: string;
          tags_json: string;
          excerpt: string;
          updated_at: string;
        }>('SELECT path, title, folder, tags_json, excerpt, updated_at FROM notes_index ORDER BY updated_at DESC LIMIT 8');

    for (const n of notes) {
      results.push({
        id: `note:${n.path}`,
        kind: 'note',
        title: n.title,
        subtitle: n.folder ? `${n.folder} · ${n.excerpt}` : n.excerpt,
        tags: parseTags(n.tags_json),
        target: n.path,
        updatedAt: n.updated_at,
      });
    }

    const diagrams = q
      ? db.all<{
          id: string;
          kind: 'mindmap' | 'flowchart';
          title: string;
          tags_json: string;
          item_count: number;
          updated_at: string;
        }>(
          `SELECT id, kind, title, tags_json, item_count, updated_at FROM diagrams_index
           WHERE LOWER(title) LIKE ? ESCAPE '\\' OR LOWER(tags_json) LIKE ? ESCAPE '\\'
           ORDER BY updated_at DESC LIMIT 12`,
          [like, like]
        )
      : db.all<{
          id: string;
          kind: 'mindmap' | 'flowchart';
          title: string;
          tags_json: string;
          item_count: number;
          updated_at: string;
        }>('SELECT id, kind, title, tags_json, item_count, updated_at FROM diagrams_index ORDER BY updated_at DESC LIMIT 6');

    for (const d of diagrams) {
      results.push({
        id: `${d.kind}:${d.id}`,
        kind: d.kind,
        title: d.title,
        subtitle: `${d.kind === 'mindmap' ? '思维导图' : '流程图'} · ${d.item_count} 个节点`,
        tags: parseTags(d.tags_json),
        target: d.id,
        updatedAt: d.updated_at,
      });
    }

    const todos = q
      ? db.all<{
          id: number;
          title: string;
          category: string;
          status: string;
          tags_json: string;
          updated_at: string;
        }>(
          `SELECT id, title, category, status, tags_json, updated_at FROM todos
           WHERE LOWER(title) LIKE ? ESCAPE '\\' OR LOWER(description) LIKE ? ESCAPE '\\' OR LOWER(category) LIKE ? ESCAPE '\\' OR LOWER(tags_json) LIKE ? ESCAPE '\\'
           ORDER BY updated_at DESC LIMIT 12`,
          [like, like, like, like]
        )
      : db.all<{
          id: number;
          title: string;
          category: string;
          status: string;
          tags_json: string;
          updated_at: string;
        }>("SELECT id, title, category, status, tags_json, updated_at FROM todos WHERE status = 'todo' ORDER BY updated_at DESC LIMIT 5");

    for (const t of todos) {
      results.push({
        id: `todo:${t.id}`,
        kind: 'todo',
        title: t.title,
        subtitle: `${t.category} · ${t.status === 'done' ? '已完成' : '待完成'}`,
        tags: parseTags(t.tags_json),
        target: String(t.id),
        updatedAt: t.updated_at,
      });
    }

    return results;
  });
}
