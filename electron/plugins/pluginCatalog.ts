import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  InstalledPlugin,
  OfficialPluginCatalogItem,
  OfficialPluginCatalogResult,
  PluginPermission,
} from '../../src/types/workbench';
import { installPluginFromZip } from './pluginManager';

export const OFFICIAL_PLUGINS_REPO_OWNER = 'mmmmiss';
export const OFFICIAL_PLUGINS_REPO_NAME = 'DeskSill-Plugins';
export const OFFICIAL_PLUGINS_REPO_BRANCH = 'main';
export const OFFICIAL_PLUGINS_REPO_URL = `https://github.com/${OFFICIAL_PLUGINS_REPO_OWNER}/${OFFICIAL_PLUGINS_REPO_NAME}`;

const MAX_PLUGIN_ZIP_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_CATALOG_JSON_BYTES = 2 * 1024 * 1024; // 2 MB
const FETCH_TIMEOUT_MS = 12_000;
const PLUGIN_ID_RE = /^[a-z0-9][a-z0-9-_]{1,48}$/;
const SHA256_RE = /^[a-f0-9]{64}$/i;

const ALLOWED_PERMISSIONS = new Set<PluginPermission>([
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
]);

export type CatalogFetcher = (
  url: string,
  init?: RequestInit
) => Promise<{
  ok: boolean;
  status: number;
  headers?: { get?: (name: string) => string | null };
  body?: ReadableStream<Uint8Array> | null;
  text: () => Promise<string>;
  arrayBuffer: () => Promise<ArrayBuffer>;
}>;

function resolveDefaultFetcher(): CatalogFetcher {
  try {
    // Prefer Electron net.fetch in runtime so Windows/macOS system proxies are honored
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const electron = require('electron') as { net?: { fetch?: CatalogFetcher } };
    if (electron?.net?.fetch) {
      return (url, init) => electron.net!.fetch!(url, init);
    }
  } catch {
    // Running outside Electron (e.g. Vitest)
  }
  return (url, init) => fetch(url, init);
}

export function buildCatalogMirrorUrls(
  relPath: string,
  kind: 'registry' | 'zip' = 'registry'
): Array<{ url: string; label: string }> {
  const clean = String(relPath || '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (!clean || clean.includes('..')) return [];

  const owner = OFFICIAL_PLUGINS_REPO_OWNER;
  const repo = OFFICIAL_PLUGINS_REPO_NAME;
  const branch = OFFICIAL_PLUGINS_REPO_BRANCH;
  const rawGithub =
    kind === 'zip'
      ? `https://github.com/${owner}/${repo}/raw/${branch}/${clean}`
      : `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${clean}`;

  return [
    {
      url: `https://fastly.jsdelivr.net/gh/${owner}/${repo}@${branch}/${clean}`,
      label: 'jsDelivr Fastly 加速',
    },
    {
      url: `https://gcore.jsdelivr.net/gh/${owner}/${repo}@${branch}/${clean}`,
      label: 'jsDelivr Gcore 加速',
    },
    {
      url: `https://cdn.jsdmirror.com/gh/${owner}/${repo}@${branch}/${clean}`,
      label: 'JSDMirror 国内加速',
    },
    {
      url: `https://gh-proxy.com/${rawGithub}`,
      label: 'GitHub 国内代理 1',
    },
    {
      url: `https://ghproxy.net/${rawGithub}`,
      label: 'GitHub 国内代理 2',
    },
    {
      url: rawGithub,
      label: 'GitHub 直连',
    },
  ];
}

export function parseOfficialPluginCatalog(raw: unknown): OfficialPluginCatalogItem[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  const obj = raw as Record<string, unknown>;
  const list = Array.isArray(obj.plugins) ? obj.plugins : [];
  const items: OfficialPluginCatalogItem[] = [];

  for (const entry of list) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const rec = entry as Record<string, unknown>;
    const id = typeof rec.id === 'string' ? rec.id.trim() : '';
    const name = typeof rec.name === 'string' ? rec.name.trim() : '';
    const version = typeof rec.version === 'string' ? rec.version.trim() : '';
    const description = typeof rec.description === 'string' ? rec.description.trim() : '';
    const author =
      typeof rec.author === 'string' && rec.author.trim()
        ? rec.author.trim()
        : 'DeskSill Official';
    const icon = typeof rec.icon === 'string' && rec.icon.trim() ? rec.icon.trim() : '🧩';
    const zipPath =
      typeof rec.zipPath === 'string' && rec.zipPath.trim()
        ? rec.zipPath.trim().replace(/\\/g, '/').replace(/^\/+/, '')
        : `dist/${id}.zip`;

    if (!PLUGIN_ID_RE.test(id) || !name || !version) continue;
    if (!/^dist\/[a-z0-9][a-z0-9-_]{1,48}\.zip$/i.test(zipPath) || zipPath.includes('..')) {
      continue;
    }

    const permissions: PluginPermission[] = [];
    if (Array.isArray(rec.permissions)) {
      const seen = new Set<string>();
      for (const p of rec.permissions) {
        if (typeof p === 'string' && ALLOWED_PERMISSIONS.has(p as PluginPermission) && !seen.has(p)) {
          seen.add(p);
          permissions.push(p as PluginPermission);
        }
      }
    }

    let widget: OfficialPluginCatalogItem['widget'];
    if (rec.widget && typeof rec.widget === 'object' && !Array.isArray(rec.widget)) {
      const w = rec.widget as Record<string, unknown>;
      widget = {
        ...(w.defaultSpan === 6 || w.defaultSpan === 12 ? { defaultSpan: w.defaultSpan } : {}),
        ...(w.defaultRows === 1 || w.defaultRows === 2 ? { defaultRows: w.defaultRows } : {}),
      };
    }

    const sha256 =
      typeof rec.sha256 === 'string' && SHA256_RE.test(rec.sha256.trim())
        ? rec.sha256.trim().toLowerCase()
        : undefined;
    const sizeBytes =
      typeof rec.sizeBytes === 'number' && Number.isFinite(rec.sizeBytes) && rec.sizeBytes > 0
        ? rec.sizeBytes
        : undefined;
    const zipUrl =
      typeof rec.zipUrl === 'string' && rec.zipUrl.trim()
        ? rec.zipUrl.trim()
        : `https://github.com/${OFFICIAL_PLUGINS_REPO_OWNER}/${OFFICIAL_PLUGINS_REPO_NAME}/raw/${OFFICIAL_PLUGINS_REPO_BRANCH}/${zipPath}`;
    const mirrorZipUrl =
      typeof rec.mirrorZipUrl === 'string' && rec.mirrorZipUrl.trim()
        ? rec.mirrorZipUrl.trim()
        : undefined;

    items.push({
      id,
      name,
      version,
      description,
      author,
      icon,
      widget,
      permissions,
      zipPath,
      zipUrl,
      mirrorZipUrl,
      sha256,
      sizeBytes,
    });
  }

  return items;
}

function isValidCatalogEnvelope(raw: unknown): raw is { plugins: unknown[] } {
  return Boolean(
    raw &&
      typeof raw === 'object' &&
      !Array.isArray(raw) &&
      Array.isArray((raw as Record<string, unknown>).plugins)
  );
}

async function readTextWithTimeout(
  fetcher: CatalogFetcher,
  url: string,
  timeoutMs = FETCH_TIMEOUT_MS
): Promise<{ ok: true; text: string } | { ok: false; error: string }> {
  const controller = new AbortController();
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
      reject(new Error('请求超时'));
    }, timeoutMs);
  });
  const raceTimeout = <T>(p: Promise<T>): Promise<T> => {
    p.catch(() => undefined);
    return Promise.race([p, timeoutPromise]);
  };
  try {
    const res = await raceTimeout(
      fetcher(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'DeskSill-PluginCatalog',
          'Cache-Control': 'no-cache',
        },
      })
    );
    if (!res.ok) {
      return { ok: false, error: `HTTP ${res.status}` };
    }
    const contentLen = Number(res.headers?.get?.('content-length') || 0);
    if (Number.isFinite(contentLen) && contentLen > MAX_CATALOG_JSON_BYTES) {
      controller.abort();
      return { ok: false, error: '目录响应体过大' };
    }
    const text = await raceTimeout(res.text());
    if (Buffer.byteLength(text, 'utf8') > MAX_CATALOG_JSON_BYTES) {
      return { ok: false, error: '目录响应体过大' };
    }
    return { ok: true, text };
  } catch (err) {
    return {
      ok: false,
      error: timedOut ? '请求超时' : err instanceof Error ? err.message : String(err),
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function readBufferWithTimeout(
  fetcher: CatalogFetcher,
  url: string,
  maxBytes = MAX_PLUGIN_ZIP_BYTES,
  timeoutMs = FETCH_TIMEOUT_MS
): Promise<{ ok: true; buffer: Buffer } | { ok: false; error: string }> {
  const controller = new AbortController();
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
      reject(new Error('下载超时'));
    }, timeoutMs);
  });
  const raceTimeout = <T>(p: Promise<T>): Promise<T> => {
    p.catch(() => undefined);
    return Promise.race([p, timeoutPromise]);
  };
  try {
    const res = await raceTimeout(
      fetcher(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'DeskSill-PluginCatalog',
          'Cache-Control': 'no-cache',
        },
      })
    );
    if (!res.ok) {
      return { ok: false, error: `HTTP ${res.status}` };
    }
    const contentLen = Number(res.headers?.get?.('content-length') || 0);
    if (Number.isFinite(contentLen) && contentLen > maxBytes) {
      controller.abort();
      return { ok: false, error: '插件包大小超过上限' };
    }
    let buffer: Buffer;
    if (res.body && typeof res.body.getReader === 'function') {
      const reader = res.body.getReader();
      const chunks: Uint8Array[] = [];
      let total = 0;
      while (true) {
        const { done, value } = await raceTimeout(reader.read());
        if (done) break;
        if (value) {
          total += value.byteLength;
          if (total > maxBytes) {
            controller.abort();
            await reader.cancel().catch(() => undefined);
            return { ok: false, error: '插件包大小超过上限' };
          }
          chunks.push(value);
        }
      }
      buffer = Buffer.concat(chunks, total);
    } else {
      const arr = await raceTimeout(res.arrayBuffer());
      if (arr.byteLength > maxBytes) {
        return { ok: false, error: '插件包大小超过上限' };
      }
      buffer = Buffer.from(arr);
    }
    return { ok: true, buffer };
  } catch (err) {
    return {
      ok: false,
      error: timedOut ? '下载超时' : err instanceof Error ? err.message : String(err),
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function fetchOfficialPluginCatalog(options?: {
  fetcher?: CatalogFetcher;
  localCatalogDir?: string;
}): Promise<OfficialPluginCatalogResult> {
  const localDir = options?.localCatalogDir ?? process.env.DESKSILL_PLUGIN_CATALOG_DIR;
  if (localDir) {
    const localRegistryPath = path.join(localDir, 'registry.json');
    if (fs.existsSync(localRegistryPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(localRegistryPath, 'utf-8'));
        if (!isValidCatalogEnvelope(parsed)) {
          return {
            ok: false,
            repoUrl: OFFICIAL_PLUGINS_REPO_URL,
            plugins: [],
            error: '本地目录索引格式无效',
          };
        }
        return {
          ok: true,
          repoUrl: OFFICIAL_PLUGINS_REPO_URL,
          sourceLabel: '本地插件镜像',
          plugins: parseOfficialPluginCatalog(parsed),
        };
      } catch (err) {
        return {
          ok: false,
          repoUrl: OFFICIAL_PLUGINS_REPO_URL,
          plugins: [],
          error: `本地目录索引解析失败：${err instanceof Error ? err.message : String(err)}`,
        };
      }
    }
  }

  const fetcher = options?.fetcher ?? resolveDefaultFetcher();
  const candidates = buildCatalogMirrorUrls('registry.json', 'registry');
  const errors: string[] = [];

  for (const candidate of candidates) {
    try {
      const fetched = await readTextWithTimeout(fetcher, candidate.url);
      if (!fetched.ok) {
        errors.push(`${candidate.label}: ${fetched.error}`);
        continue;
      }
      const json: unknown = JSON.parse(fetched.text);
      if (!isValidCatalogEnvelope(json)) {
        errors.push(`${candidate.label}: 目录格式无效`);
        continue;
      }
      const plugins = parseOfficialPluginCatalog(json);
      return {
        ok: true,
        repoUrl: OFFICIAL_PLUGINS_REPO_URL,
        sourceLabel: candidate.label,
        plugins,
      };
    } catch (err) {
      errors.push(`${candidate.label}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return {
    ok: false,
    repoUrl: OFFICIAL_PLUGINS_REPO_URL,
    plugins: [],
    error: `无法连接官方插件库（已尝试 ${candidates.length} 条线路），请检查网络或手动导入 ZIP`,
  };
}

export async function installOfficialCatalogPlugin(
  workspacePath: string,
  item: { id: string; zipPath: string; sha256?: string },
  options?: {
    fetcher?: CatalogFetcher;
    localCatalogDir?: string;
  }
): Promise<{ ok: true; plugin: InstalledPlugin; sourceLabel: string } | { ok: false; error: string }> {
  const cleanId = String(item.id || '').trim();
  const cleanZipPath = String(item.zipPath || '').trim().replace(/\\/g, '/').replace(/^\/+/, '');
  if (!PLUGIN_ID_RE.test(cleanId)) {
    return { ok: false, error: '非法插件 ID' };
  }
  if (!/^dist\/[a-z0-9][a-z0-9-_]{1,48}\.zip$/i.test(cleanZipPath) || cleanZipPath.includes('..')) {
    return { ok: false, error: '非法插件包路径' };
  }
  const rawSha = typeof item.sha256 === 'string' ? item.sha256.trim() : '';
  if (rawSha && !SHA256_RE.test(rawSha)) {
    return { ok: false, error: '目录项 SHA-256 格式无效' };
  }
  const expectedSha = rawSha ? rawSha.toLowerCase() : null;

  const verifyAndInstallBuffer = async (buf: Buffer, sourceLabel: string) => {
    if (buf.length < 22 || buf.length > MAX_PLUGIN_ZIP_BYTES) {
      return { ok: false as const, error: '下载的插件包大小异常' };
    }
    if (buf[0] !== 0x50 || buf[1] !== 0x4b) {
      return { ok: false as const, error: '下载内容不是有效的 ZIP 插件包' };
    }
    if (expectedSha) {
      const actualSha = crypto.createHash('sha256').update(buf).digest('hex').toLowerCase();
      if (actualSha !== expectedSha) {
        return { ok: false as const, error: '插件包 SHA-256 校验未通过，已中止安装' };
      }
    }
    const tmpZip = path.join(os.tmpdir(), `desksill-plugin-${cleanId}-${crypto.randomUUID()}.zip`);
    try {
      fs.writeFileSync(tmpZip, buf);
      const res = await installPluginFromZip(workspacePath, tmpZip, { expectedId: cleanId });
      if (!res.ok) return res;
      return { ok: true as const, plugin: res.plugin, sourceLabel };
    } finally {
      try {
        if (fs.existsSync(tmpZip)) fs.unlinkSync(tmpZip);
      } catch {
        // ignore
      }
    }
  };

  const localDir = options?.localCatalogDir ?? process.env.DESKSILL_PLUGIN_CATALOG_DIR;
  if (localDir) {
    const localZip = path.join(localDir, cleanZipPath);
    if (fs.existsSync(localZip)) {
      const buf = fs.readFileSync(localZip);
      return verifyAndInstallBuffer(buf, '本地插件镜像');
    }
  }

  if (!expectedSha) {
    return { ok: false, error: '远程插件缺少有效的 SHA-256 校验值，已中止安装' };
  }

  const fetcher = options?.fetcher ?? resolveDefaultFetcher();
  const candidates = buildCatalogMirrorUrls(cleanZipPath, 'zip');
  let lastError = '下载失败';

  for (const candidate of candidates) {
    try {
      const fetched = await readBufferWithTimeout(fetcher, candidate.url, MAX_PLUGIN_ZIP_BYTES);
      if (!fetched.ok) {
        lastError = fetched.error;
        continue;
      }
      const installed = await verifyAndInstallBuffer(fetched.buffer, candidate.label);
      if (installed.ok) return installed;
      lastError = installed.error;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }

  return { ok: false, error: `下载插件失败：${lastError}` };
}
