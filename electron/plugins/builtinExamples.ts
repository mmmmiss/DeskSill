import fs from 'node:fs';
import path from 'node:path';
import type { PluginBundlePayload, PluginManifest } from '../../src/types/workbench';
import { FLASHCARDS_HTML } from './examples/ebbinghausFlashcards';
import { MICRO_HABITS_HTML } from './examples/dailyMicroHabits';

export const BUILTIN_EXAMPLE_PLUGINS: PluginBundlePayload[] = [
  {
    manifest: {
      id: 'ebbinghaus-flashcards',
      name: '艾宾浩斯闪卡',
      version: '2.0.0',
      description: '遗忘曲线排期、当轮错卡重练、挖空填空、卡组管理、批量导入导出与笔记双向联动',
      author: 'DeskSill Official',
      icon: '🃏',
      entry: 'index.html',
      widget: { defaultSpan: 6, defaultRows: 1 },
      permissions: ['storage', 'toast', 'theme', 'navigate', 'notes:read', 'notes:write'],
    } satisfies PluginManifest,
    files: {
      'index.html': FLASHCARDS_HTML,
    },
  },
  {
    manifest: {
      id: 'daily-micro-habits',
      name: '每日喝水与微习惯',
      version: '2.0.0',
      description: '自定义 ml 饮水目标与记录撤回、连胜微习惯、补签昨天、14 天矩阵与防重复同步待办',
      author: 'DeskSill Official',
      icon: '💧',
      entry: 'index.html',
      widget: { defaultSpan: 6, defaultRows: 1 },
      permissions: ['storage', 'toast', 'theme', 'todos:write'],
    } satisfies PluginManifest,
    files: {
      'index.html': MICRO_HABITS_HTML,
    },
  },
];

export function writePluginBundleToDisk(workspacePath: string, bundle: PluginBundlePayload): string {
  const pluginDir = path.join(workspacePath, 'plugins', bundle.manifest.id);
  fs.mkdirSync(pluginDir, { recursive: true });
  fs.writeFileSync(
    path.join(pluginDir, 'manifest.json'),
    JSON.stringify(bundle.manifest, null, 2),
    'utf-8'
  );
  for (const [relPath, content] of Object.entries(bundle.files)) {
    const cleanRel = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!cleanRel || cleanRel.includes('..')) continue;
    const target = path.join(pluginDir, cleanRel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content, 'utf-8');
  }
  return pluginDir;
}

export function seedExamplePluginsIfNeeded(workspacePath: string): void {
  const pluginsRoot = path.join(workspacePath, 'plugins');
  fs.mkdirSync(pluginsRoot, { recursive: true });
  const marker = path.join(pluginsRoot, '.examples-seeded');
  const firstRun = !fs.existsSync(marker);

  for (const example of BUILTIN_EXAMPLE_PLUGINS) {
    const targetDir = path.join(pluginsRoot, example.manifest.id);
    if (firstRun && !fs.existsSync(targetDir)) {
      writePluginBundleToDisk(workspacePath, example);
      continue;
    }
    // Seamlessly upgrade unmodified official examples to v2.0.0 while preserving KV data
    const manifestPath = path.join(targetDir, 'manifest.json');
    if (fs.existsSync(manifestPath)) {
      try {
        const existing = JSON.parse(fs.readFileSync(manifestPath, 'utf-8')) as Partial<PluginManifest>;
        const isOfficialAuthor =
          existing.author === 'DeskSill Official' || existing.author === 'StudyDesk Official';
        const isUpgradeableVersion =
          !existing.version ||
          existing.version === '1.0.0' ||
          existing.version === '1.1.0' ||
          existing.version === '1.1.1';
        if (isOfficialAuthor && isUpgradeableVersion) {
          writePluginBundleToDisk(workspacePath, example);
        }
      } catch {
        // leave user-modified files untouched
      }
    }
  }

  if (firstRun) {
    fs.writeFileSync(marker, new Date().toISOString(), 'utf-8');
  }
}
