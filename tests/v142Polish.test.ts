import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { LocalDatabase } from '../electron/db/database';
import { performCheckIn } from '../electron/ipc/checkin.ipc';
import { clearCompletedTodos } from '../electron/ipc/todo.ipc';
import { deleteKnowledgeFolder } from '../electron/utils/knowledgeFolders';
import {
  BUILTIN_AMBIENT_SOUNDS,
  resolveEffectiveAmbientDescriptor,
} from '../src/windows/focusScenes';

function localToday(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

describe('v1.4.2 polish regressions', () => {
  it('resolves effective ambient descriptor for auto, none, builtin, and custom sounds', () => {
    const custom = [
      {
        id: 'custom:rain.mp3',
        name: '雨夜咖啡馆',
        filename: 'rain.mp3',
        url: 'workbench-asset://sounds/rain.mp3',
        sizeBytes: 1024,
      },
    ];

    const autoStudySnow = resolveEffectiveAmbientDescriptor('auto', 'study-snow', custom);
    expect(autoStudySnow).not.toBeNull();
    expect(BUILTIN_AMBIENT_SOUNDS.some((s) => s.id === autoStudySnow?.id)).toBe(true);
    expect(autoStudySnow?.label).toBeTruthy();

    expect(resolveEffectiveAmbientDescriptor('none', 'study-snow', custom)).toBeNull();
    expect(resolveEffectiveAmbientDescriptor('auto', 'custom:video.mp4', custom)).toBeNull();

    const rain = resolveEffectiveAmbientDescriptor('rain', 'study-snow', custom);
    expect(rain?.id).toBe('rain');
    expect(rain?.label).toBe('窗外细雨');

    const customDesc = resolveEffectiveAmbientDescriptor('custom:rain.mp3', 'study-snow', custom);
    expect(customDesc).toEqual({
      id: 'custom:rain.mp3',
      label: '雨夜咖啡馆',
      emoji: '🎵',
    });

    expect(resolveEffectiveAmbientDescriptor('custom:missing.mp3', 'study-snow', custom)).toBeNull();
  });

  it('deletes empty knowledge folders containing only OS junk files and rejects real files', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'desksill-folders-'));
    try {
      const junkFolder = path.join(tmpRoot, 'junk-only');
      fs.mkdirSync(junkFolder, { recursive: true });
      fs.writeFileSync(path.join(junkFolder, '.DS_Store'), 'junk');
      fs.writeFileSync(path.join(junkFolder, 'Thumbs.db'), 'junk');
      deleteKnowledgeFolder(tmpRoot, 'junk-only');
      expect(fs.existsSync(junkFolder)).toBe(false);

      const nonEmptyFolder = path.join(tmpRoot, 'has-note');
      fs.mkdirSync(nonEmptyFolder, { recursive: true });
      fs.writeFileSync(path.join(nonEmptyFolder, '.DS_Store'), 'junk');
      fs.writeFileSync(path.join(nonEmptyFolder, 'note.md'), '# hello');
      expect(() => deleteKnowledgeFolder(tmpRoot, 'has-note')).toThrow(/非空/);
      expect(fs.existsSync(nonEmptyFolder)).toBe(true);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('preserves completed_todos on checkins across clearCompletedTodos and re-checkin', async () => {
    const db = await LocalDatabase.openMemory();
    try {
      const today = localToday();
      const nowIso = new Date().toISOString();

      db.run(
        `INSERT INTO todos (title, status, completed_at, created_at, updated_at)
         VALUES ('Task A', 'done', ?, ?, ?), ('Task B', 'done', ?, ?, ?)`,
        [nowIso, nowIso, nowIso, nowIso, nowIso, nowIso],
        true
      );

      const first = performCheckIn(db, { date: today, mood: 'good', note: 'first' }, today);
      expect(first.completed_todos).toBe(2);

      const cleared = clearCompletedTodos(db);
      expect(cleared.deletedCount).toBe(2);

      const afterClear = db.get<{ completed_todos: number }>(
        'SELECT completed_todos FROM checkins WHERE date = ?',
        [today]
      );
      expect(afterClear?.completed_todos).toBe(2);

      const updated = performCheckIn(db, { date: today, mood: 'great', note: 'updated note' }, today);
      expect(updated.completed_todos).toBe(2);
      expect(updated.mood).toBe('great');
      expect(updated.note).toBe('updated note');
    } finally {
      db.close();
    }
  });
});
