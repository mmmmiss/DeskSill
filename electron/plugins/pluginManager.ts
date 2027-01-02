import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import type {
  InstalledPlugin,
  PluginBundlePayload,
  PluginManifest,
  PluginPermission,
  PluginWidgetConfig,
} from '../../src/types/workbench';
import { getDb } from '../db/database';
import { resolveSafeSubPath } from '../workspace';
import { BUILTIN_EXAMPLE_PLUGINS } from './builtinExamples';

export const ALLOWED_PERMISSIONS: PluginPermission[] = [
  'storage',
  'toast',
  'theme',
  'todos:read',
  'todos:write',
  'notes:read',
  'notes:write',
  'pomodoro:read',
  'checkin:read',
  'navigate',
  'openExternal',
];

const ALLOWED_PERMISSION_SET = new Set<string>(ALLOWED_PERMISSIONS);
const PLUGIN_ID_RE = /^[a-z0-9][a-z0-9-_]{1,48}$/;
const RESERVED_IDS = new Set(['__sdk', 'desksill-sdk', '__proto__', 'constructor', 'prototype', 'core']);
const EXAMPLE_IDS = new Set(BUILTIN_EXAMPLE_PLUGINS.map((p) => p.manifest.id));
const MAX_ZIP_FILES = 200;
const MAX_ZIP_UNCOMPRESSED_BYTES = 25 * 1024 * 1024;
const MAX_PLUGIN_KV_BYTES = 10 * 1024 * 1024;

const pluginLocks = new Map<string, Promise<unknown>>();

async function withPluginLock<T>(pluginId: string, task: () => Promise<T>): Promise<T> {
  const prev = pluginLocks.get(pluginId) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  const chain = prev.catch(() => undefined).then(() => current);
  pluginLocks.set(pluginId, chain);
  await prev.catch(() => undefined);
  try {
    return await task();
  } finally {
    release();
    if (pluginLocks.get(pluginId) === chain) {
      pluginLocks.delete(pluginId);
    }
  }
}

function swapPluginDirectory(
  root: string,
  pluginId: string,
  tempDir: string,
  targetDir: string
): void {
  const hadTarget = fs.existsSync(targetDir);
  const backupDir = hadTarget
    ? resolveSafeSubPath(root, `.bak-${pluginId}-${crypto.randomUUID()}`)
    : null;
  let movedToBackup = false;
  try {
    if (hadTarget && backupDir) {
      fs.renameSync(targetDir, backupDir);
      movedToBackup = true;
    }
    fs.renameSync(tempDir, targetDir);
    if (backupDir && fs.existsSync(backupDir)) {
      try {
        fs.rmSync(backupDir, { recursive: true, force: true });
      } catch {
        // best-effort cleanup of stale backup
      }
    }
  } catch (err) {
    if (movedToBackup && backupDir && fs.existsSync(backupDir) && !fs.existsSync(targetDir)) {
      try {
        fs.renameSync(backupDir, targetDir);
      } catch {
        // best-effort rollback
      }
    }
    throw err;
  }
}

function buildInstalledPlugin(manifest: PluginManifest, targetDir: string): InstalledPlugin {
  const entryKey = manifest.entry || 'index.html';
  const entryUrl = `workbench-plugin://${manifest.id}/${entryKey}`;
  let widgetEntryUrl = entryUrl;
  if (manifest.widget?.entry) {
    try {
      const widgetFile = resolveSafeSubPath(targetDir, manifest.widget.entry);
      if (fs.existsSync(widgetFile)) {
        widgetEntryUrl = `workbench-plugin://${manifest.id}/${manifest.widget.entry}`;
      }
    } catch {
      // fallback to entryUrl
    }
  }
  return {
    manifest,
    enabled: true,
    dirPath: targetDir,
    entryUrl,
    widgetEntryUrl,
    isExample: EXAMPLE_IDS.has(manifest.id),
  };
}

export function validateManifest(
  raw: unknown
): { ok: true; manifest: PluginManifest } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'manifest.json 必须是一个 JSON 对象' };
  }
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' ? obj.id.trim() : '';
  if (!PLUGIN_ID_RE.test(id) || RESERVED_IDS.has(id)) {
    return {
      ok: false,
      error: '插件 id 格式非法：仅允许小写字母、数字、- 和 _，长度 2–49 位，且不能使用保留名',
    };
  }
  const name = typeof obj.name === 'string' ? obj.name.trim() : '';
  if (!name || name.length > 40) {
    return { ok: false, error: '插件 name 不能为空且不能超过 40 个字符' };
  }
  const version =
    typeof obj.version === 'string' && obj.version.trim() ? obj.version.trim().slice(0, 24) : '1.0.0';
  const description =
    typeof obj.description === 'string' ? obj.description.trim().slice(0, 200) : '';
  const author =
    typeof obj.author === 'string' && obj.author.trim() ? obj.author.trim().slice(0, 48) : undefined;
  const icon =
    typeof obj.icon === 'string' && obj.icon.trim() ? obj.icon.trim().slice(0, 8) : '🧩';

  const rawEntry =
    typeof obj.entry === 'string' && obj.entry.trim() ? obj.entry.trim() : 'index.html';
  if (rawEntry.includes(':') || path.isAbsolute(rawEntry)) {
    return { ok: false, error: 'entry 必须是插件目录内的相对 .html 文件路径' };
  }
  const entry = rawEntry.replace(/\\/g, '/').replace(/^\/+/, '');
  if (
    !entry ||
    entry.includes('..') ||
    entry.includes(':') ||
    path.isAbsolute(entry) ||
    !entry.toLowerCase().endsWith('.html')
  ) {
    return { ok: false, error: 'entry 必须是插件目录内的相对 .html 文件路径' };
  }

  const rawPerms = Array.isArray(obj.permissions) ? obj.permissions : [];
  const permissions: PluginPermission[] = [];
  const seen = new Set<string>();
  for (const p of rawPerms) {
    if (typeof p === 'string' && ALLOWED_PERMISSION_SET.has(p) && !seen.has(p)) {
      seen.add(p);
      permissions.push(p as PluginPermission);
    }
  }

  let widget: PluginWidgetConfig | undefined;
  if (obj.widget !== undefined) {
    if (!obj.widget || typeof obj.widget !== 'object' || Array.isArray(obj.widget)) {
      return { ok: false, error: 'widget 配置必须是一个 JSON 对象' };
    }
    const w = obj.widget as Record<string, unknown>;
    let widgetEntry: string | undefined;
    if (w.entry !== undefined) {
      if (typeof w.entry !== 'string') {
        return { ok: false, error: 'widget.entry 必须是相对 .html 文件路径' };
      }
      const rawWidgetEntry = w.entry.trim();
      if (rawWidgetEntry) {
        if (rawWidgetEntry.includes(':') || path.isAbsolute(rawWidgetEntry)) {
          return { ok: false, error: 'widget.entry 必须是插件目录内的相对 .html 文件路径' };
        }
        const cleaned = rawWidgetEntry.replace(/\\/g, '/').replace(/^\/+/, '');
        if (
          !cleaned ||
          cleaned.includes('..') ||
          cleaned.includes(':') ||
          path.isAbsolute(cleaned) ||
          !cleaned.toLowerCase().endsWith('.html')
        ) {
          return { ok: false, error: 'widget.entry 必须是插件目录内的相对 .html 文件路径' };
        }
        widgetEntry = cleaned;
      }
    }
    const defaultSpan: 6 | 12 | undefined =
      w.defaultSpan === 12 ? 12 : w.defaultSpan === 6 ? 6 : undefined;
    const defaultRows: 1 | 2 | undefined =
      w.defaultRows === 2 ? 2 : w.defaultRows === 1 ? 1 : undefined;
    widget = {
      ...(widgetEntry ? { entry: widgetEntry } : {}),
      ...(defaultSpan ? { defaultSpan } : {}),
      ...(defaultRows ? { defaultRows } : {}),
    };
  }

  return {
    ok: true,
    manifest: {
      id,
      name,
      version,
      description,
      author,
      icon,
      entry,
      ...(widget ? { widget } : {}),
      permissions,
    },
  };
}

export function getPluginsRoot(workspacePath: string): string {
  const dir = path.join(workspacePath, 'plugins');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function listInstalledPlugins(
  workspacePath: string,
  disabledPlugins: string[]
): InstalledPlugin[] {
  const root = getPluginsRoot(workspacePath);
  const disabledSet = new Set(disabledPlugins);
  const entries = fs.readdirSync(root, { withFileTypes: true });
  const results: InstalledPlugin[] = [];
  const seenIds = new Set<string>();

  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
    const dirPath = path.join(root, entry.name);
    const manifestPath = path.join(dirPath, 'manifest.json');
    if (!fs.existsSync(manifestPath)) continue;

    try {
      const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
      const valid = validateManifest(parsed);
      if (!valid.ok) {
        if (!seenIds.has(entry.name)) {
          seenIds.add(entry.name);
          results.push({
            manifest: {
              id: entry.name,
              name: entry.name,
              version: '0.0.0',
              description: '',
              icon: '⚠️',
              entry: 'index.html',
              permissions: [],
            },
            enabled: false,
            dirPath,
            entryUrl: '',
            error: valid.error,
          });
        }
        continue;
      }
      const m = valid.manifest;
      if (m.id !== entry.name) {
        if (!seenIds.has(entry.name)) {
          seenIds.add(entry.name);
          results.push({
            manifest: {
              ...m,
              id: entry.name,
            },
            enabled: false,
            dirPath,
            entryUrl: '',
            error: `目录名「${entry.name}」与 manifest.id「${m.id}」不一致`,
          });
        }
        continue;
      }
      if (seenIds.has(m.id)) continue;
      seenIds.add(m.id);

      const entryFile = resolveSafeSubPath(dirPath, m.entry || 'index.html');
      const hasEntry = fs.existsSync(entryFile);
      const entryUrl = `workbench-plugin://${m.id}/${m.entry || 'index.html'}`;
      let widgetEntryUrl = entryUrl;
      if (m.widget?.entry) {
        try {
          const widgetFile = resolveSafeSubPath(dirPath, m.widget.entry);
          if (fs.existsSync(widgetFile)) {
            widgetEntryUrl = `workbench-plugin://${m.id}/${m.widget.entry}`;
          }
        } catch {
          // fallback to entryUrl
        }
      }
      results.push({
        manifest: m,
        enabled: hasEntry && !disabledSet.has(m.id),
        dirPath,
        entryUrl,
        widgetEntryUrl,
        isExample: EXAMPLE_IDS.has(m.id),
        error: hasEntry ? undefined : `缺少入口文件：${m.entry || 'index.html'}`,
      });
    } catch (err) {
      if (!seenIds.has(entry.name)) {
        seenIds.add(entry.name);
        results.push({
          manifest: {
            id: entry.name,
            name: entry.name,
            version: '0.0.0',
            description: '',
            icon: '⚠️',
            entry: 'index.html',
            permissions: [],
          },
          enabled: false,
          dirPath,
          entryUrl: '',
          error: `manifest.json 解析失败：${err instanceof Error ? err.message : String(err)}`,
        });
      }
    }
  }

  return results.sort((a, b) => a.manifest.name.localeCompare(b.manifest.name, 'zh-CN'));
}

export function installPluginFromBundle(
  workspacePath: string,
  bundle: PluginBundlePayload
): { ok: true; plugin: InstalledPlugin } | { ok: false; error: string } {
  const valid = validateManifest(bundle?.manifest);
  if (!valid.ok) return valid;

  if (!bundle.files || typeof bundle.files !== 'object') {
    return { ok: false, error: '插件包缺少 files 内容' };
  }
  const manifest = valid.manifest;
  const entryKey = manifest.entry || 'index.html';
  const normalizedFiles: Array<[string, string]> = [];
  for (const [k, v] of Object.entries(bundle.files)) {
    const cleanRel = k.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!cleanRel || cleanRel.includes('..') || cleanRel.includes(':')) {
      return { ok: false, error: `非法文件路径：${k}` };
    }
    if (typeof v !== 'string') {
      return { ok: false, error: `文件内容必须是文本字符串：${k}` };
    }
    normalizedFiles.push([cleanRel, v]);
  }
  if (!normalizedFiles.some(([k]) => k.toLowerCase() === entryKey.toLowerCase())) {
    return { ok: false, error: `files 中缺少入口文件 ${entryKey}` };
  }

  if (pluginLocks.has(manifest.id)) {
    return { ok: false, error: '该插件正在执行安装操作，请稍后重试' };
  }

  const root = getPluginsRoot(workspacePath);
  const targetDir = resolveSafeSubPath(root, manifest.id);
  const tempDir = resolveSafeSubPath(root, `.tmp-${manifest.id}-${crypto.randomUUID()}`);
  fs.mkdirSync(tempDir, { recursive: true });

  try {
    for (const [relPath, content] of normalizedFiles) {
      if (relPath.toLowerCase() === 'manifest.json') continue;
      const dest = resolveSafeSubPath(tempDir, relPath);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, content, 'utf-8');
    }
    fs.writeFileSync(
      path.join(tempDir, 'manifest.json'),
      JSON.stringify(manifest, null, 2),
      'utf-8'
    );
    swapPluginDirectory(root, manifest.id, tempDir, targetDir);
  } catch (err) {
    fs.rmSync(tempDir, { recursive: true, force: true });
    return { ok: false, error: `写入插件失败：${err instanceof Error ? err.message : String(err)}` };
  }

  return {
    ok: true,
    plugin: buildInstalledPlugin(manifest, targetDir),
  };
}

function copyDirFiltered(src: string, dest: string): void {
  fs.mkdirSync(dest, { recursive: true });
  const entries = fs.readdirSync(src, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue;
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirFiltered(s, d);
    } else if (entry.isFile()) {
      fs.copyFileSync(s, d);
    }
  }
}

export function installPluginFromFolder(
  workspacePath: string,
  sourceDir: string
): { ok: true; plugin: InstalledPlugin } | { ok: false; error: string } {
  const manifestPath = path.join(sourceDir, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    return { ok: false, error: '所选文件夹中未找到 manifest.json' };
  }
  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
  } catch {
    return { ok: false, error: 'manifest.json 不是有效的 JSON 文件' };
  }
  const valid = validateManifest(raw);
  if (!valid.ok) return valid;
  const manifest = valid.manifest;

  let entryCheck: string;
  try {
    entryCheck = resolveSafeSubPath(sourceDir, manifest.entry || 'index.html');
  } catch (err) {
    return { ok: false, error: `非法入口路径：${err instanceof Error ? err.message : String(err)}` };
  }
  if (!fs.existsSync(entryCheck)) {
    return { ok: false, error: `插件目录缺少入口文件：${manifest.entry || 'index.html'}` };
  }

  if (pluginLocks.has(manifest.id)) {
    return { ok: false, error: '该插件正在执行安装操作，请稍后重试' };
  }

  const root = getPluginsRoot(workspacePath);
  let targetDir: string;
  let tempDir: string;
  try {
    targetDir = resolveSafeSubPath(root, manifest.id);
    tempDir = resolveSafeSubPath(root, `.tmp-${manifest.id}-${crypto.randomUUID()}`);
  } catch (err) {
    return { ok: false, error: `非法插件目录路径：${err instanceof Error ? err.message : String(err)}` };
  }

  const resolvedSource = path.resolve(sourceDir);
  const resolvedTarget = path.resolve(targetDir);
  const resolvedTemp = path.resolve(tempDir);
  const isSamePath =
    process.platform === 'win32'
      ? resolvedSource.toLowerCase() === resolvedTarget.toLowerCase()
      : resolvedSource === resolvedTarget;

  if (!isSamePath) {
    const sourcePrefix = resolvedSource.endsWith(path.sep)
      ? resolvedSource
      : resolvedSource + path.sep;
    const tempInsideSource =
      process.platform === 'win32'
        ? resolvedTemp.toLowerCase().startsWith(sourcePrefix.toLowerCase())
        : resolvedTemp.startsWith(sourcePrefix);
    if (tempInsideSource) {
      return { ok: false, error: '不能选择包含插件安装目录的上级目录作为源目录' };
    }

    try {
      copyDirFiltered(sourceDir, tempDir);
      swapPluginDirectory(root, manifest.id, tempDir, targetDir);
    } catch (err) {
      fs.rmSync(tempDir, { recursive: true, force: true });
      return { ok: false, error: `复制插件目录失败：${err instanceof Error ? err.message : String(err)}` };
    }
  }

  return {
    ok: true,
    plugin: buildInstalledPlugin(manifest, targetDir),
  };
}

export async function installPluginFromZip(
  workspacePath: string,
  zipFilePath: string,
  options?: { expectedId?: string }
): Promise<{ ok: true; plugin: InstalledPlugin } | { ok: false; error: string }> {
  let zip: JSZip;
  try {
    const buf = fs.readFileSync(zipFilePath);
    zip = await JSZip.loadAsync(buf);
  } catch (err) {
    return { ok: false, error: `无法读取 ZIP 文件：${err instanceof Error ? err.message : String(err)}` };
  }

  const names = Object.keys(zip.files).filter((n) => !zip.files[n].dir);
  let prefix = '';
  let manifestKey: string | undefined = names.find((n) => n === 'manifest.json');
  if (!manifestKey) {
    manifestKey = names.find((n) => /^[^/]+\/manifest\.json$/.test(n));
    if (manifestKey) {
      prefix = manifestKey.slice(0, manifestKey.length - 'manifest.json'.length);
    }
  }
  if (!manifestKey) {
    return { ok: false, error: 'ZIP 包根目录或单层子目录中未找到 manifest.json' };
  }

  let rawManifest: unknown;
  try {
    rawManifest = JSON.parse(await zip.files[manifestKey].async('string'));
  } catch {
    return { ok: false, error: 'ZIP 内 manifest.json 解析失败' };
  }
  const valid = validateManifest(rawManifest);
  if (!valid.ok) return valid;
  const manifest = valid.manifest;

  if (options?.expectedId && manifest.id !== options.expectedId) {
    return {
      ok: false,
      error: `下载插件 ID「${manifest.id}」与目录项「${options.expectedId}」不匹配`,
    };
  }

  const extractEntries: Array<{ fullName: string; cleanRel: string }> = [];
  for (const fullName of names) {
    if (prefix && !fullName.startsWith(prefix)) continue;
    const rel = prefix ? fullName.slice(prefix.length) : fullName;
    const cleanRel = rel.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!cleanRel || cleanRel.startsWith('__MACOSX/')) continue;
    if (cleanRel.includes('..') || cleanRel.includes(':') || path.isAbsolute(rel)) {
      return { ok: false, error: `ZIP 内包含非法路径：${rel}` };
    }
    extractEntries.push({ fullName, cleanRel });
    if (extractEntries.length > MAX_ZIP_FILES) {
      return { ok: false, error: `ZIP 内文件数量超过上限（最多 ${MAX_ZIP_FILES} 个）` };
    }
  }

  return withPluginLock(manifest.id, async () => {
    const root = getPluginsRoot(workspacePath);
    const targetDir = resolveSafeSubPath(root, manifest.id);
    const tempDir = resolveSafeSubPath(root, `.tmp-${manifest.id}-${crypto.randomUUID()}`);
    fs.mkdirSync(tempDir, { recursive: true });

    try {
      let totalBytes = 0;
      for (const { fullName, cleanRel } of extractEntries) {
        const dest = resolveSafeSubPath(tempDir, cleanRel);
        const content = await zip.files[fullName].async('nodebuffer');
        totalBytes += content.length;
        if (totalBytes > MAX_ZIP_UNCOMPRESSED_BYTES) {
          fs.rmSync(tempDir, { recursive: true, force: true });
          return { ok: false as const, error: 'ZIP 解压后总大小超过 25 MB 上限' };
        }
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, content);
      }

      const entryFile = resolveSafeSubPath(tempDir, manifest.entry || 'index.html');
      if (!fs.existsSync(entryFile)) {
        fs.rmSync(tempDir, { recursive: true, force: true });
        return { ok: false as const, error: `ZIP 内缺少入口文件：${manifest.entry || 'index.html'}` };
      }

      swapPluginDirectory(root, manifest.id, tempDir, targetDir);
    } catch (err) {
      fs.rmSync(tempDir, { recursive: true, force: true });
      return { ok: false as const, error: `解压插件失败：${err instanceof Error ? err.message : String(err)}` };
    }

    return {
      ok: true as const,
      plugin: buildInstalledPlugin(manifest, targetDir),
    };
  });
}

export function installExamplePlugin(
  workspacePath: string,
  exampleId: string
): { ok: true; plugin: InstalledPlugin } | { ok: false; error: string } {
  const found = BUILTIN_EXAMPLE_PLUGINS.find((p) => p.manifest.id === exampleId);
  if (!found) return { ok: false, error: `未找到示例插件：${exampleId}` };
  return installPluginFromBundle(workspacePath, found);
}

export function uninstallPlugin(
  workspacePath: string,
  pluginId: string,
  options?: { purgeData?: boolean }
): void {
  if (!PLUGIN_ID_RE.test(pluginId)) return;
  const root = getPluginsRoot(workspacePath);
  const targetDir = resolveSafeSubPath(root, pluginId);
  if (fs.existsSync(targetDir)) {
    fs.rmSync(targetDir, { recursive: true, force: true });
  }
  if (options?.purgeData) {
    try {
      getDb().run('DELETE FROM plugin_kv WHERE plugin_id = ?', [pluginId]);
    } catch {
      // ignore if db not ready in isolated test
    }
  }
}

export function pluginKvGet(pluginId: string, key: string): unknown {
  const row = getDb().get<{ value_json: string }>(
    'SELECT value_json FROM plugin_kv WHERE plugin_id = ? AND key = ?',
    [pluginId, key]
  );
  if (!row) return undefined;
  try {
    return JSON.parse(row.value_json);
  } catch {
    return undefined;
  }
}

export function pluginKvSet(pluginId: string, key: string, value: unknown): void {
  const json = JSON.stringify(value === undefined ? null : value);
  if (Buffer.byteLength(json, 'utf8') > MAX_PLUGIN_KV_BYTES) {
    throw new Error('单条插件存储数据不能超过 10 MB');
  }
  getDb().run(
    `INSERT OR REPLACE INTO plugin_kv (plugin_id, key, value_json, updated_at)
     VALUES (?, ?, ?, ?)`,
    [pluginId, key, json, new Date().toISOString()]
  );
}

export function pluginKvDelete(pluginId: string, key: string): void {
  getDb().run('DELETE FROM plugin_kv WHERE plugin_id = ? AND key = ?', [pluginId, key]);
}

export function pluginKvList(pluginId: string): Record<string, unknown> {
  const rows = getDb().all<{ key: string; value_json: string }>(
    'SELECT key, value_json FROM plugin_kv WHERE plugin_id = ?',
    [pluginId]
  );
  const out: Record<string, unknown> = {};
  for (const r of rows) {
    try {
      out[r.key] = JSON.parse(r.value_json);
    } catch {
      out[r.key] = null;
    }
  }
  return out;
}
