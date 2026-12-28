import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import type { UpdateDownloadSource, UpdateInstallKind } from '../../types/workbench';
import { Modal } from './Modal';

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

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatUpdateDate(iso: string | null | undefined): string {
  if (!iso) return '尚未检查';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '尚未检查';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${day} ${hh}:${mm}`;
}

function renderInlineFormatted(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(<React.Fragment key={key++}>{text.slice(lastIndex, match.index)}</React.Fragment>);
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={key++} className="font-semibold text-txt">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={key++}
          className="px-1 py-0.5 rounded bg-card border border-border text-[11px] font-mono text-txt"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    lastIndex = match.index + token.length;
  }
  if (lastIndex < text.length) {
    parts.push(<React.Fragment key={key++}>{text.slice(lastIndex)}</React.Fragment>);
  }
  return parts;
}

const ReleaseNotesView: React.FC<{ markdown: string }> = ({ markdown }) => {
  const lines = (markdown || '').split(/\r?\n/);
  const cleaned = lines.filter((l) => l.trim().length > 0);
  if (cleaned.length === 0) {
    return <p className="text-xs text-txt-muted">此版本暂未提供详细更新说明，可前往 GitHub Releases 查看。</p>;
  }
  return (
    <div className="space-y-1.5 text-xs text-txt-secondary leading-relaxed">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trim();
        if (!line) return <div key={idx} className="h-1" />;
        if (/^#{1,3}\s+/.test(line)) {
          return (
            <div key={idx} className="text-xs font-semibold text-txt pt-1.5 first:pt-0">
              {renderInlineFormatted(line.replace(/^#{1,3}\s+/, ''))}
            </div>
          );
        }
        if (/^[-*•]\s+/.test(line)) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-primary/70 shrink-0" />
              <span className="flex-1">{renderInlineFormatted(line.replace(/^[-*•]\s+/, ''))}</span>
            </div>
          );
        }
        return <p key={idx}>{renderInlineFormatted(line)}</p>;
      })}
    </div>
  );
};

const SOURCE_OPTIONS: Array<{ id: UpdateDownloadSource; label: string }> = [
  { id: 'auto', label: '自动优选' },
  { id: 'direct', label: 'GitHub 直连' },
  { id: 'mirror', label: '国内镜像' },
];

export const UpdateModal: React.FC = () => {
  const open = useAppStore((s) => s.updateModalOpen);
  const setOpen = useAppStore((s) => s.setUpdateModalOpen);
  const updateState = useAppStore((s) => s.updateState);
  const config = useAppStore((s) => s.config);
  const updateConfig = useAppStore((s) => s.updateConfig);
  const checkForUpdates = useAppStore((s) => s.checkForUpdates);
  const downloadUpdate = useAppStore((s) => s.downloadUpdate);
  const cancelUpdateDownload = useAppStore((s) => s.cancelUpdateDownload);
  const installDownloadedUpdate = useAppStore((s) => s.installDownloadedUpdate);
  const skipUpdateVersion = useAppStore((s) => s.skipUpdateVersion);
  const openUpdateReleasePage = useAppStore((s) => s.openUpdateReleasePage);

  if (!open || !updateState) return null;

  const { status, release, progress, error, currentVersion, installKind } = updateState;
  const currentSource: UpdateDownloadSource = config?.updates?.downloadSource || 'auto';
  const busy = status === 'downloading' || status === 'verifying' || status === 'installing';

  const handleSelectSource = async (source: UpdateDownloadSource) => {
    if (!config) return;
    await updateConfig({ updates: { ...config.updates, downloadSource: source } });
  };

  const title = release ? `发现新版本 DeskSill v${release.version}` : '软件更新';
  const subtitle = release
    ? `当前 v${currentVersion} → 最新 v${release.version} · ${getInstallKindLabel(installKind)}`
    : `当前版本 v${currentVersion} · ${getInstallKindLabel(installKind)}`;

  return (
    <Modal
      open={open}
      title={title}
      subtitle={subtitle}
      maxWidthClass="max-w-xl"
      onClose={() => {
        if (status === 'installing') return;
        setOpen(false);
      }}
    >
      <div className="space-y-4">
        {/* Data Safety Banner */}
        <div className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl bg-primary-soft/70 border border-primary/20 text-xs text-txt">
          <ShieldCheck className="w-4 h-4 text-primary shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <div className="font-medium">原地无损升级 · 本地数据 100% 保留</div>
            <div className="text-txt-secondary">
              更新前自动落盘 SQLite，笔记、待办、导图、插件与壁纸完全保留；下载后自动进行 SHA256 完整性校验。
            </div>
          </div>
        </div>

        {/* Release metadata & notes */}
        {release && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-txt-muted">
              <span className="wb-badge bg-elevated border border-border text-txt-secondary font-mono">
                v{currentVersion} → v{release.version}
              </span>
              {release.publishedAt && (
                <span className="wb-badge bg-elevated border border-border text-txt-secondary">
                  发布于 {formatUpdateDate(release.publishedAt).slice(0, 10)}
                </span>
              )}
              {release.asset.size > 0 && (
                <span className="wb-badge bg-elevated border border-border text-txt-secondary">
                  {formatBytes(release.asset.size)}
                </span>
              )}
              <span className="wb-badge bg-elevated border border-border text-txt-secondary">
                {release.asset.sha256 ? '含 SHA256 校验' : '标准完整性校验'}
              </span>
            </div>

            <div className="rounded-xl bg-elevated/70 border border-border p-3.5 max-h-52 overflow-y-auto">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-txt mb-2">
                <Sparkles className="w-3.5 h-3.5 text-primary" /> 更新内容
              </div>
              <ReleaseNotesView markdown={release.releaseNotes} />
            </div>
          </div>
        )}

        {/* Download source selector */}
        {release && status !== 'ready' && status !== 'installing' && (
          <div className="flex items-center justify-between gap-3 pt-1">
            <span className="text-xs text-txt-secondary">下载线路</span>
            <div className="inline-flex p-0.5 rounded-xl bg-elevated border border-border">
              {SOURCE_OPTIONS.map((opt) => {
                const active = currentSource === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={busy}
                    onClick={() => handleSelectSource(opt.id)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium transition ${
                      active
                        ? 'bg-primary text-white shadow-sm'
                        : 'text-txt-secondary hover:text-txt disabled:opacity-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Downloading Progress */}
        {status === 'downloading' && progress && (
          <div className="rounded-xl bg-elevated border border-border p-3.5 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 font-medium text-txt">
                <Loader2 className="w-3.5 h-3.5 text-primary animate-spin" />
                正在下载（{progress.sourceLabel}）
              </span>
              <span className="font-mono font-semibold text-primary tabular-nums">
                {progress.percent}%
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-card border border-border overflow-hidden">
              <div
                className="h-full bg-primary rounded-full transition-all duration-200"
                style={{ width: `${Math.max(2, Math.min(100, progress.percent))}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-txt-muted font-mono tabular-nums">
              <span>
                {formatBytes(progress.transferredBytes)}
                {progress.totalBytes > 0 ? ` / ${formatBytes(progress.totalBytes)}` : ''}
              </span>
              <span>{progress.bytesPerSecond > 0 ? `${formatBytes(progress.bytesPerSecond)}/s` : '正在连接…'}</span>
            </div>
          </div>
        )}

        {/* Verifying */}
        {status === 'verifying' && (
          <div className="flex items-center gap-2.5 px-3.5 py-3 rounded-xl bg-elevated border border-border text-xs text-txt">
            <Loader2 className="w-4 h-4 text-primary animate-spin shrink-0" />
            <span>正在校验 SHA256 文件完整性，请稍候…</span>
          </div>
        )}

        {/* Ready */}
        {status === 'ready' && (
          <div className="flex items-start gap-2.5 px-3.5 py-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-txt">
            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <div className="font-semibold">新版本已就绪，已通过 SHA256 校验</div>
              <div className="text-txt-secondary">
                点击「立即重启并更新」即可自动完成替换并重新打开 DeskSill，所有笔记、待办、导图与插件数据完整保留。
              </div>
            </div>
          </div>
        )}

        {/* Installing */}
        {status === 'installing' && (
          <div className="flex items-center gap-2.5 px-3.5 py-3 rounded-xl bg-primary-soft border border-primary/25 text-xs text-txt">
            <Loader2 className="w-4 h-4 text-primary animate-spin shrink-0" />
            <span>正在保存数据并启动更新程序，软件即将自动重启…</span>
          </div>
        )}

        {/* Error */}
        {status === 'error' && error && (
          <div className="flex items-start gap-2.5 px-3.5 py-3 rounded-xl bg-red-500/10 border border-red-500/25 text-xs text-txt">
            <AlertCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
            <div className="flex-1">{error}</div>
          </div>
        )}

        {/* Up to date */}
        {!release && status === 'up-to-date' && (
          <div className="flex items-center gap-2.5 px-3.5 py-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-txt">
            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
            <span>当前已是最新版本 DeskSill v{currentVersion}</span>
          </div>
        )}

        {/* Footer actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
          <div className="flex items-center gap-2">
            {release && status === 'available' && (
              <button
                type="button"
                onClick={async () => {
                  await skipUpdateVersion(release.version);
                  setOpen(false);
                }}
                className="wb-btn-outline text-xs py-1.5"
              >
                跳过此版本
              </button>
            )}
            <button
              type="button"
              onClick={() => openUpdateReleasePage()}
              className="wb-btn-outline text-xs py-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5" /> 浏览器下载
            </button>
          </div>

          <div className="flex items-center gap-2">
            {status === 'downloading' && (
              <button
                type="button"
                onClick={() => cancelUpdateDownload()}
                className="wb-btn-outline text-xs py-1.5"
              >
                取消下载
              </button>
            )}

            {status === 'available' && (
              <button
                type="button"
                onClick={() => downloadUpdate({ source: currentSource })}
                className="wb-btn-primary text-xs py-1.5"
              >
                <Download className="w-3.5 h-3.5" /> 立即下载更新
              </button>
            )}

            {status === 'ready' && (
              <>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="wb-btn-outline text-xs py-1.5"
                >
                  稍后重启
                </button>
                <button
                  type="button"
                  onClick={() => installDownloadedUpdate()}
                  className="wb-btn-primary text-xs py-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> 立即重启并更新
                </button>
              </>
            )}

            {status === 'error' && release && (
              <button
                type="button"
                onClick={() => downloadUpdate({ source: 'mirror' })}
                className="wb-btn-primary text-xs py-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" /> 切换镜像重试
              </button>
            )}

            {status === 'error' && !release && (
              <button
                type="button"
                onClick={() => checkForUpdates(true)}
                className="wb-btn-primary text-xs py-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" /> 重新检查
              </button>
            )}

            {!release && status !== 'error' && (
              <button
                type="button"
                onClick={() => checkForUpdates(true)}
                disabled={status === 'checking'}
                className="wb-btn-primary text-xs py-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${status === 'checking' ? 'animate-spin' : ''}`} />
                {status === 'checking' ? '正在检查…' : '检查更新'}
              </button>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
};
