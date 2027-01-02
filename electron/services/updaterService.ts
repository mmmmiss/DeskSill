import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { app, net, shell } from 'electron';
import type {
  UpdateDownloadSource,
  UpdateInstallKind,
  UpdateReleaseInfo,
  UpdateState,
} from '../../src/types/workbench';
import { loadConfig, updateConfig } from '../config';
import {
  GITHUB_API_LATEST_URL,
  GITHUB_LATEST_JSON_URL,
  GITHUB_RELEASES_PAGE_URL,
  MIRROR_PREFIXES,
  SHA256_RE,
  UPDATE_CHECK_COOLDOWN_MS,
  UPDATE_CHECK_INTERVAL_MS,
  buildCandidateDownloadUrls,
  compareVersions,
  detectInstallKind,
  isAllowedDownloadUrl,
  isSafeSemver,
  normalizeVersion,
  parseGithubReleasePayload,
  parseLatestJsonPayload,
  parseSha256Sums,
  resolvePortableTargetFilename,
  selectConsensusManifest,
  selectConsensusSha256,
  shouldRunAutoCheck,
  verifyFileMagicBytes,
} from './updaterUtils';

const MIN_VALID_PACKAGE_BYTES = 1 * 1024 * 1024; // 1 MB
const CONNECT_TIMEOUT_MS = 12_000;
const STALL_TIMEOUT_MS = 20_000;
const STARTUP_CHECK_DELAY_MS = 5_000;

export interface UpdaterServiceOptions {
  onStateChanged: (state: UpdateState) => void;
  prepareBeforeInstallQuit: () => Promise<void>;
  getAppVersion?: () => string;
  isPackaged?: boolean;
}

function computeFileSha256(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex').toLowerCase()));
    stream.on('error', reject);
  });
}

async function renameWithRetry(partPath: string, targetPath: string): Promise<void> {
  const retryCodes = new Set(['EPERM', 'EBUSY', 'EACCES']);
  for (let attempt = 1; attempt <= 6; attempt++) {
    try {
      if (fs.existsSync(targetPath)) {
        fs.unlinkSync(targetPath);
      }
      fs.renameSync(partPath, targetPath);
      return;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code && retryCodes.has(code) && attempt < 6) {
        await new Promise((r) => setTimeout(r, 120 * attempt));
        continue;
      }
      throw err;
    }
  }
}

function canWriteDirectory(dir: string): boolean {
  try {
    const probe = path.join(dir, `.desksill-write-test-${process.pid}-${Date.now()}`);
    fs.writeFileSync(probe, 'ok', 'utf-8');
    fs.unlinkSync(probe);
    return true;
  } catch {
    return false;
  }
}

function removeFileQuietly(filePath: string | null | undefined): void {
  if (!filePath) return;
  try {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {
    // ignore cleanup error
  }
}

export class UpdaterService {
  private readonly onStateChanged: (state: UpdateState) => void;
  private readonly prepareBeforeInstallQuit: () => Promise<void>;
  private readonly getAppVersion: () => string;
  private readonly isPackaged: boolean;
  private readonly installKind: UpdateInstallKind;
  private state: UpdateState;
  private startupTimer: NodeJS.Timeout | null = null;
  private intervalTimer: NodeJS.Timeout | null = null;
  private downloadAbort: AbortController | null = null;
  private downloadGeneration = 0;
  private cancelRequested = false;

  constructor(options: UpdaterServiceOptions) {
    this.onStateChanged = options.onStateChanged;
    this.prepareBeforeInstallQuit = options.prepareBeforeInstallQuit;
    this.getAppVersion = options.getAppVersion ?? (() => app.getVersion());
    this.isPackaged = options.isPackaged ?? app.isPackaged;
    this.installKind = detectInstallKind({
      platform: process.platform,
      arch: process.arch,
      portableExecutableFile: process.env.PORTABLE_EXECUTABLE_FILE,
      execPath: process.execPath,
      fileExists: (p) => fs.existsSync(p),
    });

    const cfgUpdates = loadConfig().updates;
    this.state = {
      status: 'idle',
      currentVersion: normalizeVersion(this.getAppVersion()),
      installKind: this.installKind,
      isPackaged: this.isPackaged,
      release: null,
      progress: null,
      downloadedFilePath: null,
      error: null,
      lastCheckedAt: cfgUpdates?.lastCheckedAt ?? null,
      skippedVersion: cfgUpdates?.skippedVersion ?? null,
    };
  }

  getState(): UpdateState {
    const cfgUpdates = loadConfig().updates;
    return {
      ...this.state,
      lastCheckedAt: cfgUpdates?.lastCheckedAt ?? this.state.lastCheckedAt,
      skippedVersion: cfgUpdates?.skippedVersion ?? this.state.skippedVersion,
    };
  }

  private setState(patch: Partial<UpdateState>, emit = true): UpdateState {
    this.state = { ...this.state, ...patch };
    const snapshot = this.getState();
    if (emit) {
      this.onStateChanged(snapshot);
    }
    return snapshot;
  }

  startAutoSchedule(): void {
    this.dispose();
    this.startupTimer = setTimeout(() => {
      const cfg = loadConfig().updates;
      if (!cfg.autoCheck) return;
      if (!shouldRunAutoCheck(cfg.lastCheckedAt, Date.now(), UPDATE_CHECK_COOLDOWN_MS)) return;
      this.checkForUpdates({ manual: false }).catch(() => {});
    }, STARTUP_CHECK_DELAY_MS);

    this.intervalTimer = setInterval(() => {
      const cfg = loadConfig().updates;
      if (!cfg.autoCheck) return;
      if (!shouldRunAutoCheck(cfg.lastCheckedAt, Date.now(), UPDATE_CHECK_COOLDOWN_MS)) return;
      this.checkForUpdates({ manual: false }).catch(() => {});
    }, UPDATE_CHECK_INTERVAL_MS);
  }

  dispose(): void {
    if (this.startupTimer) {
      clearTimeout(this.startupTimer);
      this.startupTimer = null;
    }
    if (this.intervalTimer) {
      clearInterval(this.intervalTimer);
      this.intervalTimer = null;
    }
    if (this.downloadAbort) {
      this.downloadGeneration++;
      this.cancelRequested = true;
      this.downloadAbort.abort();
      this.downloadAbort = null;
    }
  }

  private async fetchWithTimeout(
    url: string,
    timeoutMs: number,
    headers: Record<string, string> = {}
  ): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await net.fetch(url, {
        method: 'GET',
        headers: {
          'User-Agent': `DeskSill/${this.state.currentVersion}`,
          ...headers,
        },
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  private async fetchVerifiedSha256(
    sha256AssetUrl: string,
    assetName: string,
    source: UpdateDownloadSource
  ): Promise<string | null> {
    if (!isAllowedDownloadUrl(sha256AssetUrl)) return null;

    const parseHash = (text: string): string | null => {
      const sums = parseSha256Sums(text);
      const expected = sums.get(assetName) ?? sums.get(assetName.toLowerCase()) ?? null;
      return expected && SHA256_RE.test(expected) ? expected.toLowerCase() : null;
    };

    const fetchDirect = async (): Promise<string | null> => {
      try {
        const sumRes = await this.fetchWithTimeout(sha256AssetUrl, 8_000);
        if (!sumRes.ok) return null;
        return parseHash(await sumRes.text());
      } catch {
        return null;
      }
    };

    const fetchMirrorConsensus = async (): Promise<string | null> => {
      const results = await Promise.allSettled(
        MIRROR_PREFIXES.map(async (prefix) => {
          const sumRes = await this.fetchWithTimeout(`${prefix}${sha256AssetUrl}`, 8_000);
          if (!sumRes.ok) return null;
          return parseHash(await sumRes.text());
        })
      );
      const hashes = results.map((r) => (r.status === 'fulfilled' ? r.value : null));
      return selectConsensusSha256(hashes, 2);
    };

    if (source === 'direct') {
      return fetchDirect();
    }
    if (source === 'mirror') {
      return (await fetchMirrorConsensus()) ?? (await fetchDirect());
    }
    return (await fetchDirect()) ?? (await fetchMirrorConsensus());
  }

  private async fetchVerifiedLatestJson(source: UpdateDownloadSource): Promise<UpdateReleaseInfo> {
    const fetchDirect = async (): Promise<{
      manifest: UpdateReleaseInfo | null;
      err: unknown;
    }> => {
      try {
        const res = await this.fetchWithTimeout(GITHUB_LATEST_JSON_URL, 10_000, {
          Accept: 'application/json',
        });
        if (!res.ok) return { manifest: null, err: new Error(`HTTP ${res.status}`) };
        const json = await res.json();
        const parsed = parseLatestJsonPayload(json, this.installKind);
        if (!parsed) return { manifest: null, err: new Error('Manifest has no matching asset') };
        return { manifest: parsed, err: null };
      } catch (err) {
        return { manifest: null, err };
      }
    };

    const fetchMirrorConsensus = async (): Promise<{
      manifest: UpdateReleaseInfo | null;
      hadValidResponses: boolean;
      err: unknown;
    }> => {
      let lastErr: unknown = new Error('Unable to fetch latest release manifest from mirrors');
      const results = await Promise.allSettled(
        MIRROR_PREFIXES.map(async (prefix) => {
          const res = await this.fetchWithTimeout(`${prefix}${GITHUB_LATEST_JSON_URL}`, 10_000, {
            Accept: 'application/json',
          });
          if (!res.ok) {
            throw new Error(`HTTP ${res.status}`);
          }
          const json = await res.json();
          const parsed = parseLatestJsonPayload(json, this.installKind);
          if (!parsed) {
            throw new Error('Manifest has no matching asset');
          }
          return parsed;
        })
      );
      const validManifests: UpdateReleaseInfo[] = [];
      for (const r of results) {
        if (r.status === 'fulfilled') {
          validManifests.push(r.value);
        } else {
          lastErr = r.reason;
        }
      }
      const consensus = selectConsensusManifest(validManifests, 2);
      if (consensus) {
        return { manifest: consensus, hadValidResponses: true, err: null };
      }
      return {
        manifest: null,
        hadValidResponses: validManifests.length > 0,
        err:
          validManifests.length > 0
            ? new Error('多个镜像源返回的版本校验值不一致，已拒绝更新以保障安全')
            : lastErr,
      };
    };

    if (source === 'direct') {
      const d = await fetchDirect();
      if (d.manifest) return d.manifest;
      throw d.err ?? new Error('Unable to fetch latest release manifest');
    }

    if (source === 'mirror') {
      const m = await fetchMirrorConsensus();
      if (m.manifest) return m.manifest;
      const d = await fetchDirect();
      if (d.manifest) return d.manifest;
      if (m.hadValidResponses) throw m.err;
      throw d.err ?? m.err ?? new Error('Unable to fetch latest release manifest');
    }

    // 'auto': direct first, then mirror consensus
    const d = await fetchDirect();
    if (d.manifest) return d.manifest;
    const m = await fetchMirrorConsensus();
    if (m.manifest) return m.manifest;
    throw m.hadValidResponses ? m.err : (d.err ?? m.err ?? new Error('Unable to fetch latest release manifest'));
  }

  private async fetchLatestRelease(source: UpdateDownloadSource): Promise<UpdateReleaseInfo> {
    // 1. Try GitHub Releases API first (rich release notes + exact published_at)
    try {
      const apiRes = await this.fetchWithTimeout(GITHUB_API_LATEST_URL, 10_000, {
        Accept: 'application/vnd.github+json',
      });
      if (apiRes.ok) {
        const json = await apiRes.json();
        const parsed = parseGithubReleasePayload(json, this.installKind);
        if (parsed) {
          if (parsed.sha256AssetUrl) {
            const verifiedHash = await this.fetchVerifiedSha256(
              parsed.sha256AssetUrl,
              parsed.release.asset.name,
              source
            );
            if (verifiedHash) {
              parsed.release.asset.sha256 = verifiedHash;
            }
          }
          // If SHA256SUMS.txt failed to yield a verified hash, try enriching from verified latest.json
          if (!parsed.release.asset.sha256 || !SHA256_RE.test(parsed.release.asset.sha256)) {
            try {
              const manifest = await this.fetchVerifiedLatestJson(source);
              if (
                manifest.version === parsed.release.version &&
                manifest.asset.name.toLowerCase() === parsed.release.asset.name.toLowerCase() &&
                manifest.asset.sha256 &&
                SHA256_RE.test(manifest.asset.sha256)
              ) {
                parsed.release.asset.sha256 = manifest.asset.sha256.toLowerCase();
              }
            } catch {
              // leave sha256 unset so downstream verification fails closed
            }
          }
          return parsed.release;
        }
      }
    } catch {
      // fall through to latest.json manifest
    }

    // 2. Fallback to verified latest.json (direct GitHub or >=2-of-3 mirror quorum)
    return this.fetchVerifiedLatestJson(source);
  }

  private getUpdaterTempDir(): string {
    const dir = path.join(app.getPath('temp'), 'desksill-updater');
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  async checkForUpdates(options?: { manual?: boolean }): Promise<UpdateState> {
    const manual = Boolean(options?.manual);
    if (
      this.state.status === 'checking' ||
      this.state.status === 'downloading' ||
      this.state.status === 'verifying' ||
      this.state.status === 'installing'
    ) {
      return this.getState();
    }

    const cfg = loadConfig().updates;
    const prevState = this.state;
    if (manual) {
      this.setState({ status: 'checking', error: null });
    } else {
      this.state = { ...this.state, status: 'checking', error: null };
    }

    try {
      const release = await this.fetchLatestRelease(cfg.downloadSource);
      const checkedAt = new Date().toISOString();
      const latestUpdatesCfg = loadConfig().updates;
      updateConfig({ updates: { ...latestUpdatesCfg, lastCheckedAt: checkedAt } });

      if (compareVersions(release.version, this.state.currentVersion) <= 0) {
        return this.setState(
          {
            status: manual ? 'up-to-date' : 'idle',
            release: null,
            progress: null,
            downloadedFilePath: null,
            error: null,
            lastCheckedAt: checkedAt,
          },
          manual || prevState.status !== 'idle'
        );
      }

      // Respect skipped version during silent background checks
      if (!manual && cfg.skippedVersion && cfg.skippedVersion === release.version) {
        return this.setState(
          {
            status: 'idle',
            release,
            error: null,
            lastCheckedAt: checkedAt,
            skippedVersion: cfg.skippedVersion,
          },
          false
        );
      }

      // Reuse already-downloaded file only if valid and SHA-256 verified
      const safeVersion = isSafeSemver(release.version) ? normalizeVersion(release.version) : 'latest';
      const ext = path.extname(release.asset.name).toLowerCase() || '.exe';
      const cachedPath = path.join(
        this.getUpdaterTempDir(),
        `DeskSill-${safeVersion}-${this.installKind}${ext}`
      );
      if (fs.existsSync(cachedPath) && release.asset.sha256 && SHA256_RE.test(release.asset.sha256)) {
        try {
          const stat = fs.statSync(cachedPath);
          const hashOk =
            (await computeFileSha256(cachedPath)) === release.asset.sha256.toLowerCase();
          if (stat.size >= MIN_VALID_PACKAGE_BYTES && verifyFileMagicBytes(cachedPath, ext) && hashOk) {
            return this.setState({
              status: 'ready',
              release,
              progress: null,
              downloadedFilePath: cachedPath,
              error: null,
              lastCheckedAt: checkedAt,
            });
          }
        } catch {
          removeFileQuietly(cachedPath);
        }
      }

      return this.setState({
        status: 'available',
        release,
        progress: null,
        downloadedFilePath: null,
        error: null,
        lastCheckedAt: checkedAt,
      });
    } catch {
      if (!manual) {
        // Silent background checks NEVER disturb offline users
        this.state = { ...prevState, status: prevState.status === 'checking' ? 'idle' : prevState.status };
        return this.getState();
      }
      return this.setState({
        status: 'error',
        error: '检查更新失败，请检查网络连接或稍后重试（也可直接前往 GitHub Releases 查看）',
      });
    }
  }

  async downloadUpdate(options?: { source?: UpdateDownloadSource }): Promise<UpdateState> {
    if (
      this.state.status === 'downloading' ||
      this.state.status === 'verifying' ||
      this.state.status === 'installing'
    ) {
      return this.getState();
    }
    const release = this.state.release;
    if (!release) {
      return this.setState({
        status: 'error',
        error: '未找到可下载的新版本信息，请重新检查更新。',
      });
    }

    const cfg = loadConfig().updates;
    const effectiveSource: UpdateDownloadSource = options?.source ?? cfg.downloadSource ?? 'auto';
    if (options?.source && options.source !== cfg.downloadSource) {
      updateConfig({ updates: { ...cfg, downloadSource: options.source } });
    }

    // Fail closed if release metadata does not carry a valid SHA-256 digest
    if (!release.asset.sha256 || !SHA256_RE.test(release.asset.sha256)) {
      return this.setState({
        status: 'error',
        progress: null,
        error: '未获取到发布校验值（SHA-256），已中止安装以保护安全',
      });
    }

    const safeVersion = isSafeSemver(release.version) ? normalizeVersion(release.version) : 'latest';
    const ext = path.extname(release.asset.name).toLowerCase() || '.exe';
    const tempDir = this.getUpdaterTempDir();
    const targetPath = path.join(tempDir, `DeskSill-${safeVersion}-${this.installKind}${ext}`);

    const candidates = buildCandidateDownloadUrls(release.asset.downloadUrl, effectiveSource);
    if (candidates.length === 0) {
      return this.setState({
        status: 'error',
        error: '下载链接未通过安全域名校验，请前往 GitHub Releases 手动下载。',
      });
    }

    const gen = ++this.downloadGeneration;
    const partPath = `${targetPath}.${gen}.part`;
    this.cancelRequested = false;
    this.setState({
      status: 'downloading',
      error: null,
      downloadedFilePath: null,
      progress: {
        percent: 0,
        transferredBytes: 0,
        totalBytes: release.asset.size || 0,
        bytesPerSecond: 0,
        sourceLabel: candidates[0].label,
      },
    });

    let lastError = '所有下载线路暂时不可用，请稍后重试或点击「浏览器下载」。';
    let downloadSucceeded = false;

    for (const candidate of candidates) {
      if (this.cancelRequested || gen !== this.downloadGeneration) break;
      removeFileQuietly(partPath);
      const controller = new AbortController();
      this.downloadAbort = controller;

      let connectTimer: NodeJS.Timeout | null = setTimeout(
        () => controller.abort(),
        CONNECT_TIMEOUT_MS
      );
      let stallTimer: NodeJS.Timeout | null = null;
      const clearTimers = () => {
        if (connectTimer) {
          clearTimeout(connectTimer);
          connectTimer = null;
        }
        if (stallTimer) {
          clearTimeout(stallTimer);
          stallTimer = null;
        }
      };

      const resetStallTimer = () => {
        if (stallTimer) clearTimeout(stallTimer);
        stallTimer = setTimeout(() => controller.abort(), STALL_TIMEOUT_MS);
      };

      let writeStream: fs.WriteStream | null = null;
      let streamError: Error | null = null;
      try {
        if (gen !== this.downloadGeneration) break;
        this.setState({
          progress: {
            percent: 0,
            transferredBytes: 0,
            totalBytes: release.asset.size || 0,
            bytesPerSecond: 0,
            sourceLabel: candidate.label,
          },
        });

        const res = await net.fetch(candidate.url, {
          method: 'GET',
          headers: { 'User-Agent': `DeskSill/${this.state.currentVersion}` },
          signal: controller.signal,
        });

        if (connectTimer) {
          clearTimeout(connectTimer);
          connectTimer = null;
        }

        if (gen !== this.downloadGeneration) break;
        if (!res.ok || !res.body) {
          lastError = `${candidate.label} 返回异常状态 (${res.status})`;
          continue;
        }

        const headerLen = Number.parseInt(res.headers.get('content-length') || '0', 10);
        const totalBytes =
          headerLen > 0 ? headerLen : release.asset.size > 0 ? release.asset.size : 0;

        writeStream = fs.createWriteStream(partPath);
        writeStream.on('error', (err) => {
          streamError = err;
          try {
            controller.abort();
          } catch {
            // ignore
          }
        });

        const reader = res.body.getReader();
        let transferredBytes = 0;
        const startTime = Date.now();
        let lastEmitTime = 0;

        resetStallTimer();
        while (true) {
          if (streamError) throw streamError;
          if (gen !== this.downloadGeneration) {
            try {
              await reader.cancel();
            } catch {
              // ignore
            }
            break;
          }
          const { done, value } = await reader.read();
          if (done) break;
          if (streamError) throw streamError;
          if (!value || value.byteLength === 0) continue;
          resetStallTimer();
          transferredBytes += value.byteLength;

          const canContinue = writeStream.write(Buffer.from(value));
          if (!canContinue) {
            await new Promise<void>((resolve, reject) => {
              if (streamError) {
                reject(streamError);
                return;
              }
              const onDrain = () => {
                writeStream?.off('error', onErr);
                resolve();
              };
              const onErr = (err: Error) => {
                writeStream?.off('drain', onDrain);
                reject(err);
              };
              writeStream?.once('drain', onDrain);
              writeStream?.once('error', onErr);
            });
          }

          if (gen !== this.downloadGeneration) break;
          const now = Date.now();
          if (now - lastEmitTime >= 150) {
            lastEmitTime = now;
            const elapsedSec = Math.max(0.25, (now - startTime) / 1000);
            const percent =
              totalBytes > 0 ? Math.min(99, Math.round((transferredBytes / totalBytes) * 100)) : 0;
            this.setState({
              progress: {
                percent,
                transferredBytes,
                totalBytes,
                bytesPerSecond: Math.round(transferredBytes / elapsedSec),
                sourceLabel: candidate.label,
              },
            });
          }
        }

        if (gen !== this.downloadGeneration) {
          try {
            writeStream.destroy();
          } catch {
            // ignore
          }
          writeStream = null;
          removeFileQuietly(partPath);
          break;
        }
        if (streamError) throw streamError;

        await new Promise<void>((resolve, reject) => {
          if (streamError) {
            reject(streamError);
            return;
          }
          writeStream!.once('finish', () => resolve());
          writeStream!.once('error', (err) => reject(err));
          writeStream!.end();
        });
        writeStream = null;

        clearTimers();
        if (gen !== this.downloadGeneration) {
          removeFileQuietly(partPath);
          break;
        }
        await renameWithRetry(partPath, targetPath);
        downloadSucceeded = true;
        break;
      } catch (err) {
        clearTimers();
        if (writeStream) {
          try {
            writeStream.destroy();
          } catch {
            // ignore
          }
          writeStream = null;
        }
        removeFileQuietly(partPath);
        if (gen !== this.downloadGeneration) {
          return this.getState();
        }
        if (this.cancelRequested) break;
        const effectiveErr = streamError || err;
        const msg = effectiveErr instanceof Error ? effectiveErr.message : '网络中断';
        lastError = `${candidate.label} 下载中断（${msg}）`;
      } finally {
        clearTimers();
        if (gen === this.downloadGeneration && this.downloadAbort === controller) {
          this.downloadAbort = null;
        }
      }
    }

    if (gen !== this.downloadGeneration) {
      removeFileQuietly(partPath);
      return this.getState();
    }

    if (this.cancelRequested) {
      removeFileQuietly(partPath);
      this.cancelRequested = false;
      return this.setState({
        status: 'available',
        progress: null,
        error: null,
      });
    }

    if (!downloadSucceeded) {
      removeFileQuietly(partPath);
      return this.setState({
        status: 'error',
        progress: null,
        error: lastError,
      });
    }

    // Verify integrity
    this.setState({
      status: 'verifying',
      progress: {
        percent: 100,
        transferredBytes: release.asset.size || 0,
        totalBytes: release.asset.size || 0,
        bytesPerSecond: 0,
        sourceLabel: '正在校验文件完整性',
      },
    });

    try {
      const stat = fs.statSync(targetPath);
      if (stat.size < MIN_VALID_PACKAGE_BYTES || !verifyFileMagicBytes(targetPath, ext)) {
        removeFileQuietly(targetPath);
        return this.setState({
          status: 'error',
          progress: null,
          error: '下载的安装包不完整或格式异常，已自动清理，请切换线路重试。',
        });
      }

      if (!release.asset.sha256 || !SHA256_RE.test(release.asset.sha256)) {
        removeFileQuietly(targetPath);
        return this.setState({
          status: 'error',
          progress: null,
          error: '未获取到发布校验值（SHA-256），已中止安装以保护安全',
        });
      }

      const actualHash = await computeFileSha256(targetPath);
      if (gen !== this.downloadGeneration) {
        return this.getState();
      }
      if (actualHash !== release.asset.sha256.toLowerCase()) {
        removeFileQuietly(targetPath);
        return this.setState({
          status: 'error',
          progress: null,
          error: '文件完整性校验失败（SHA256 不匹配），已自动清理，请切换线路重试。',
        });
      }

      return this.setState({
        status: 'ready',
        progress: null,
        downloadedFilePath: targetPath,
        error: null,
      });
    } catch {
      if (gen !== this.downloadGeneration) {
        return this.getState();
      }
      removeFileQuietly(targetPath);
      return this.setState({
        status: 'error',
        progress: null,
        error: '校验安装包时出错，请重试或前往 GitHub Releases 下载。',
      });
    }
  }

  cancelDownload(): UpdateState {
    if (this.state.status !== 'downloading') {
      return this.getState();
    }
    this.downloadGeneration++;
    this.cancelRequested = true;
    if (this.downloadAbort) {
      this.downloadAbort.abort();
      this.downloadAbort = null;
    }
    return this.setState({
      status: this.state.release ? 'available' : 'idle',
      progress: null,
      error: null,
    });
  }

  async installAndRestart(): Promise<{ ok: boolean; revealedPath?: string; message?: string }> {
    const filePath = this.state.downloadedFilePath;
    const release = this.state.release;
    if (this.state.status !== 'ready' || !filePath || !release || !fs.existsSync(filePath)) {
      return { ok: false, message: '未找到已校验的安装包，请重新下载。' };
    }

    // Protect dev environment from overwriting electron.exe
    if (!this.isPackaged) {
      shell.showItemInFolder(filePath);
      return {
        ok: false,
        revealedPath: filePath,
        message: '开发调试模式下已完成下载与 SHA256 校验，为保护开发环境未执行覆盖替换，已为你定位安装包。',
      };
    }

    const tempDir = this.getUpdaterTempDir();
    const ext = path.extname(filePath).toLowerCase();

    if (this.installKind === 'win-portable') {
      const oldExe = process.env.PORTABLE_EXECUTABLE_FILE || '';
      if (!oldExe || !fs.existsSync(oldExe) || !canWriteDirectory(path.dirname(oldExe))) {
        shell.showItemInFolder(filePath);
        return {
          ok: false,
          revealedPath: filePath,
          message: '当前目录暂无写入权限，已为你定位新版本便携包，请手动替换启动。',
        };
      }
      const finalExe = resolvePortableTargetFilename(oldExe, release.version);
      const scriptPath = path.join(tempDir, 'apply-win-portable.ps1');
      const psScript = [
        "$ErrorActionPreference = 'Stop'",
        '$pidToWait = [int]$env:DESKSILL_UPD_PID',
        '$src = $env:DESKSILL_UPD_SRC',
        '$old = $env:DESKSILL_UPD_OLD',
        '$final = $env:DESKSILL_UPD_FINAL',
        'for ($i = 0; $i -lt 50; $i++) {',
        '  if (-not (Get-Process -Id $pidToWait -ErrorAction SilentlyContinue)) { break }',
        '  Start-Sleep -Milliseconds 500',
        '}',
        'Start-Sleep -Milliseconds 400',
        '$finalDir = Split-Path -Parent $final',
        '$tmp = Join-Path $finalDir "DeskSill-update-new.tmp.exe"',
        '$bak = "$old.bak"',
        'Copy-Item -LiteralPath $src -Destination $tmp -Force',
        '$moved = $false',
        'for ($i = 0; $i -lt 40; $i++) {',
        '  try {',
        '    if (Test-Path -LiteralPath $bak) { Remove-Item -LiteralPath $bak -Force -ErrorAction SilentlyContinue }',
        '    if (Test-Path -LiteralPath $old) { Move-Item -LiteralPath $old -Destination $bak -Force }',
        '    $moved = $true',
        '    break',
        '  } catch {',
        '    Start-Sleep -Milliseconds 500',
        '  }',
        '}',
        'if (-not $moved) {',
        '  Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue',
        '  exit 1',
        '}',
        'try {',
        '  if ((Test-Path -LiteralPath $final) -and ($final -ne $old)) {',
        '    Remove-Item -LiteralPath $final -Force -ErrorAction SilentlyContinue',
        '  }',
        '  Move-Item -LiteralPath $tmp -Destination $final -Force',
        '  Remove-Item -LiteralPath $bak -Force -ErrorAction SilentlyContinue',
        '  Remove-Item -LiteralPath $src -Force -ErrorAction SilentlyContinue',
        '  Start-Process -FilePath $final',
        '} catch {',
        '  if ((Test-Path -LiteralPath $bak) -and (-not (Test-Path -LiteralPath $old))) {',
        '    Move-Item -LiteralPath $bak -Destination $old -Force -ErrorAction SilentlyContinue',
        '  }',
        '  Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue',
        '  Start-Process -FilePath $old -ErrorAction SilentlyContinue',
        '  exit 1',
        '}',
      ].join('\r\n');
      fs.writeFileSync(scriptPath, psScript, 'utf-8');

      this.setState({ status: 'installing' });
      await this.prepareBeforeInstallQuit();

      spawn(
        'powershell.exe',
        ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', scriptPath],
        {
          detached: true,
          stdio: 'ignore',
          windowsHide: true,
          env: {
            ...process.env,
            DESKSILL_UPD_PID: String(process.pid),
            DESKSILL_UPD_SRC: filePath,
            DESKSILL_UPD_OLD: oldExe,
            DESKSILL_UPD_FINAL: finalExe,
          },
        }
      ).unref();
      this.scheduleQuit();
      return { ok: true };
    }

    if (this.installKind === 'win-setup') {
      const scriptPath = path.join(tempDir, 'apply-win-setup.ps1');
      const psScript = [
        "$ErrorActionPreference = 'SilentlyContinue'",
        '$pidToWait = [int]$env:DESKSILL_UPD_PID',
        '$src = $env:DESKSILL_UPD_SRC',
        '$launch = $env:DESKSILL_UPD_LAUNCH',
        'for ($i = 0; $i -lt 50; $i++) {',
        '  if (-not (Get-Process -Id $pidToWait -ErrorAction SilentlyContinue)) { break }',
        '  Start-Sleep -Milliseconds 500',
        '}',
        'Start-Sleep -Milliseconds 400',
        'Start-Process -FilePath $src -ArgumentList "/S" -Wait',
        'if ($launch -and (Test-Path -LiteralPath $launch)) { Start-Process -FilePath $launch }',
        'Remove-Item -LiteralPath $src -Force -ErrorAction SilentlyContinue',
      ].join('\r\n');
      fs.writeFileSync(scriptPath, psScript, 'utf-8');

      this.setState({ status: 'installing' });
      await this.prepareBeforeInstallQuit();

      spawn(
        'powershell.exe',
        ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', scriptPath],
        {
          detached: true,
          stdio: 'ignore',
          windowsHide: true,
          env: {
            ...process.env,
            DESKSILL_UPD_PID: String(process.pid),
            DESKSILL_UPD_SRC: filePath,
            DESKSILL_UPD_LAUNCH: process.execPath,
          },
        }
      ).unref();
      this.scheduleQuit();
      return { ok: true };
    }

    if (this.installKind === 'win-zip') {
      const installDir = path.dirname(process.execPath);
      if (!canWriteDirectory(installDir)) {
        shell.showItemInFolder(filePath);
        return {
          ok: false,
          revealedPath: filePath,
          message: '当前程序目录暂无写入权限，已为你定位新版本压缩包，请手动解压覆盖（不会影响 WorkbenchData 数据）。',
        };
      }
      const stageDir = path.join(tempDir, `stage-${normalizeVersion(release.version)}`);
      const scriptPath = path.join(tempDir, 'apply-win-zip.ps1');
      const psScript = [
        "$ErrorActionPreference = 'Stop'",
        '$pidToWait = [int]$env:DESKSILL_UPD_PID',
        '$src = $env:DESKSILL_UPD_SRC',
        '$dir = $env:DESKSILL_UPD_DIR',
        '$stage = $env:DESKSILL_UPD_STAGE',
        '$bak = "$stage-bak"',
        '$launch = $env:DESKSILL_UPD_LAUNCH',
        'for ($i = 0; $i -lt 50; $i++) {',
        '  if (-not (Get-Process -Id $pidToWait -ErrorAction SilentlyContinue)) { break }',
        '  Start-Sleep -Milliseconds 500',
        '}',
        'Start-Sleep -Milliseconds 500',
        'if (Test-Path -LiteralPath $stage) { Remove-Item -LiteralPath $stage -Recurse -Force -ErrorAction SilentlyContinue }',
        'if (Test-Path -LiteralPath $bak) { Remove-Item -LiteralPath $bak -Recurse -Force -ErrorAction SilentlyContinue }',
        '[System.IO.Directory]::CreateDirectory($stage) | Out-Null',
        '[System.IO.Directory]::CreateDirectory($bak) | Out-Null',
        '$extracted = $false',
        'try {',
        '  & tar.exe -xf $src -C $stage 2>$null',
        '  if ($LASTEXITCODE -eq 0) { $extracted = $true }',
        '} catch {}',
        'if (-not $extracted) {',
        '  Expand-Archive -LiteralPath $src -DestinationPath $stage -Force',
        '}',
        '$payloadRoot = $stage',
        '$stageItems = @(Get-ChildItem -LiteralPath $stage -Force)',
        'if ($stageItems.Count -eq 1 -and $stageItems[0].PSIsContainer) {',
        '  $innerExe = Join-Path $stageItems[0].FullName (Split-Path -Leaf $launch)',
        '  if (Test-Path -LiteralPath $innerExe) { $payloadRoot = $stageItems[0].FullName }',
        '}',
        '$files = @(Get-ChildItem -LiteralPath $payloadRoot -Recurse -File -Force)',
        '$copied = New-Object System.Collections.Generic.List[string]',
        'try {',
        '  foreach ($f in $files) {',
        '    $rel = $f.FullName.Substring($payloadRoot.Length).TrimStart("\\", "/")',
        '    $destFile = Join-Path $dir $rel',
        '    $destParent = Split-Path -Parent $destFile',
        '    if (-not (Test-Path -LiteralPath $destParent)) {',
        '      [System.IO.Directory]::CreateDirectory($destParent) | Out-Null',
        '    }',
        '    if (Test-Path -LiteralPath $destFile) {',
        '      $bakFile = Join-Path $bak $rel',
        '      $bakParent = Split-Path -Parent $bakFile',
        '      if (-not (Test-Path -LiteralPath $bakParent)) {',
        '        [System.IO.Directory]::CreateDirectory($bakParent) | Out-Null',
        '      }',
        '      Copy-Item -LiteralPath $destFile -Destination $bakFile -Force',
        '    }',
        '    $written = $false',
        '    for ($attempt = 0; $attempt -lt 30; $attempt++) {',
        '      try {',
        '        Copy-Item -LiteralPath $f.FullName -Destination $destFile -Force',
        '        $written = $true',
        '        break',
        '      } catch {',
        '        Start-Sleep -Milliseconds 300',
        '      }',
        '    }',
        '    if (-not $written) { throw "Failed to replace $rel" }',
        '    $copied.Add($rel)',
        '  }',
        '  Remove-Item -LiteralPath $bak -Recurse -Force -ErrorAction SilentlyContinue',
        '  Remove-Item -LiteralPath $stage -Recurse -Force -ErrorAction SilentlyContinue',
        '  Remove-Item -LiteralPath $src -Force -ErrorAction SilentlyContinue',
        '  if ($launch -and (Test-Path -LiteralPath $launch)) { Start-Process -FilePath $launch }',
        '} catch {',
        '  foreach ($rel in $copied) {',
        '    $destFile = Join-Path $dir $rel',
        '    $bakFile = Join-Path $bak $rel',
        '    if (Test-Path -LiteralPath $bakFile) {',
        '      Copy-Item -LiteralPath $bakFile -Destination $destFile -Force -ErrorAction SilentlyContinue',
        '    } else {',
        '      Remove-Item -LiteralPath $destFile -Force -ErrorAction SilentlyContinue',
        '    }',
        '  }',
        '  Remove-Item -LiteralPath $bak -Recurse -Force -ErrorAction SilentlyContinue',
        '  Remove-Item -LiteralPath $stage -Recurse -Force -ErrorAction SilentlyContinue',
        '  if ($launch -and (Test-Path -LiteralPath $launch)) { Start-Process -FilePath $launch -ErrorAction SilentlyContinue }',
        '  exit 1',
        '}',
      ].join('\r\n');
      fs.writeFileSync(scriptPath, psScript, 'utf-8');

      this.setState({ status: 'installing' });
      await this.prepareBeforeInstallQuit();

      spawn(
        'powershell.exe',
        ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', scriptPath],
        {
          detached: true,
          stdio: 'ignore',
          windowsHide: true,
          env: {
            ...process.env,
            DESKSILL_UPD_PID: String(process.pid),
            DESKSILL_UPD_SRC: filePath,
            DESKSILL_UPD_DIR: installDir,
            DESKSILL_UPD_STAGE: stageDir,
            DESKSILL_UPD_LAUNCH: process.execPath,
          },
        }
      ).unref();
      this.scheduleQuit();
      return { ok: true };
    }

    if (this.installKind === 'mac-arm64' || this.installKind === 'mac-x64') {
      const appBundlePath = path.resolve(process.execPath, '..', '..', '..');
      const canAutoReplace =
        ext === '.zip' &&
        appBundlePath.endsWith('.app') &&
        !appBundlePath.includes('/Volumes/') &&
        !appBundlePath.includes('/AppTranslocation/') &&
        canWriteDirectory(path.dirname(appBundlePath));

      if (!canAutoReplace) {
        await shell.openPath(filePath);
        shell.showItemInFolder(filePath);
        return {
          ok: false,
          revealedPath: filePath,
          message: '已为你打开新版本安装包，请将 DeskSill.app 拖入「应用程序」覆盖即可（本地数据 100% 保留）。',
        };
      }

      const stageDir = path.join(tempDir, `stage-${normalizeVersion(release.version)}`);
      const scriptPath = path.join(tempDir, 'apply-mac-zip.sh');
      const shScript = [
        '#!/bin/sh',
        'set -e',
        'PID_TO_WAIT="$DESKSILL_UPD_PID"',
        'SRC="$DESKSILL_UPD_SRC"',
        'APP="$DESKSILL_UPD_APP"',
        'STAGE="$DESKSILL_UPD_STAGE"',
        'i=0',
        'while kill -0 "$PID_TO_WAIT" 2>/dev/null && [ $i -lt 50 ]; do',
        '  sleep 0.5',
        '  i=$((i + 1))',
        'done',
        'rm -rf "$STAGE"',
        'mkdir -p "$STAGE"',
        'ditto -xk "$SRC" "$STAGE"',
        'NEW_APP="$(find "$STAGE" -maxdepth 2 -name "*.app" -type d | head -n 1)"',
        'if [ -z "$NEW_APP" ]; then exit 1; fi',
        'xattr -cr "$NEW_APP" 2>/dev/null || true',
        'BAK="${APP}.bak"',
        'rm -rf "$BAK"',
        'mv "$APP" "$BAK"',
        'if mv "$NEW_APP" "$APP"; then',
        '  rm -rf "$BAK" "$STAGE" "$SRC"',
        '  open -n "$APP"',
        'else',
        '  mv "$BAK" "$APP"',
        '  open -n "$APP" || true',
        '  exit 1',
        'fi',
      ].join('\n');
      fs.writeFileSync(scriptPath, shScript, { encoding: 'utf-8', mode: 0o755 });

      this.setState({ status: 'installing' });
      await this.prepareBeforeInstallQuit();

      spawn('/bin/sh', [scriptPath], {
        detached: true,
        stdio: 'ignore',
        env: {
          ...process.env,
          DESKSILL_UPD_PID: String(process.pid),
          DESKSILL_UPD_SRC: filePath,
          DESKSILL_UPD_APP: appBundlePath,
          DESKSILL_UPD_STAGE: stageDir,
        },
      }).unref();
      this.scheduleQuit();
      return { ok: true };
    }

    shell.showItemInFolder(filePath);
    return {
      ok: false,
      revealedPath: filePath,
      message: '当前平台暂不支持自动替换，已为你定位安装包。',
    };
  }

  private scheduleQuit(): void {
    app.quit();
    setTimeout(() => {
      app.exit(0);
    }, 2500).unref();
  }

  skipVersion(version: string | null): UpdateState {
    const clean = version && version.trim() ? normalizeVersion(version) : null;
    const cfg = loadConfig().updates;
    updateConfig({ updates: { ...cfg, skippedVersion: clean } });

    const matchesCurrentRelease =
      clean && this.state.release && normalizeVersion(this.state.release.version) === clean;

    return this.setState({
      skippedVersion: clean,
      status: matchesCurrentRelease ? 'idle' : this.state.status,
      error: matchesCurrentRelease ? null : this.state.error,
    });
  }

  async openReleasePage(): Promise<void> {
    const target =
      this.state.release?.releaseUrl && isAllowedDownloadUrl(this.state.release.releaseUrl)
        ? this.state.release.releaseUrl
        : GITHUB_RELEASES_PAGE_URL;
    await shell.openExternal(target);
  }
}
