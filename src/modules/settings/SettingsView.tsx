import React, { useEffect, useState } from 'react';
import {
  Archive,
  Download,
  FolderOpen,
  HardDrive,
  Keyboard,
  Monitor,
  Moon,
  Puzzle,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Sun,
} from 'lucide-react';
import { formatUpdateDate, getInstallKindLabel } from '../../components/common/UpdateModal';
import { ACCENT_PRESETS } from '../../core/themes';
import { useAppStore } from '../../store/useAppStore';
import { useDataStore } from '../../store/useDataStore';
import { usePomodoroStore } from '../../store/usePomodoroStore';
import type { ThemeMode, UpdateDownloadSource } from '../../types/workbench';

export const SettingsView: React.FC = () => {
  const config = useAppStore((s) => s.config);
  const setTheme = useAppStore((s) => s.setTheme);
  const setAccentColor = useAppStore((s) => s.setAccentColor);
  const setActiveModule = useAppStore((s) => s.setActiveModule);
  const updateConfig = useAppStore((s) => s.updateConfig);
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

  useEffect(() => {
    window.workbenchAPI.system.getAppInfo().then(setAppInfo);
  }, [config?.workspacePath]);

  if (!config) return null;

  const handleChooseDir = async () => {
    const dir = await window.workbenchAPI.system.chooseWorkspaceDir();
    if (!dir) return;
    setBusy(true);
    try {
      await updateConfig({ workspacePath: dir });
      bumpAll();
      pushToast(`已切换数据目录：${dir}`, 'success');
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
            <div className="text-txt-muted pt-1">
              结构化统计保存在 <code>.workbench/workbench.sqlite</code>；笔记保存在 <code>notes/</code>（标准 Markdown），导图与流程图保存在 <code>mindmaps/</code>、<code>flowcharts/</code>。
            </div>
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
            <button type="button" disabled={busy} onClick={handleBackup} className="wb-btn-primary text-xs">
              <Archive className="w-3.5 h-3.5" /> 一键导出 ZIP 备份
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
            <div className="text-xs font-medium text-txt-secondary mb-2.5">强调色配色方案（自动同步所有插件）</div>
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

          <label className="flex items-center justify-between pt-2 border-t border-border cursor-pointer">
            <div>
              <div className="text-sm font-medium text-txt">点击关闭按钮时最小化到系统托盘</div>
              <div className="text-xs text-txt-muted">保持番茄钟计时、系统通知与桌面置顶小窗在后台运行</div>
            </div>
            <input
              type="checkbox"
              checked={config.closeToTray}
              onChange={(e) => updateConfig({ closeToTray: e.target.checked })}
              className="w-4 h-4 accent-primary"
            />
          </label>
        </section>

        {/* Pomodoro Defaults */}
        <section className="wb-card p-5 space-y-4">
          <div className="text-sm font-semibold text-txt">番茄钟默认参数</div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="text-txt-muted block mb-1">专注时长 (分)</label>
              <input
                type="number"
                min={1}
                max={180}
                value={config.pomodoro.focusMinutes}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  updatePomo({ focusMinutes: Number.isFinite(n) ? Math.max(1, Math.min(180, Math.round(n))) : 25 });
                }}
                className="wb-input text-xs"
              />
            </div>
            <div>
              <label className="text-txt-muted block mb-1">短休息 (分)</label>
              <input
                type="number"
                min={1}
                max={60}
                value={config.pomodoro.shortBreakMinutes}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  updatePomo({ shortBreakMinutes: Number.isFinite(n) ? Math.max(1, Math.min(60, Math.round(n))) : 5 });
                }}
                className="wb-input text-xs"
              />
            </div>
            <div>
              <label className="text-txt-muted block mb-1">长休息 (分)</label>
              <input
                type="number"
                min={1}
                max={90}
                value={config.pomodoro.longBreakMinutes}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  updatePomo({ longBreakMinutes: Number.isFinite(n) ? Math.max(1, Math.min(90, Math.round(n))) : 15 });
                }}
                className="wb-input text-xs"
              />
            </div>
            <div>
              <label className="text-txt-muted block mb-1">长休间隔 (轮)</label>
              <input
                type="number"
                min={2}
                max={10}
                value={config.pomodoro.longBreakInterval}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  updatePomo({ longBreakInterval: Number.isFinite(n) ? Math.max(2, Math.min(10, Math.round(n))) : 4 });
                }}
                className="wb-input text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-2 border-t border-border">
            <label className="flex items-center gap-2 text-txt-secondary cursor-pointer">
              <input
                type="checkbox"
                checked={config.pomodoro.soundEnabled}
                onChange={(e) => updatePomo({ soundEnabled: e.target.checked })}
                className="accent-primary"
              />
              倒计时结束时播放温和提示音
            </label>
            <label className="flex items-center gap-2 text-txt-secondary cursor-pointer">
              <input
                type="checkbox"
                checked={config.pomodoro.notificationEnabled}
                onChange={(e) => updatePomo({ notificationEnabled: e.target.checked })}
                className="accent-primary"
              />
              发送系统桌面通知
            </label>
            <label className="flex items-center gap-2 text-txt-secondary cursor-pointer">
              <input
                type="checkbox"
                checked={config.pomodoro.autoStartBreak}
                onChange={(e) => updatePomo({ autoStartBreak: e.target.checked })}
                className="accent-primary"
              />
              专注结束后自动开始休息
            </label>
            <label className="flex items-center gap-2 text-txt-secondary cursor-pointer">
              <input
                type="checkbox"
                checked={config.pomodoro.autoStartFocus}
                onChange={(e) => updatePomo({ autoStartFocus: e.target.checked })}
                className="accent-primary"
              />
              休息结束后自动开始下一轮专注
            </label>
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
                  DeskSill v{appInfo?.version || updateState?.currentVersion || '1.3.0'}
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
              <div className="text-xs text-txt-muted">
                启动时与每 24 小时后台检查一次（6 小时冷却），断网完全静默不打扰
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={config.updates?.autoCheck ?? true}
              onClick={() =>
                updateConfig({
                  updates: {
                    ...(config.updates || {
                      autoCheck: true,
                      skippedVersion: null,
                      lastCheckedAt: null,
                      downloadSource: 'auto',
                    }),
                    autoCheck: !(config.updates?.autoCheck ?? true),
                  },
                })
              }
              className={`relative w-10 h-5.5 rounded-full transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/35 ${
                (config.updates?.autoCheck ?? true) ? 'bg-primary' : 'bg-border-strong'
              }`}
              style={{ height: '22px' }}
            >
              <span
                className={`absolute top-0.5 left-0.5 w-[18px] h-[18px] rounded-full bg-white shadow transition-transform duration-200 ${
                  (config.updates?.autoCheck ?? true) ? 'translate-x-[18px]' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border text-xs">
            <div>
              <div className="text-sm font-medium text-txt">更新下载线路</div>
              <div className="text-xs text-txt-muted">默认优先 GitHub 直连，失败时自动切换国内加速镜像</div>
            </div>
            <div className="inline-flex p-0.5 rounded-xl bg-elevated border border-border">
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
                    className={`px-2.5 py-1 rounded-lg font-medium transition ${
                      active ? 'bg-primary text-white shadow-sm' : 'text-txt-secondary hover:text-txt'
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

        {/* Shortcuts */}
        <section className="wb-card p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-txt">
            <Keyboard className="w-4 h-4 text-primary" /> 常用快捷键
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            {[
              ['Ctrl + K', '全局秒搜与快捷命令面板'],
              ['Alt + 1 ~ 7', '快速切换各功能模块'],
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
          DeskSill v{appInfo?.version || '1.3.0'} · 100% 离线本地存储 · 模块化开源可插拔架构
        </div>
      </div>
    </div>
  );
};
