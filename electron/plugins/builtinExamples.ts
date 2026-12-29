import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { PluginBundlePayload, PluginManifest } from '../../src/types/workbench';
import { FLASHCARDS_HTML } from './examples/ebbinghausFlashcards';
import { MICRO_HABITS_HTML } from './examples/dailyMicroHabits';

const OFFICIAL_HASH_FILE = '.official-hash';

function sha256Hex(content: string): string {
  return crypto.createHash('sha256').update(content, 'utf-8').digest('hex').toLowerCase();
}

function compareSemver(a: string, b: string): number {
  const pa = String(a || '0.0.0')
    .replace(/^[vV]/, '')
    .split('-')[0]
    .split('.')
    .map((n) => Number.parseInt(n, 10) || 0);
  const pb = String(b || '0.0.0')
    .replace(/^[vV]/, '')
    .split('-')[0]
    .split('.')
    .map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va !== vb) return va > vb ? 1 : -1;
  }
  return 0;
}

function writeFileAtomic(filePath: string, content: string): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.tmp-${crypto.randomUUID()}`;
  try {
    fs.writeFileSync(tmpPath, content, 'utf-8');
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore temp cleanup failure
    }
    throw err;
  }
}

export const BUILTIN_EXAMPLE_PLUGINS: PluginBundlePayload[] = [
  {
    manifest: {
      id: 'ebbinghaus-flashcards',
      name: '艾宾浩斯闪卡',
      version: '2.1.0',
      description: '遗忘曲线闪卡、挖空填空与笔记联动',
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
      version: '2.1.0',
      description: '饮水进度追踪、微习惯打卡与待办同步',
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
  for (const [relPath, content] of Object.entries(bundle.files)) {
    const cleanRel = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!cleanRel || cleanRel.includes('..') || cleanRel.toLowerCase() === 'manifest.json') continue;
    const target = path.join(pluginDir, cleanRel);
    writeFileAtomic(target, content);
  }
  writeFileAtomic(
    path.join(pluginDir, 'manifest.json'),
    JSON.stringify(bundle.manifest, null, 2)
  );
  const entryKey = bundle.manifest.entry || 'index.html';
  const entryContent = bundle.files[entryKey] ?? bundle.files['index.html'];
  if (typeof entryContent === 'string') {
    writeFileAtomic(path.join(pluginDir, OFFICIAL_HASH_FILE), sha256Hex(entryContent));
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
      try {
        writePluginBundleToDisk(workspacePath, example);
      } catch (err) {
        console.warn('[builtinExamples] 首次释放示例插件失败:', example.manifest.id, err);
      }
      continue;
    }
    // Seamlessly upgrade unmodified official examples while preserving KV data and user edits
    const manifestPath = path.join(targetDir, 'manifest.json');
    if (fs.existsSync(manifestPath)) {
      try {
        const existing = JSON.parse(fs.readFileSync(manifestPath, 'utf-8')) as Partial<PluginManifest>;
        const isOfficialAuthor =
          existing.author === 'DeskSill Official' || existing.author === 'StudyDesk Official';
        const needsUpgrade =
          !existing.version || compareSemver(existing.version, example.manifest.version) < 0;
        if (isOfficialAuthor && needsUpgrade) {
          const entryName =
            typeof existing.entry === 'string' && existing.entry.trim()
              ? existing.entry.trim()
              : 'index.html';
          const entryPath = path.join(targetDir, entryName);
          const hashPath = path.join(targetDir, OFFICIAL_HASH_FILE);
          if (fs.existsSync(hashPath) && fs.existsSync(entryPath)) {
            const recordedHash = fs.readFileSync(hashPath, 'utf-8').trim().toLowerCase();
            const currentHash = sha256Hex(fs.readFileSync(entryPath, 'utf-8'));
            if (recordedHash && currentHash !== recordedHash) {
              console.info(
                '[builtinExamples] 检测到用户自定义修改，已跳过自动覆盖:',
                example.manifest.id
              );
              continue;
            }
          } else if (!fs.existsSync(hashPath) && fs.existsSync(entryPath)) {
            const existingHtml = fs.readFileSync(entryPath, 'utf-8');
            const targetHtml = example.files[entryName] ?? example.files['index.html'] ?? '';
            if (existingHtml && existingHtml !== targetHtml) {
              const backupPath = path.join(targetDir, `${entryName}.user-backup.${Date.now()}`);
              try {
                writeFileAtomic(backupPath, existingHtml);
              } catch (backupErr) {
                console.warn(
                  '[builtinExamples] 备份旧版示例插件失败，跳过升级:',
                  example.manifest.id,
                  backupErr
                );
                continue;
              }
            }
          }
          writePluginBundleToDisk(workspacePath, example);
        }
      } catch (err) {
        console.warn('[builtinExamples] 检查或升级示例插件失败:', example.manifest.id, err);
      }
    }
  }

  if (firstRun) {
    try {
      writeFileAtomic(marker, new Date().toISOString());
    } catch (err) {
      console.warn('[builtinExamples] 写入初始化标记失败:', err);
    }
  }
}
