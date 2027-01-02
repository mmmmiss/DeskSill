import fs from 'node:fs';
import path from 'node:path';
import type {
  UpdateDownloadSource,
  UpdateInstallKind,
  UpdateReleaseAsset,
  UpdateReleaseInfo,
} from '../../src/types/workbench';

export const GITHUB_OWNER = 'mmmmiss';
export const GITHUB_REPO = 'DeskSill';
export const GITHUB_API_LATEST_URL = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`;
export const GITHUB_LATEST_JSON_URL = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest/download/latest.json`;
export const GITHUB_RELEASES_PAGE_URL = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`;

export const UPDATE_CHECK_COOLDOWN_MS = 6 * 60 * 60 * 1000; // 6 hours
export const UPDATE_CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000; // 24 hours
export const SHA256_RE = /^[a-fA-F0-9]{64}$/;

export const MIRROR_PREFIXES = [
  'https://gh-proxy.com/',
  'https://ghfast.top/',
  'https://ghproxy.net/',
] as const;

const ALLOWED_RELEASE_PATH_RE = new RegExp(
  `^/${GITHUB_OWNER}/${GITHUB_REPO}/releases/(?:download|latest|tag)(?:/|$)`,
  'i'
);
const ALLOWED_RELEASE_ASSET_PATH_RE = new RegExp(
  `^/${GITHUB_OWNER}/${GITHUB_REPO}/releases/download/[^/]+/[^/]+`,
  'i'
);

export function normalizeVersion(v: string): string {
  return String(v || '').trim().replace(/^[vV]+/, '');
}

export function isSafeSemver(v: string): boolean {
  return /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(normalizeVersion(v));
}

function parseSemverParts(v: string): {
  core: [number, number, number];
  pre: string[];
} {
  const norm = normalizeVersion(v);
  const dashIdx = norm.indexOf('-');
  const coreStr = dashIdx >= 0 ? norm.slice(0, dashIdx) : norm;
  const preStr = dashIdx >= 0 ? norm.slice(dashIdx + 1) : '';
  const rawNums = coreStr.split('.').map((n) => {
    const parsed = Number.parseInt(n, 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  });
  return {
    core: [rawNums[0] ?? 0, rawNums[1] ?? 0, rawNums[2] ?? 0],
    pre: preStr ? preStr.split('.') : [],
  };
}

export function compareVersions(a: string, b: string): number {
  const pa = parseSemverParts(a);
  const pb = parseSemverParts(b);

  for (let i = 0; i < 3; i++) {
    if (pa.core[i] !== pb.core[i]) {
      return pa.core[i] > pb.core[i] ? 1 : -1;
    }
  }

  // No prerelease > has prerelease (e.g. 1.3.0 > 1.3.0-beta.1)
  if (pa.pre.length === 0 && pb.pre.length === 0) return 0;
  if (pa.pre.length === 0) return 1;
  if (pb.pre.length === 0) return -1;

  const maxLen = Math.max(pa.pre.length, pb.pre.length);
  for (let i = 0; i < maxLen; i++) {
    const sa = pa.pre[i];
    const sb = pb.pre[i];
    if (sa === undefined) return -1;
    if (sb === undefined) return 1;
    if (sa === sb) continue;
    const na = /^\d+$/.test(sa) ? Number.parseInt(sa, 10) : null;
    const nb = /^\d+$/.test(sb) ? Number.parseInt(sb, 10) : null;
    if (na !== null && nb !== null) return na > nb ? 1 : -1;
    if (na !== null) return -1;
    if (nb !== null) return 1;
    return sa > sb ? 1 : -1;
  }
  return 0;
}

export function shouldRunAutoCheck(
  lastCheckedAt: string | null,
  nowMs: number = Date.now(),
  cooldownMs: number = UPDATE_CHECK_COOLDOWN_MS
): boolean {
  if (!lastCheckedAt) return true;
  const parsed = Date.parse(lastCheckedAt);
  if (!Number.isFinite(parsed)) return true;
  return nowMs - parsed >= cooldownMs;
}

export function detectInstallKind(params: {
  platform: string;
  arch: string;
  portableExecutableFile?: string;
  execPath: string;
  fileExists: (p: string) => boolean;
}): UpdateInstallKind {
  if (params.platform === 'win32') {
    if (params.portableExecutableFile && params.portableExecutableFile.trim()) {
      return 'win-portable';
    }
    const dir = path.win32.dirname(params.execPath);
    const uninstallCandidates = [
      path.win32.join(dir, 'Uninstall DeskSill.exe'),
      path.win32.join(dir, 'unins000.exe'),
    ];
    if (uninstallCandidates.some((p) => params.fileExists(p))) {
      return 'win-setup';
    }
    return 'win-zip';
  }
  if (params.platform === 'darwin') {
    return params.arch === 'arm64' ? 'mac-arm64' : 'mac-x64';
  }
  return 'unsupported';
}

export function parseSha256Sums(content: string): Map<string, string> {
  const map = new Map<string, string>();
  const lines = String(content || '').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const match = line.match(/^([a-fA-F0-9]{64})\s+\*?(.+)$/);
    if (!match) continue;
    const hash = match[1].toLowerCase();
    const rawName = match[2].trim().replace(/^\.\//, '');
    const baseName = rawName.split(/[\\/]/).pop() || '';
    if (baseName) {
      map.set(baseName, hash);
      map.set(baseName.toLowerCase(), hash);
    }
  }
  return map;
}

export function selectAssetForInstallKind(
  assets: UpdateReleaseAsset[],
  installKind: UpdateInstallKind
): UpdateReleaseAsset | null {
  if (installKind === 'unsupported' || assets.length === 0) return null;
  const find = (re: RegExp) => assets.find((a) => re.test(a.name)) ?? null;

  switch (installKind) {
    case 'win-portable':
      return find(/-portable\.exe$/i);
    case 'win-setup':
      return find(/-setup\.exe$/i);
    case 'win-zip':
      return find(/-win-x64\.zip$/i) ?? find(/-win-.*\.zip$/i);
    case 'mac-arm64':
      return find(/-mac-arm64\.zip$/i) ?? find(/-mac-arm64\.dmg$/i);
    case 'mac-x64':
      return find(/-mac-x64\.zip$/i) ?? find(/-mac-x64\.dmg$/i);
    default:
      return null;
  }
}

export function isAllowedDownloadUrl(rawUrl: string): boolean {
  if (!rawUrl || rawUrl.includes('\\')) return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    if (parsed.hostname.toLowerCase() !== 'github.com') return false;
    const rawPath = parsed.pathname;
    let decodedPath: string;
    try {
      decodedPath = decodeURIComponent(rawPath);
    } catch {
      return false;
    }
    if (decodedPath.includes('\\')) return false;
    if (rawPath.split('/').some((seg) => seg === '..')) return false;
    if (decodedPath.split('/').some((seg) => seg === '..')) return false;
    return ALLOWED_RELEASE_PATH_RE.test(rawPath) && ALLOWED_RELEASE_PATH_RE.test(decodedPath);
  } catch {
    return false;
  }
}

export function isAllowedReleaseAssetUrl(rawUrl: string): boolean {
  if (!isAllowedDownloadUrl(rawUrl)) return false;
  try {
    const parsed = new URL(rawUrl);
    return ALLOWED_RELEASE_ASSET_PATH_RE.test(parsed.pathname);
  } catch {
    return false;
  }
}

export function selectConsensusSha256(
  hashes: Array<string | null | undefined>,
  minQuorum = 2
): string | null {
  const counts = new Map<string, number>();
  for (const h of hashes) {
    if (typeof h !== 'string') continue;
    const norm = h.trim().toLowerCase();
    if (!SHA256_RE.test(norm)) continue;
    counts.set(norm, (counts.get(norm) || 0) + 1);
  }
  for (const [hash, count] of counts.entries()) {
    if (count >= minQuorum) return hash;
  }
  return null;
}

export function selectConsensusManifest(
  manifests: UpdateReleaseInfo[],
  minQuorum = 2
): UpdateReleaseInfo | null {
  const groups = new Map<string, { count: number; sample: UpdateReleaseInfo }>();
  for (const m of manifests) {
    const sha = m?.asset?.sha256;
    if (typeof sha !== 'string' || !SHA256_RE.test(sha.trim())) continue;
    const key = `${m.version}|${m.asset.name.toLowerCase()}|${sha.trim().toLowerCase()}`;
    const existing = groups.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      groups.set(key, { count: 1, sample: m });
    }
  }
  for (const entry of groups.values()) {
    if (entry.count >= minQuorum) return entry.sample;
  }
  return null;
}

export function parseGithubReleasePayload(
  payload: unknown,
  installKind: UpdateInstallKind
): { release: UpdateReleaseInfo; sha256AssetUrl: string | null } | null {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  const obj = payload as Record<string, unknown>;
  const tag = typeof obj.tag_name === 'string' ? obj.tag_name.trim() : '';
  const version = normalizeVersion(tag);
  if (!isSafeSemver(version)) return null;

  const rawAssets = Array.isArray(obj.assets) ? obj.assets : [];
  const parsedAssets: UpdateReleaseAsset[] = [];
  let sha256AssetUrl: string | null = null;

  for (const item of rawAssets) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const name = typeof rec.name === 'string' ? rec.name.trim() : '';
    const downloadUrl =
      typeof rec.browser_download_url === 'string' ? rec.browser_download_url.trim() : '';
    const size = typeof rec.size === 'number' && Number.isFinite(rec.size) ? rec.size : 0;
    if (!name || !downloadUrl || !isAllowedReleaseAssetUrl(downloadUrl)) continue;
    if (/^SHA256SUMS\.txt$/i.test(name)) {
      sha256AssetUrl = downloadUrl;
      continue;
    }
    parsedAssets.push({ name, size, downloadUrl, sha256: null });
  }

  const asset = selectAssetForInstallKind(parsedAssets, installKind);
  if (!asset) return null;

  const releaseUrl =
    typeof obj.html_url === 'string' && isAllowedDownloadUrl(obj.html_url)
      ? obj.html_url
      : GITHUB_RELEASES_PAGE_URL;
  const publishedAt =
    typeof obj.published_at === 'string' && obj.published_at.trim()
      ? obj.published_at.trim()
      : new Date().toISOString();
  const releaseNotes = typeof obj.body === 'string' ? obj.body : '';

  return {
    release: {
      version,
      tag,
      publishedAt,
      releaseUrl,
      releaseNotes,
      asset,
      installKind,
    },
    sha256AssetUrl,
  };
}

export function parseLatestJsonPayload(
  payload: unknown,
  installKind: UpdateInstallKind
): UpdateReleaseInfo | null {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  const obj = payload as Record<string, unknown>;
  const rawVersion =
    typeof obj.version === 'string'
      ? obj.version
      : typeof obj.tag === 'string'
        ? obj.tag
        : '';
  const version = normalizeVersion(rawVersion);
  if (!isSafeSemver(version)) return null;
  const tag = typeof obj.tag === 'string' && obj.tag.trim() ? obj.tag.trim() : `v${version}`;

  const rawAssets = Array.isArray(obj.assets) ? obj.assets : [];
  const parsedAssets: UpdateReleaseAsset[] = [];

  for (const item of rawAssets) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const name = typeof rec.name === 'string' ? rec.name.trim() : '';
    const downloadUrl = typeof rec.downloadUrl === 'string' ? rec.downloadUrl.trim() : '';
    const size = typeof rec.size === 'number' && Number.isFinite(rec.size) ? rec.size : 0;
    const sha256 =
      typeof rec.sha256 === 'string' && /^[a-fA-F0-9]{64}$/.test(rec.sha256.trim())
        ? rec.sha256.trim().toLowerCase()
        : null;
    if (!name || !downloadUrl || !isAllowedReleaseAssetUrl(downloadUrl)) continue;
    parsedAssets.push({ name, size, downloadUrl, sha256 });
  }

  const asset = selectAssetForInstallKind(parsedAssets, installKind);
  if (!asset) return null;

  const releaseUrl =
    typeof obj.releaseUrl === 'string' && isAllowedDownloadUrl(obj.releaseUrl)
      ? obj.releaseUrl
      : GITHUB_RELEASES_PAGE_URL;
  const publishedAt =
    typeof obj.publishedAt === 'string' && obj.publishedAt.trim()
      ? obj.publishedAt.trim()
      : new Date().toISOString();
  const releaseNotes = typeof obj.releaseNotes === 'string' ? obj.releaseNotes : '';

  return {
    version,
    tag,
    publishedAt,
    releaseUrl,
    releaseNotes,
    asset,
    installKind,
  };
}

export function buildCandidateDownloadUrls(
  rawUrl: string,
  source: UpdateDownloadSource
): Array<{ url: string; label: string }> {
  if (!isAllowedDownloadUrl(rawUrl)) return [];
  const canMirror = rawUrl.startsWith('https://github.com/');
  const directEntry = { url: rawUrl, label: 'GitHub 直连' };
  const mirrorEntries = canMirror
    ? MIRROR_PREFIXES.map((prefix, idx) => ({
        url: `${prefix}${rawUrl}`,
        label: `国内加速镜像 ${idx + 1}`,
      }))
    : [];

  if (source === 'direct') {
    return [directEntry];
  }
  if (source === 'mirror') {
    return [...mirrorEntries, directEntry];
  }
  // 'auto': try direct first, then mirrors as fast fallbacks
  return [directEntry, ...mirrorEntries];
}

export function resolvePortableTargetFilename(
  currentExePath: string,
  nextVersion: string
): string {
  const dir = path.win32.dirname(currentExePath);
  const base = path.win32.basename(currentExePath);
  if (/^DeskSill-\d+\.\d+\.\d+.*-portable\.exe$/i.test(base)) {
    return path.win32.join(dir, `DeskSill-${normalizeVersion(nextVersion)}-portable.exe`);
  }
  return currentExePath;
}

export function verifyFileMagicBytes(filePath: string, expectedExt: string): boolean {
  const ext = expectedExt.toLowerCase();
  if (ext === '.dmg') return true;
  let fd: number | null = null;
  try {
    fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(2);
    const bytesRead = fs.readSync(fd, buf, 0, 2, 0);
    if (bytesRead < 2) return false;
    if (ext === '.exe') {
      return buf[0] === 0x4d && buf[1] === 0x5a; // MZ
    }
    if (ext === '.zip') {
      return buf[0] === 0x50 && buf[1] === 0x4b; // PK
    }
    return true;
  } catch {
    return false;
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore close errors
      }
    }
  }
}

export function getInstallKindLabel(kind: UpdateInstallKind): string {
  switch (kind) {
    case 'win-portable':
      return 'Windows 绿色便携版';
    case 'win-setup':
      return 'Windows 安装版';
    case 'win-zip':
      return 'Windows 绿色解压版';
    case 'mac-arm64':
      return 'macOS (Apple Silicon)';
    case 'mac-x64':
      return 'macOS (Intel)';
    default:
      return '桌面版';
  }
}
