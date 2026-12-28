import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ExternalLink,
  FileArchive,
  FolderOpen,
  FolderPlus,
  Layers,
  Pin,
  PinOff,
  Puzzle,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { TOGGLEABLE_BUILTIN_MODULES } from '../../core/moduleRegistry';
import { useAppStore } from '../../store/useAppStore';
import type { BuiltinToggleableModuleId } from '../../types/workbench';
import { AgentPromptStudio } from './AgentPromptStudio';

type CenterTab = 'builtin' | 'installed' | 'studio';

export const PluginCenterView: React.FC = () => {
  const config = useAppStore((s) => s.config);
  const plugins = useAppStore((s) => s.plugins);
  const refreshPlugins = useAppStore((s) => s.refreshPlugins);
  const toggleBuiltinModule = useAppStore((s) => s.toggleBuiltinModule);
  const moveBuiltinModule = useAppStore((s) => s.moveBuiltinModule);
  const resetBuiltinModules = useAppStore((s) => s.resetBuiltinModules);
  const togglePluginOnDashboard = useAppStore((s) => s.togglePluginOnDashboard);
  const setActiveModule = useAppStore((s) => s.setActiveModule);
  const pushToast = useAppStore((s) => s.pushToast);

  const [tab, setTab] = useState<CenterTab>('builtin');
  const [busy, setBusy] = useState(false);

  if (!config) return null;

  const enabledSet = new Set(config.enabledModules);
  // Display enabled modules in user order first, then disabled modules
  const orderedBuiltins = [
    ...config.enabledModules
      .map((id) => TOGGLEABLE_BUILTIN_MODULES.find((m) => m.id === id))
      .filter((m): m is NonNullable<typeof m> => Boolean(m)),
    ...TOGGLEABLE_BUILTIN_MODULES.filter((m) => !enabledSet.has(m.id)),
  ];

  const handleTogglePlugin = async (id: string, nextEnabled: boolean) => {
    await window.workbenchAPI.plugins.setEnabled(id, nextEnabled);
    await refreshPlugins();
    pushToast(nextEnabled ? '已启用插件' : '已停用插件', 'info');
  };

  const handleInstallFolder = async () => {
    setBusy(true);
    try {
      const res = await window.workbenchAPI.plugins.installFromFolder();
      if (res.error) pushToast(res.error, 'error');
      else if (!res.canceled && res.plugin) {
        await refreshPlugins();
        pushToast(`已安装插件「${res.plugin.manifest.name}」`, 'success');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleInstallZip = async () => {
    setBusy(true);
    try {
      const res = await window.workbenchAPI.plugins.installFromZip();
      if (res.error) pushToast(res.error, 'error');
      else if (!res.canceled && res.plugin) {
        await refreshPlugins();
        pushToast(`已安装插件「${res.plugin.manifest.name}」`, 'success');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleUninstall = async (id: string, name: string) => {
    await window.workbenchAPI.plugins.uninstall(id);
    await refreshPlugins();
    pushToast(`已卸载插件「${name}」`, 'info');
  };

  const handleInstallExample = async (exampleId: string) => {
    const res = await window.workbenchAPI.plugins.installExample(exampleId);
    if (res.error) pushToast(res.error, 'error');
    else if (res.plugin) {
      await refreshPlugins();
      pushToast(`已安装官方示例「${res.plugin.manifest.name}」`, 'success');
    }
  };

  const hasFlashcards = plugins.some((p) => p.manifest.id === 'ebbinghaus-flashcards');
  const hasHabits = plugins.some((p) => p.manifest.id === 'daily-micro-habits');

  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="max-w-5xl mx-auto space-y-5">
        {/* Hero header */}
        <div className="wb-card p-6 bg-gradient-to-br from-card via-card to-primary-soft/50 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-primary-soft text-primary mb-2">
              <Puzzle className="w-3 h-3" /> 模块化 · 可插拔 · AI Agent 原生扩展
            </div>
            <h2 className="text-xl font-bold text-txt">插件中心与 AI 扩展工坊</h2>
            <p className="text-sm text-txt-secondary mt-1 max-w-2xl">
              所有内置功能都可按需开关与排序；更可以把需求写成提示词交给你的 AI Agent，60 秒生成一个离线插件直接装进工作台。
            </p>
          </div>
          <button
            type="button"
            onClick={() => setTab('studio')}
            className="wb-btn-primary text-sm"
          >
            <Sparkles className="w-4 h-4" /> 用 AI 生成新功能
          </button>
        </div>

        {/* Tab bar */}
        <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-2xl bg-card border border-border w-fit">
          {(
            [
              { id: 'builtin', label: `内置模块 (${config.enabledModules.length}/${TOGGLEABLE_BUILTIN_MODULES.length})`, icon: Layers },
              { id: 'installed', label: `扩展插件库 (${plugins.length})`, icon: Puzzle },
              { id: 'studio', label: 'AI Agent 插件工坊', icon: Sparkles },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold transition ${
                  active
                    ? 'bg-primary text-white shadow-sm'
                    : 'text-txt-secondary hover:text-txt hover:bg-hover'
                }`}
              >
                <Icon className="w-3.5 h-3.5" /> {t.label}
              </button>
            );
          })}
        </div>

        {/* Tab 1: Built-in Modules */}
        {tab === 'builtin' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-txt-muted">
                关闭不需要的模块后，侧边栏、仪表盘卡片与全局搜索都会自动精简；本地数据不会丢失，随时可重新开启。
              </p>
              <button
                type="button"
                onClick={async () => {
                  await resetBuiltinModules();
                  pushToast('已恢复全部默认内置模块与顺序', 'success');
                }}
                className="wb-btn-outline text-xs py-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" /> 恢复全部默认
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {orderedBuiltins.map((mod) => {
                const Icon = mod.icon;
                const enabled = enabledSet.has(mod.id);
                const enabledIdx = config.enabledModules.indexOf(mod.id);
                return (
                  <div
                    key={mod.id}
                    className={`wb-card p-4 flex items-center gap-3.5 transition ${
                      enabled ? 'opacity-100' : 'opacity-65 bg-elevated/40'
                    }`}
                  >
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                        enabled ? 'bg-primary-soft text-primary' : 'bg-elevated text-txt-muted'
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-txt">{mod.label}</span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-elevated text-txt-muted">
                          {mod.group === 'core' ? '日常执行' : '知识创作'}
                        </span>
                      </div>
                      <div className="text-xs text-txt-muted mt-0.5 truncate">{mod.description}</div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {enabled && (
                        <div className="flex flex-col">
                          <button
                            type="button"
                            disabled={enabledIdx <= 0}
                            onClick={() => moveBuiltinModule(mod.id as BuiltinToggleableModuleId, 'up')}
                            title="上移顺序"
                            className="p-0.5 text-txt-muted hover:text-txt disabled:opacity-25"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={enabledIdx === config.enabledModules.length - 1}
                            onClick={() => moveBuiltinModule(mod.id as BuiltinToggleableModuleId, 'down')}
                            title="下移顺序"
                            className="p-0.5 text-txt-muted hover:text-txt disabled:opacity-25"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}

                      <button
                        type="button"
                        role="switch"
                        aria-checked={enabled}
                        onClick={() => toggleBuiltinModule(mod.id as BuiltinToggleableModuleId, !enabled)}
                        className={`relative w-11 h-6 rounded-full transition-colors ${
                          enabled ? 'bg-primary' : 'bg-border-strong'
                        }`}
                      >
                        <span
                          className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                            enabled ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Tab 2: Installed External Plugins */}
        {tab === 'installed' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleInstallFolder}
                  className="wb-btn-outline text-xs py-1.5"
                >
                  <FolderPlus className="w-3.5 h-3.5" /> 从文件夹导入
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleInstallZip}
                  className="wb-btn-outline text-xs py-1.5"
                >
                  <FileArchive className="w-3.5 h-3.5" /> 从 ZIP 导入
                </button>
                <button
                  type="button"
                  onClick={() => window.workbenchAPI.plugins.openFolder()}
                  className="wb-btn-outline text-xs py-1.5"
                >
                  <FolderOpen className="w-3.5 h-3.5" /> 打开插件目录
                </button>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await refreshPlugins();
                  pushToast('已重新扫描本地插件目录', 'info');
                }}
                className="wb-btn-ghost text-xs py-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" /> 刷新扫描
              </button>
            </div>

            {(!hasFlashcards || !hasHabits) && (
              <div className="wb-card p-3.5 flex flex-wrap items-center justify-between gap-2 bg-primary-soft/30 border-primary/20">
                <span className="text-xs text-txt-secondary">
                  想体验官方示例插件？可随时一键重新装回：
                </span>
                <div className="flex gap-2">
                  {!hasFlashcards && (
                    <button
                      type="button"
                      onClick={() => handleInstallExample('ebbinghaus-flashcards')}
                      className="wb-btn-outline text-xs py-1"
                    >
                      🃏 艾宾浩斯闪卡
                    </button>
                  )}
                  {!hasHabits && (
                    <button
                      type="button"
                      onClick={() => handleInstallExample('daily-micro-habits')}
                      className="wb-btn-outline text-xs py-1"
                    >
                      💧 微习惯与喝水
                    </button>
                  )}
                </div>
              </div>
            )}

            {plugins.length === 0 ? (
              <div className="wb-card p-10 text-center space-y-2">
                <Puzzle className="w-8 h-8 mx-auto text-txt-muted" />
                <div className="text-sm font-medium text-txt">暂无已安装的扩展插件</div>
                <div className="text-xs text-txt-muted">去「AI Agent 插件工坊」生成你的第一个专属插件吧！</div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {plugins.map((p) => (
                  <div key={p.manifest.id} className="wb-card p-4 flex flex-col gap-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-elevated flex items-center justify-center text-xl shrink-0">
                          {p.manifest.icon || '🧩'}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-sm font-semibold text-txt">{p.manifest.name}</span>
                            <span className="text-[10px] font-mono text-txt-muted">v{p.manifest.version}</span>
                            {p.isExample && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-primary-soft text-primary font-medium">
                                官方示例
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-txt-muted mt-0.5 line-clamp-2">
                            {p.error || p.manifest.description || '本地沙箱插件'}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={p.enabled}
                        disabled={Boolean(p.error)}
                        onClick={() => handleTogglePlugin(p.manifest.id, !p.enabled)}
                        className={`relative w-10 h-5 rounded-full transition-colors shrink-0 ${
                          p.enabled ? 'bg-primary' : 'bg-border-strong'
                        }`}
                      >
                        <span
                          className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${
                            p.enabled ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-1">
                      {p.manifest.permissions.map((perm) => (
                        <span
                          key={perm}
                          className="text-[10px] px-2 py-0.5 rounded-full bg-elevated text-txt-muted font-mono"
                        >
                          {perm}
                        </span>
                      ))}
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-border">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => window.workbenchAPI.plugins.openFolder(p.manifest.id)}
                          className="wb-btn-ghost text-xs py-1 px-2"
                        >
                          <FolderOpen className="w-3.5 h-3.5" /> 目录
                        </button>
                        <button
                          type="button"
                          onClick={() => handleUninstall(p.manifest.id, p.manifest.name)}
                          className="wb-btn-ghost text-xs py-1 px-2 text-danger hover:text-danger"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> 卸载
                        </button>
                      </div>
                      {p.enabled && !p.error && (() => {
                        const pinned = Boolean(
                          config?.dashboard?.cards?.some(
                            (c) => c.id === `plugin:${p.manifest.id}` && c.visible
                          )
                        );
                        return (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => togglePluginOnDashboard(p.manifest.id)}
                              title={pinned ? '从首页取消固定' : '固定到工作台首页'}
                              className={`text-xs py-1 px-2 ${pinned ? 'wb-btn-outline border-primary/40 bg-primary-soft text-primary' : 'wb-btn-ghost'}`}
                            >
                              {pinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
                              {pinned ? '已在首页' : '放首页'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setActiveModule(`plugin:${p.manifest.id}`)}
                              className="wb-btn-primary text-xs py-1 px-3"
                            >
                              打开 <ExternalLink className="w-3 h-3" />
                            </button>
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab 3: AI Agent Prompt Studio */}
        {tab === 'studio' && <AgentPromptStudio />}
      </div>
    </div>
  );
};
