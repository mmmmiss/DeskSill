const MAX_URL_LENGTH = 2048;
const CONTROL_CHAR_RE = /[\x00-\x1f\x7f]/;
const PROTOCOL_RE = /^[a-z][a-z0-9+.-]{0,31}$/;

const BLOCKED_PROTOCOLS = new Set([
  'file',
  'javascript',
  'data',
  'vbscript',
  'blob',
  'about',
  'chrome',
  'edge',
  'devtools',
  'view-source',
  'cmd',
  'powershell',
  'pwsh',
  'ms-msdt',
  'ms-officecmd',
  'search-ms',
  'search',
  'shell',
  'rlogin',
  'telnet',
  'ftp',
  'sftp',
  'smb',
  'vnc',
  'rdp',
  'workbench-plugin',
  'workbench-media',
]);

export type ValidatedExternalUrl =
  | { ok: true; kind: 'web'; protocol: 'http' | 'https'; url: string }
  | { ok: true; kind: 'app'; protocol: string; url: string }
  | { ok: false; error: string };

/** Validate external URLs before passing to shell.openExternal, hard-blocking dangerous schemes. */
export function validatePluginExternalUrl(rawUrl: unknown): ValidatedExternalUrl {
  if (typeof rawUrl !== 'string') {
    return { ok: false, error: '无效的链接地址' };
  }
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > MAX_URL_LENGTH || CONTROL_CHAR_RE.test(trimmed)) {
    return { ok: false, error: '链接格式无效或长度超限' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: '链接格式无效，需包含完整协议头（如 https:// 或 notion://）' };
  }

  const protocol = parsed.protocol.replace(/:$/, '').toLowerCase();
  if (!PROTOCOL_RE.test(protocol)) {
    return { ok: false, error: '不支持的链接协议' };
  }
  if (BLOCKED_PROTOCOLS.has(protocol)) {
    return { ok: false, error: `出于安全策略，已拦截 ${protocol}:// 协议` };
  }

  if (protocol === 'http' || protocol === 'https') {
    return { ok: true, kind: 'web', protocol, url: parsed.href };
  }
  return { ok: true, kind: 'app', protocol, url: trimmed };
}

const RATE_LIMIT_WINDOW_MS = 10_000;
const RATE_LIMIT_MAX_CALLS = 5;
const callTimestamps = new Map<string, number[]>();

/** Limit each plugin to 5 openExternal calls per 10 seconds to prevent popup spam. */
export function checkPluginExternalRateLimit(
  pluginId: string,
  now = Date.now()
): { ok: true } | { ok: false; error: string } {
  const prev = callTimestamps.get(pluginId) || [];
  const recent = prev.filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
  if (recent.length >= RATE_LIMIT_MAX_CALLS) {
    callTimestamps.set(pluginId, recent);
    return { ok: false, error: '外部跳转过于频繁，请稍后再试' };
  }
  recent.push(now);
  callTimestamps.set(pluginId, recent);
  return { ok: true };
}

export function resetPluginExternalRateLimit(): void {
  callTimestamps.clear();
}
