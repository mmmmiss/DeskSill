import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { closeDatabase, initDatabase } from '../electron/db/database';
import {
  installPluginFromBundle,
  listInstalledPlugins,
  pluginKvDelete,
  pluginKvGet,
  pluginKvList,
  pluginKvSet,
  uninstallPlugin,
  validateManifest,
} from '../electron/plugins/pluginManager';
import { seedExamplePluginsIfNeeded } from '../electron/plugins/builtinExamples';
import {
  buildPluginCsp,
  hasSensitiveReadPermission,
  isPluginActiveDocPath,
  isPluginHtmlEntryPath,
} from '../electron/plugins/pluginCsp';
import { buildAgentPluginPrompt, parseAgentPluginInput } from '../src/modules/plugins/agentPromptTemplate';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'desksill-plugins-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  closeDatabase();
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('plugin manifest validation', () => {
  it('accepts valid manifest and filters unknown permissions', () => {
    const res = validateManifest({
      id: 'vocab-trainer',
      name: '英语生词本',
      version: '1.2.0',
      description: '测试插件',
      icon: '📚',
      permissions: ['storage', 'toast', 'hack:shell', 'storage'],
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.manifest.entry).toBe('index.html');
      expect(res.manifest.permissions).toEqual(['storage', 'toast']);
    }
  });

  it('rejects unsafe or invalid plugin ids and entries', () => {
    expect(validateManifest({ id: '../evil', name: 'Bad' }).ok).toBe(false);
    expect(validateManifest({ id: 'UpperCase', name: 'Bad' }).ok).toBe(false);
    expect(validateManifest({ id: '__sdk', name: 'Bad' }).ok).toBe(false);
    expect(validateManifest({ id: 'desksill-sdk', name: 'Bad' }).ok).toBe(false);
    expect(
      validateManifest({ id: 'ok-id', name: 'Bad Entry', entry: '../secret.html' }).ok
    ).toBe(false);
    expect(
      validateManifest({
        id: 'ok-id',
        name: 'Bad Widget Entry',
        widget: { entry: '../evil.html' },
      }).ok
    ).toBe(false);
  });

  it('accepts optional widget config while remaining compatible with legacy manifests', () => {
    const withWidget = validateManifest({
      id: 'with-widget',
      name: '带小组件插件',
      widget: { entry: 'widget.html', defaultSpan: 12, defaultRows: 2 },
      permissions: ['storage'],
    });
    expect(withWidget.ok).toBe(true);
    if (withWidget.ok) {
      expect(withWidget.manifest.widget).toEqual({
        entry: 'widget.html',
        defaultSpan: 12,
        defaultRows: 2,
      });
    }

    const legacy = validateManifest({
      id: 'legacy-plugin',
      name: '旧版插件',
      permissions: ['storage'],
    });
    expect(legacy.ok).toBe(true);
    if (legacy.ok) {
      expect(legacy.manifest.widget).toBeUndefined();
    }
  });
});

describe('AI Agent prompt builder & parser', () => {
  it('builds tailored prompt containing only authorized permissions', () => {
    const prompt = buildAgentPluginPrompt({
      featureIdea: '做一个番茄复习卡片',
      permissions: ['storage', 'toast'],
      workspacePath: 'D:\\Workbench',
    });
    expect(prompt).toContain('做一个番茄复习卡片');
    expect(prompt).toContain('window.DeskSill.storage.get');
    expect(prompt).toContain('data-desksill-mode="widget"');
    expect(prompt).not.toContain('window.DeskSill.notes.create');
  });

  it('parses fenced JSON plugin bundle', () => {
    const raw = `好的，这是你要的插件：\n\`\`\`json\n${JSON.stringify({
      manifest: {
        id: 'countdown-demo',
        name: '倒数日',
        version: '1.0.0',
        description: '目标倒数',
        permissions: ['storage', 'theme'],
      },
      files: {
        'index.html': '<!DOCTYPE html><html><head><title>倒数日</title></head><body>Hi</body></html>',
      },
    })}\n\`\`\``;
    const res = parseAgentPluginInput(raw);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.bundle.manifest.id).toBe('countdown-demo');
      expect(res.bundle.files['index.html']).toContain('<!DOCTYPE html>');
    }
  });

  it('wraps raw single-file HTML into a valid bundle automatically', () => {
    const res = parseAgentPluginInput(
      '<!DOCTYPE html><html><head><title>Quick Tool</title></head><body>OK</body></html>',
      { permissions: ['storage', 'toast'] }
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.bundle.manifest.name).toBe('Quick Tool');
      expect(res.bundle.manifest.permissions).toEqual(['storage', 'toast']);
      expect(res.bundle.files['index.html']).toContain('<body>OK</body>');
    }
  });

  it('returns error on invalid non-plugin text', () => {
    expect(parseAgentPluginInput('hello world, no json or html here').ok).toBe(false);
  });
});

describe('plugin lifecycle & SQLite KV migration v2', () => {
  it('seeds official examples once, installs/lists/uninstalls, and persists KV data', async () => {
    const ws = makeTempDir();
    await initDatabase(ws);

    seedExamplePluginsIfNeeded(ws);
    const seeded = listInstalledPlugins(ws, []);
    expect(seeded.map((p) => p.manifest.id).sort()).toEqual([
      'daily-micro-habits',
      'ebbinghaus-flashcards',
    ]);

    const installed = installPluginFromBundle(ws, {
      manifest: {
        id: 'test-counter',
        name: '计数器',
        version: '1.0.0',
        description: '计数测试',
        icon: '🔢',
        permissions: ['storage'],
      },
      files: {
        'index.html': '<!DOCTYPE html><html><body>Counter</body></html>',
      },
    });
    expect(installed.ok).toBe(true);

    const listed = listInstalledPlugins(ws, ['daily-micro-habits']);
    const counter = listed.find((p) => p.manifest.id === 'test-counter');
    const habits = listed.find((p) => p.manifest.id === 'daily-micro-habits');
    expect(counter?.enabled).toBe(true);
    expect(habits?.enabled).toBe(false);

    // KV CRUD
    pluginKvSet('test-counter', 'count', { value: 42 });
    pluginKvSet('test-counter', 'name', 'hello');
    expect(pluginKvGet('test-counter', 'count')).toEqual({ value: 42 });
    expect(pluginKvList('test-counter')).toEqual({ count: { value: 42 }, name: 'hello' });
    pluginKvDelete('test-counter', 'name');
    expect(pluginKvGet('test-counter', 'name')).toBeUndefined();

    // Default uninstall keeps KV data safe; purgeData: true wipes KV rows
    uninstallPlugin(ws, 'test-counter');
    expect(listInstalledPlugins(ws, []).some((p) => p.manifest.id === 'test-counter')).toBe(false);
    expect(pluginKvList('test-counter')).toEqual({ count: { value: 42 } });

    uninstallPlugin(ws, 'test-counter', { purgeData: true });
    expect(pluginKvList('test-counter')).toEqual({});

    // Re-seeding does not resurrect uninstalled example
    uninstallPlugin(ws, 'daily-micro-habits');
    seedExamplePluginsIfNeeded(ws);
    expect(listInstalledPlugins(ws, []).some((p) => p.manifest.id === 'daily-micro-habits')).toBe(false);
  });

  it('auto-upgrades unmodified official v1.0.0 examples to v2.1.0 without wiping KV data', async () => {
    const ws = makeTempDir();
    await initDatabase(ws);
    const markerDir = path.join(ws, 'plugins');
    const oldDir = path.join(markerDir, 'ebbinghaus-flashcards');
    fs.mkdirSync(oldDir, { recursive: true });
    fs.writeFileSync(path.join(markerDir, '.examples-seeded'), '2026-01-01T00:00:00.000Z');
    fs.writeFileSync(
      path.join(oldDir, 'manifest.json'),
      JSON.stringify({
        id: 'ebbinghaus-flashcards',
        name: '艾宾浩斯闪卡',
        version: '1.0.0',
        description: 'old',
        author: 'DeskSill Official',
        icon: '🃏',
        entry: 'index.html',
        permissions: ['storage', 'toast', 'theme', 'navigate'],
      })
    );
    fs.writeFileSync(path.join(oldDir, 'index.html'), '<html><body>old</body></html>');
    pluginKvSet('ebbinghaus-flashcards', 'cards', [{ id: 'keep-me' }]);

    seedExamplePluginsIfNeeded(ws);
    const upgraded = listInstalledPlugins(ws, []).find(
      (p) => p.manifest.id === 'ebbinghaus-flashcards'
    );
    expect(upgraded?.manifest.version).toBe('2.1.0');
    expect(upgraded?.manifest.widget).toEqual({ defaultSpan: 6, defaultRows: 1 });
    expect(pluginKvGet('ebbinghaus-flashcards', 'cards')).toEqual([{ id: 'keep-me' }]);
  });
});

describe('plugin CSP hardening', () => {
  it('detects sensitive read permissions and fails closed on invalid manifest permissions', () => {
    expect(hasSensitiveReadPermission(['notes:read'])).toBe(true);
    expect(hasSensitiveReadPermission(['todos:read', 'storage'])).toBe(true);
    expect(hasSensitiveReadPermission(['pomodoro:read'])).toBe(true);
    expect(hasSensitiveReadPermission(['checkin:read'])).toBe(true);
    expect(hasSensitiveReadPermission(['storage', 'toast'])).toBe(false);
    expect(hasSensitiveReadPermission(undefined)).toBe(true);
    expect(hasSensitiveReadPermission('storage')).toBe(true);
  });

  it('scopes plugin CSP strictly to own origin and valid desksill-sdk host without wildcard scheme', () => {
    const sensitive = buildPluginCsp('my-notes-plugin', true);
    expect(sensitive).toContain("workbench-plugin://my-notes-plugin");
    expect(sensitive).toContain("workbench-plugin://desksill-sdk");
    expect(sensitive).not.toContain("__sdk");
    expect(sensitive).toContain("connect-src 'none'");
    expect(sensitive).not.toMatch(/workbench-plugin:(?!\/\/)/);

    const normal = buildPluginCsp('clock-widget', false);
    expect(normal).toContain("workbench-plugin://clock-widget");
    expect(normal).toContain("workbench-plugin://desksill-sdk");
    expect(normal).not.toContain("__sdk");
    expect(normal).toContain('connect-src https:');
    expect(normal).not.toMatch(/workbench-plugin:(?!\/\/)/);

    const underscored = buildPluginCsp('my_custom_plugin', false);
    expect(underscored).toContain("default-src 'self' workbench-plugin://desksill-sdk");
    expect(underscored).not.toContain("workbench-plugin://my_custom_plugin");
  });

  it('classifies html entries and active document extensions case-insensitively', () => {
    expect(isPluginHtmlEntryPath('index.html')).toBe(true);
    expect(isPluginHtmlEntryPath('INDEX.HTM')).toBe(true);
    expect(isPluginHtmlEntryPath('icon.svg')).toBe(false);
    expect(isPluginActiveDocPath('page.xhtml')).toBe(true);
    expect(isPluginActiveDocPath('evil.SVG')).toBe(true);
    expect(isPluginActiveDocPath('data.xml')).toBe(true);
    expect(isPluginActiveDocPath('app.js')).toBe(false);
  });
});
