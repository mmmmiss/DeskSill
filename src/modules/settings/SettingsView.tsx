import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Download,
  FolderOpen,
  HardDrive,
  Keyboard,
  Monitor,
  Moon,
  Puzzle,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { Modal } from '../../components/common/Modal';
import { formatUpdateDate, getInstallKindLabel } from '../../components/common/UpdateModal';
import { WbSwitch } from '../../components/common/WbSwitch';
import { ACCENT_PRESETS } from '../../core/themes';
import { useAppStore } from '../../store/useAppStore';
import { useDataStore } from '../../store/useDataStore';
import { useFocusMusicStore } from '../../store/useFocusMusicStore';
import { usePomodoroStore } from '../../store/usePomodoroStore';
import { isCustomFocusMusicId } from '../../windows/focusMusic';
import type { ThemeMode, UpdateDownloadSource } from '../../types/workbench';

export const SettingsView: React.FC = () => {
  const config = useAppStore((s) => s.config);
  const plugins = useAppStore((s) => s.plugins);
  const setTheme = useAppStore((s) => s.setTheme);
  const setAccentColor = useAppStore((s) => s.setAccentColor);
  const setActiveModule = useAppStore((s) => s.setActiveModule);
  const updateConfig = useAppStore((s) => s.updateConfig);
  const refreshPlugins = useAppStore((s) => s.refreshPlugins);
  const refreshMediaAssets = useAppStore((s) => s.refreshMediaAssets);
  const consumePendingNavigation = useAppStore((s) => s.consumePendingNavigation);
  const pushToast = useAppStore((s) => s.pushToast);
  const updateState = useAppStore((s) => s.updateState);
  const checkForUpdates = useAppStore((s) => s.checkForUpdates);
  const setUpdateModalOpen = useAppStore((s) => s.setUpdateModalOpen);
  const skipUpdateVersion = useAppStore((s) => s.skipUpdateVersion);
  const bumpAll = useDataStore((s) => s.bumpAll);
  const syncPomodoroSettings = usePomodoroStore((s) => s.syncSettings);

  const [appInfo, setAppInfo] = useState<{
    version: string;
    userDataPath: string;
    workspacePath: string;
    isPortable: boolean;
    platform: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [restoreModalOpen, setRestoreModalOpen] = useState(false);
  const [focusMinDraft, setFocusMinDraft] = useState(() => String(config?.pomodoro.focusMinutes ?? 25));
  const [shortBreakDraft, setShortBreakDraft] = useState(() => String(config?.pomodoro.shortBreakMinutes ?? 5));
  const [longBreakDraft, setLongBreakDraft] = useState(() => String(config?.pomodoro.longBreakMinutes ?? 15));
  const [longIntervalDraft, setLongIntervalDraft] = useState(() => String(config?.pomodoro.longBreakInterval ?? 4));

  useEffect(() => {
    if (!config) return;
    setFocusMinDraft(String(config.pomodoro.focusMinutes));
    setShortBreakDraft(String(config.pomodoro.shortBreakMinutes));
    setLongBreakDraft(String(config.pomodoro.longBreakMinutes));
    setLongIntervalDraft(String(config.pomodoro.longBreakInterval));
  }, [
    config?.pomodoro.focusMinutes,
    config?.pomodoro.shortBreakMinutes,
    config?.pomodoro.longBreakMinutes,
    config?.pomodoro.longBreakInterval,
  ]);

  useEffect(() => {
    window.workbenchAPI.system.getAppInfo().then(setAppInfo);
  }, [config?.workspacePath]);

  if (!config) return null;

  const syncWorkspaceRuntimeAfterSwitch = async () => {
    await refreshPlugins();
    await refreshMediaAssets();
    usePomodoroStore.getState().bindTodo(null, '');
    consumePendingNavigation();
    const musicState = useFocusMusicStore.getState();
    if (isCustomFocusMusicId(musicState.currentTrackId)) {
      const validIds = new Set(useAppStore.getState().customSounds.map((s) => s.id));
      if (!validIds.has(musicState.currentTrackId)) {
        musicState.handleLocalTrackRemoved(musicState.currentTrackId);
      }
    }
    bumpAll();
  };

  const handleChooseDir = async () => {
    const dir = await window.workbenchAPI.system.chooseWorkspaceDir();
    if (!dir) return;
    setBusy(true);
    try {
      await updateConfig({ workspacePath: dir });
      await syncWorkspaceRuntimeAfterSwitch();
      pushToast(`已切换数据目录：${dir}`, 'success');
    } catch (err) {
      pushToast(`切换目录失败：${err instanceof Error ? err.message : String(err)}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleBackup = async () => {
    setBusy(true);
    try {
      const res = await window.workbenchAPI.system.exportBackupZip();
      if (!res.canceled && res.filePath) {
        const kb = Math.round((res.sizeBytes || 0) / 1024);
        pushToast(`备份成功！共 ${res.fileCount} 个文件 (${kb} KB)`, 'success');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreZip = async () => {
    setBusy(true);
    try {
      const res = await window.workbenchAPI.system.restoreBackupZip();
      if (res.canceled) return;
      if (!res.ok) {
        pushToast(res.error || '恢复备份失败', 'error');
        return;
      }
      setRestoreModalOpen(false);
      await syncWorkspaceRuntimeAfterSwitch();
      pushToast(
        `已恢复 ${res.restoredFiles ?? 0} 个文件，旧数据已自动备份`,
        'success'
      );
    } catch (err) {
      pushToast(`恢复备份失败：${err instanceof Error ? err.message : String(err)}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleReindex = async () => {
    setBusy(true);
    try {
      const res = await window.workbenchAPI.system.reindexWorkspace();
      bumpAll();
      pushToast(`已重建索引：${res.notes} 篇笔记，${res.diagrams} 张图`, 'success');
    } finally {
      setBusy(false);
    }
  };

  const updatePomo = async (patch: Partial<typeof config.pomodoro>) => {
    const next = { ...config.pomodoro, ...patch };
    await updateConfig({ pomodoro: next });
    syncPomodoroSettings(next);
  };

  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="max-w-3xl mx-auto space-y-5">
        {/* Local Data & Backup */}
        <section className="wb-card p-5 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-txt">
            <HardDrive className="w-4 h-4 text-primary" /> 本地数据与备份
          </div>

          <div className="p-3.5 rounded-xl bg-elevated border border-border text-xs space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-txt-muted">当前工作区目录</span>
              <span className="wb-badge bg-card border border-border text-txt-secondary">
                {appInfo?.isPortable ? '便携模式' : '标准本地模式'}
              </span>
            </div>
            <div className="font-mono text-txt break-all">{config.workspacePath}</div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button type="button" onClick={() => window.workbenchAPI.system.openWorkspaceDir()} className="wb-btn-outline text-xs">
              <FolderOpen className="w-3.5 h-3.5" /> 打开数据目录
            </button>
            <button type="button" disabled={busy} onClick={handleChooseDir} className="wb-btn-outline text-xs">
              更换数据目录
            </button>
            <button type="button" disabled={busy} onClick={handleReindex} className="wb-btn-outline text-xs">
              <RefreshCw className="w-3.5 h-3.5" /> 重建文件索引
            </button>
            <button type="button" disabled={busy} onClick={() => setRestoreModalOpen(true)} className="wb-btn-outline text-xs">
              <RotateCcw className="w-3.5 h-3.5" /> 从 ZIP 恢复
            </button>
            <button type="button" disabled={busy} onClick={handleBackup} className="wb-btn-primary text-xs">
              <Archive className="w-3.5 h-3.5" /> 导出 ZIP 备份
            </button>
          </div>
        </section>

        {/* Appearance & Tray */}
        <section className="wb-card p-5 space-y-4">
          <div className="text-sm font-semibold text-txt">外观与系统托盘</div>

          <div className="grid grid-cols-3 gap-3">
            {(
              [
                { id: 'light', label: '浅色护眼', icon: <Sun className="w-4 h-4" /> },
                { id: 'dark', label: '深色专注', icon: <Moon className="w-4 h-4" /> },
                { id: 'system', label: '跟随系统', icon: <Monitor className="w-4 h-4" /> },
              ] as Array<{ id: ThemeMode; label: string; icon: React.ReactNode }>
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTheme(t.id)}
                className={`flex items-center justify-center gap-2 py-3 rounded-xl border text-sm font-medium transition ${
                  config.theme === t.id
                    ? 'bg-primary-soft border-primary text-primary'
                    : 'bg-elevated/50 border-border hover:border-border-strong text-txt-secondary'
                }`}
              >
                {t.icon} {t.label}
              </button>
            ))}
          </div>

          <div className="pt-2 border-t border-border">
            <div className="text-xs font-medium text-txt-secondary mb-2.5">强调色配色方案</div>
            <div className="flex flex-wrap gap-2.5">
              {ACCENT_PRESETS.map((preset) => {
                const active = (config.accentColor || 'sky') === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setAccentColor(preset.id)}
                    className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-medium transition ${
                      active
                        ? 'border-primary bg-primary-soft text-primary'
                        : 'border-border bg-elevated/50 text-txt-secondary hover:border-border-strong'
                    }`}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full shadow-inner"
                      style={{ background: preset.swatch }}
                    />
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-2 border-t border-border flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setActiveModule('plugins')}
              className="wb-btn-outline text-xs py-1.5"
            >
              <Puzzle className="w-3.5 h-3.5 text-primary" /> 管理模块开关与 AI 插件
            </button>
            <button
              type="button"
              onClick={() => setActiveModule('pomodoro')}
              className="wb-btn-outline text-xs py-1.5"
            >
              <Sparkles className="w-3.5 h-3.5 text-primary" /> 自定义全屏沉浸专注壁纸
            </button>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-border">
            <div>
              <div className="text-sm font-medium text-txt">点击关闭按钮时最小化到系统托盘</div>
            </div>
            <WbSwitch
              size="md"
              checked={config.closeToTray}
              onChange={(checked) => updateConfig({ closeToTray: checked })}
              ariaLabel="点击关闭按钮时最小化到系统托盘"
            />
          </div>
        </section>

        {/* Pomodoro Defaults */}
        <section className="wb-card p-5 space-y-4">
          <div className="text-sm font-semibold text-txt">番茄钟默认参数</div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="text-txt-muted block mb-1">专注分钟</label>
              <input
                type="number"
                min={1}
                max={180}
                value={focusMinDraft}
                onChange={(e) => setFocusMinDraft(e.target.value)}
                onBlur={(e) => {
                  const n = Number(e.target.value.trim());
                  const v = e.target.value.trim() !== '' && Number.isFinite(n) ? Math.max(1, Math.min(180, Math.round(n))) : 25;
                  setFocusMinDraft(String(v));
                  if (v !== config.pomodoro.focusMinutes) updatePomo({ focusMinutes: v });
                }}
                onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                className="wb-input text-xs"
              />
            </div>
            <div>
              <label className="text-txt-muted block mb-1">短休息分钟</label>
              <input
                type="number"
                min={1}
                max={60}
                value={shortBreakDraft}
                onChange={(e) => setShortBreakDraft(e.target.value)}
                onBlur={(e) => {
                  const n = Number(e.target.value.trim());
                  const v = e.target.value.trim() !== '' && Number.isFinite(n) ? Math.max(1, Math.min(60, Math.round(n))) : 5;
                  setShortBreakDraft(String(v));
                  if (v !== config.pomodoro.shortBreakMinutes) updatePomo({ shortBreakMinutes: v });
                }}
                onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                className="wb-input text-xs"
              />
            </div>
            <div>
              <label className="text-txt-muted block mb-1">长休息分钟</label>
              <input
                type="number"
                min={1}
                max={60}
                value={longBreakDraft}
                onChange={(e) => setLongBreakDraft(e.target.value)}
                onBlur={(e) => {
                  const n = Number(e.target.value.trim());
                  const v = e.target.value.trim() !== '' && Number.isFinite(n) ? Math.max(1, Math.min(60, Math.round(n))) : 15;
                  setLongBreakDraft(String(v));
                  if (v !== config.pomodoro.longBreakMinutes) updatePomo({ longBreakMinutes: v });
                }}
                onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                className="wb-input text-xs"
              />
            </div>
            <div>
              <label className="text-txt-muted block mb-1">长休间隔轮次</label>
              <input
                type="number"
                min={2}
                max={10}
                value={longIntervalDraft}
                onChange={(e) => setLongIntervalDraft(e.target.value)}
                onBlur={(e) => {
                  const n = Number(e.target.value.trim());
                  const v = e.target.value.trim() !== '' && Number.isFinite(n) ? Math.max(2, Math.min(10, Math.round(n))) : 4;
                  setLongIntervalDraft(String(v));
                  if (v !== config.pomodoro.longBreakInterval) updatePomo({ longBreakInterval: v });
                }}
                onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                className="wb-input text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-2 border-t border-border">
            <div className="flex items-center justify-between gap-2 rounded-xl bg-elevated/45 border border-border px-3 py-2 text-txt-secondary">
              <span>倒计时结束时播放温和提示音</span>
              <WbSwitch
                checked={config.pomodoro.soundEnabled}
                onChange={(checked) => updatePomo({ soundEnabled: checked })}
                ariaLabel="倒计时结束时播放温和提示音"
              />
            </div>
            <div className="flex items-center justify-between gap-2 rounded-xl bg-elevated/45 border border-border px-3 py-2 text-txt-secondary">
              <span>发送系统桌面通知</span>
              <WbSwitch
                checked={config.pomodoro.notificationEnabled}
                onChange={(checked) => updatePomo({ notificationEnabled: checked })}
                ariaLabel="发送系统桌面通知"
              />
            </div>
            <div className="flex items-center justify-between gap-2 rounded-xl bg-elevated/45 border border-border px-3 py-2 text-txt-secondary">
              <span>专注结束后自动开始休息</span>
              <WbSwitch
                checked={config.pomodoro.autoStartBreak}
                onChange={(checked) => updatePomo({ autoStartBreak: checked })}
                ariaLabel="专注结束后自动开始休息"
              />
            </div>
            <div className="flex items-center justify-between gap-2 rounded-xl bg-elevated/45 border border-border px-3 py-2 text-txt-secondary">
              <span>休息结束后自动开始下一轮专注</span>
              <WbSwitch
                checked={config.pomodoro.autoStartFocus}
                onChange={(checked) => updatePomo({ autoStartFocus: checked })}
                ariaLabel="休息结束后自动开始下一轮专注"
              />
            </div>
          </div>
        </section>

        {/* Software Update */}
        <section className="wb-card p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-txt">
              <Download className="w-4 h-4 text-primary" /> 软件更新
            </div>
            <span className="wb-badge bg-elevated border border-border text-txt-secondary">
              {getInstallKindLabel(updateState?.installKind || 'unsupported')}
            </span>
          </div>

          <div className="p-3.5 rounded-xl bg-elevated border border-border flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-txt">
                  DeskSill v{appInfo?.version || updateState?.currentVersion || '1.4.2'}
                </span>
                {updateState?.status === 'available' && updateState.release && (
                  <span className="wb-badge bg-primary text-white">
                    发现新版本 v{updateState.release.version}
                  </span>
                )}
                {updateState?.status === 'downloading' && (
                  <span className="wb-badge bg-primary-soft text-primary font-mono tabular-nums">
                    正在下载 {updateState.progress?.percent ?? 0}%
                  </span>
                )}
                {updateState?.status === 'verifying' && (
                  <span className="wb-badge bg-primary-soft text-primary">校验文件中…</span>
                )}
                {updateState?.status === 'ready' && (
                  <span className="wb-badge bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                    已就绪待重启
                  </span>
                )}
                {updateState?.status === 'up-to-date' && (
                  <span className="wb-badge bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                    已是最新
                  </span>
                )}
              </div>
              <div className="text-txt-muted">
                上次检查：{formatUpdateDate(config.updates?.lastCheckedAt || updateState?.lastCheckedAt)} ·
                <span className="inline-flex items-center gap-1 ml-1">
                  <ShieldCheck className="w-3 h-3 text-primary" /> SHA256 校验 & 数据 100% 保留
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {updateState &&
                (updateState.status === 'available' ||
                  updateState.status === 'downloading' ||
                  updateState.status === 'verifying' ||
                  updateState.status === 'ready') && (
                  <button
                    type="button"
                    onClick={() => setUpdateModalOpen(true)}
                    className="wb-btn-primary text-xs py-1.5"
                  >
                    查看更新详情
                  </button>
                )}
              <button
                type="button"
                disabled={updateState?.status === 'checking' || updateState?.status === 'downloading'}
                onClick={() => checkForUpdates(true)}
                className="wb-btn-outline text-xs py-1.5"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${updateState?.status === 'checking' ? 'animate-spin' : ''}`}
                />
                {updateState?.status === 'checking' ? '正在检查…' : '立即检查更新'}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div>
              <div className="text-sm font-medium text-txt">自动静默检查更新</div>
            </div>
            <WbSwitch
              size="md"
              checked={config.updates?.autoCheck ?? true}
              onChange={(checked) =>
                updateConfig({
                  updates: {
                    ...(config.updates || {
                      autoCheck: true,
                      skippedVersion: null,
                      lastCheckedAt: null,
                      downloadSource: 'auto',
                    }),
                    autoCheck: checked,
                  },
                })
              }
              ariaLabel="自动静默检查更新"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border text-xs">
            <div>
              <div className="text-sm font-medium text-txt">更新下载线路</div>
            </div>
            <div className="wb-segment">
              {(
                [
                  { id: 'auto', label: '自动优选' },
                  { id: 'direct', label: 'GitHub 直连' },
                  { id: 'mirror', label: '国内加速镜像' },
                ] as Array<{ id: UpdateDownloadSource; label: string }>
              ).map((opt) => {
                const active = (config.updates?.downloadSource || 'auto') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      updateConfig({
                        updates: {
                          ...(config.updates || {
                            autoCheck: true,
                            skippedVersion: null,
                            lastCheckedAt: null,
                            downloadSource: 'auto',
                          }),
                          downloadSource: opt.id,
                        },
                      })
                    }
                    className={`wb-segment-item py-1 px-2.5 ${
                      active ? 'wb-segment-item-active' : ''
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {config.updates?.skippedVersion && (
            <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-elevated/60 border border-border text-xs text-txt-secondary">
              <span>已跳过版本 v{config.updates.skippedVersion}</span>
              <button
                type="button"
                onClick={() => skipUpdateVersion(null)}
                className="text-primary hover:underline font-medium"
              >
                取消忽略
              </button>
            </div>
          )}
        </section>

        {/* Trusted External Protocols (shown only when non-empty) */}
        {(() => {
          const trustedEntries = Object.entries(config.trustedExternalProtocols || {}).filter(
            ([, protos]) => Array.isArray(protos) && protos.length > 0
          );
          if (trustedEntries.length === 0) return null;
          const handleRevoke = async (pluginId: string, protocol?: string) => {
            try {
              const updated = await window.workbenchAPI.plugins.revokeExternalProtocol(
                pluginId,
                protocol
              );
              useAppStore.setState({ config: updated });
              pushToast(
                pluginId === '*'
                  ? '已撤销全部插件外部协议授权'
                  : protocol
                    ? `已撤销 ${protocol}:// 授权`
                    : '已撤销该插件全部外部协议授权',
                'info'
              );
            } catch (err) {
              pushToast(`撤销授权失败：${err instanceof Error ? err.message : String(err)}`, 'error');
            }
          };
          return (
            <section className="wb-card p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-txt">
                  <ShieldCheck className="w-4 h-4 text-primary" /> 插件外部协议授权
                </div>
                <button
                  type="button"
                  onClick={() => handleRevoke('*')}
                  className="wb-btn-ghost text-xs py-1 px-2 text-txt-muted hover:text-danger"
                >
                  全部撤销
                </button>
              </div>
              <div className="space-y-2">
                {trustedEntries.map(([pluginId, protos]) => {
                  const pluginName =
                    plugins.find((p) => p.manifest.id === pluginId)?.manifest.name || pluginId;
                  return (
                    <div
                      key={pluginId}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-elevated/60"
                    >
                      <span className="text-xs font-medium text-txt truncate">{pluginName}</span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {protos.map((proto) => (
                          <span
                            key={proto}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-card border border-border text-[11px] font-mono text-txt-secondary"
                          >
                            {proto}://
                            <button
                              type="button"
                              aria-label={`撤销 ${pluginName} 的 ${proto}:// 授权`}
                              onClick={() => handleRevoke(pluginId, proto)}
                              className="text-txt-muted hover:text-danger transition"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })()}

        {/* Shortcuts */}
        <section className="wb-card p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-txt">
            <Keyboard className="w-4 h-4 text-primary" /> 常用快捷键
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            {[
              ['Ctrl + K', '全局秒搜与快捷命令面板'],
              ['Alt + 1 ~ 9', '快速切换各功能模块'],
              ['笔记中输入 [[', '插入笔记 / 导图 / 流程图双链'],
              ['笔记中输入 /', '呼出快捷内容块菜单'],
              ['导图 Tab / Enter', '新增子节点 / 新增同级节点'],
              ['导图 Space / 双击', '编辑当前选中节点文字'],
              ['导图 Ctrl+Z / Ctrl+Y', '撤回 / 重做操作'],
              ['流程图 Delete', '删除选中的图形或连线'],
            ].map(([k, desc]) => (
              <div key={k} className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-elevated/60">
                <kbd className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-card border border-border text-txt">
                  {k}
                </kbd>
                <span className="text-txt-secondary">{desc}</span>
              </div>
            ))}
          </div>
        </section>

        <div className="text-center text-xs text-txt-muted pb-4">
          DeskSill v{appInfo?.version || '1.4.2'}
        </div>
      </div>

      <Modal
        open={restoreModalOpen}
        title="从 ZIP 备份恢复数据"
        maxWidthClass="max-w-md"
        onClose={() => {
          if (!busy) setRestoreModalOpen(false);
        }}
      >
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-txt-secondary leading-relaxed">
            <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
            <span>
              恢复会用备份包替换当前工作区里的笔记、待办、导图、插件与统计记录。系统会在替换前自动为当前工作区打一份安全备份。
            </span>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => setRestoreModalOpen(false)}
              className="wb-btn-outline text-xs py-1.5"
            >
              取消
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleRestoreZip}
              className="wb-btn-primary text-xs py-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" /> {busy ? '正在恢复…' : '选择备份 ZIP 并恢复'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
