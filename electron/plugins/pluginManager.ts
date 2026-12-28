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
];

const ALLOWED_PERMISSION_SET = new Set<string>(ALLOWED_PERMISSIONS);
const PLUGIN_ID_RE = /^[a-z0-9][a-z0-9-_]{1,48}$/;
const RESERVED_IDS = new Set(['__sdk', '__proto__', 'constructor', 'prototype', 'core']);
const EXAMPLE_IDS = new Set(BUILTIN_EXAMPLE_PLUGINS.map((p) => p.manifest.id));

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

  let entry = typeof obj.entry === 'string' && obj.entry.trim() ? obj.entry.trim() : 'index.html';
  entry = entry.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!entry || entry.includes('..') || !entry.toLowerCase().endsWith('.html')) {
    return { ok: false, error: 'entry 必须是插件目录内的相对 .html 文件路径（不能包含 ..）' };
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
      const cleaned = w.entry.trim().replace(/\\/g, '/').replace(/^\/+/, '');
      if (cleaned && (cleaned.includes('..') || !cleaned.toLowerCase().endsWith('.html'))) {
        return { ok: false, error: 'widget.entry 必须是插件目录内的相对 .html 文件路径（不能包含 ..）' };
      }
      if (cleaned) widgetEntry = cleaned;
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

  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
    const dirPath = path.join(root, entry.name);
    const manifestPath = path.join(dirPath, 'manifest.json');
    if (!fs.existsSync(manifestPath)) continue;

    try {
      const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
      const valid = validateManifest(parsed);
      if (!valid.ok) {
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
        continue;
      }
      const m = valid.manifest;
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

  const root = getPluginsRoot(workspacePath);
  const targetDir = resolveSafeSubPath(root, manifest.id);
  const tempDir = resolveSafeSubPath(root, `.tmp-${manifest.id}-${Date.now()}`);
  fs.mkdirSync(tempDir, { recursive: true });

  try {
    fs.writeFileSync(
      path.join(tempDir, 'manifest.json'),
      JSON.stringify(manifest, null, 2),
      'utf-8'
    );
    for (const [relPath, content] of normalizedFiles) {
      const dest = resolveSafeSubPath(tempDir, relPath);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, content, 'utf-8');
    }
    if (fs.existsSync(targetDir)) {
      fs.rmSync(targetDir, { recursive: true, force: true });
    }
    fs.renameSync(tempDir, targetDir);
  } catch (err) {
    fs.rmSync(tempDir, { recursive: true, force: true });
    return { ok: false, error: `写入插件失败：${err instanceof Error ? err.message : String(err)}` };
  }

  return {
    ok: true,
    plugin: {
      manifest,
      enabled: true,
      dirPath: targetDir,
      entryUrl: `workbench-plugin://${manifest.id}/${entryKey}`,
      isExample: EXAMPLE_IDS.has(manifest.id),
    },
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
  const entryCheck = resolveSafeSubPath(sourceDir, manifest.entry || 'index.html');
  if (!fs.existsSync(entryCheck)) {
    return { ok: false, error: `插件目录缺少入口文件：${manifest.entry || 'index.html'}` };
  }

  const root = getPluginsRoot(workspacePath);
  const targetDir = resolveSafeSubPath(root, manifest.id);
  if (path.resolve(sourceDir) !== path.resolve(targetDir)) {
    const tempDir = resolveSafeSubPath(root, `.tmp-${manifest.id}-${Date.now()}`);
    try {
      copyDirFiltered(sourceDir, tempDir);
      if (fs.existsSync(targetDir)) {
        fs.rmSync(targetDir, { recursive: true, force: true });
      }
      fs.renameSync(tempDir, targetDir);
    } catch (err) {
      fs.rmSync(tempDir, { recursive: true, force: true });
      return { ok: false, error: `复制插件目录失败：${err instanceof Error ? err.message : String(err)}` };
    }
  }

  return {
    ok: true,
    plugin: {
      manifest,
      enabled: true,
      dirPath: targetDir,
      entryUrl: `workbench-plugin://${manifest.id}/${manifest.entry || 'index.html'}`,
      isExample: EXAMPLE_IDS.has(manifest.id),
    },
  };
}

export async function installPluginFromZip(
  workspacePath: string,
  zipFilePath: string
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
    return { ok: false, error: 'ZIP 包根目录（或单层子目录）中未找到 manifest.json' };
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

  const root = getPluginsRoot(workspacePath);
  const targetDir = resolveSafeSubPath(root, manifest.id);
  const tempDir = resolveSafeSubPath(root, `.tmp-${manifest.id}-${Date.now()}`);
  fs.mkdirSync(tempDir, { recursive: true });

  try {
    for (const fullName of names) {
      if (prefix && !fullName.startsWith(prefix)) continue;
      const rel = prefix ? fullName.slice(prefix.length) : fullName;
      const cleanRel = rel.replace(/\\/g, '/').replace(/^\/+/, '');
      if (!cleanRel || cleanRel.includes('..') || cleanRel.startsWith('__MACOSX/')) continue;
      const dest = resolveSafeSubPath(tempDir, cleanRel);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      const content = await zip.files[fullName].async('nodebuffer');
      fs.writeFileSync(dest, content);
    }

    const entryFile = resolveSafeSubPath(tempDir, manifest.entry || 'index.html');
    if (!fs.existsSync(entryFile)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
      return { ok: false, error: `ZIP 内缺少入口文件：${manifest.entry || 'index.html'}` };
    }

    if (fs.existsSync(targetDir)) {
      fs.rmSync(targetDir, { recursive: true, force: true });
    }
    fs.renameSync(tempDir, targetDir);
  } catch (err) {
    fs.rmSync(tempDir, { recursive: true, force: true });
    return { ok: false, error: `解压插件失败：${err instanceof Error ? err.message : String(err)}` };
  }

  return {
    ok: true,
    plugin: {
      manifest,
      enabled: true,
      dirPath: targetDir,
      entryUrl: `workbench-plugin://${manifest.id}/${manifest.entry || 'index.html'}`,
      isExample: EXAMPLE_IDS.has(manifest.id),
    },
  };
}

export function installExamplePlugin(
  workspacePath: string,
  exampleId: string
): { ok: true; plugin: InstalledPlugin } | { ok: false; error: string } {
  const found = BUILTIN_EXAMPLE_PLUGINS.find((p) => p.manifest.id === exampleId);
  if (!found) return { ok: false, error: `未找到示例插件：${exampleId}` };
  return installPluginFromBundle(workspacePath, found);
}

export function uninstallPlugin(workspacePath: string, pluginId: string): void {
  if (!PLUGIN_ID_RE.test(pluginId)) return;
  const root = getPluginsRoot(workspacePath);
  const targetDir = resolveSafeSubPath(root, pluginId);
  if (fs.existsSync(targetDir)) {
    fs.rmSync(targetDir, { recursive: true, force: true });
  }
  try {
    getDb().run('DELETE FROM plugin_kv WHERE plugin_id = ?', [pluginId]);
  } catch {
    // ignore if db not ready in isolated test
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
