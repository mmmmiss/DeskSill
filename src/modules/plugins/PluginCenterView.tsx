import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  Download,
  ExternalLink,
  FileArchive,
  FolderOpen,
  FolderPlus,
  GripVertical,
  Layers,
  Loader2,
  Pin,
  PinOff,
  Puzzle,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Store,
  Trash2,
} from 'lucide-react';
import { Modal } from '../../components/common/Modal';
import { WbSwitch } from '../../components/common/WbSwitch';
import { TOGGLEABLE_BUILTIN_MODULES } from '../../core/moduleRegistry';
import { useAppStore } from '../../store/useAppStore';
import type {
  BuiltinToggleableModuleId,
  OfficialPluginCatalogItem,
} from '../../types/workbench';
import { AgentPromptStudio } from './AgentPromptStudio';
import { getPermissionLabel } from './agentPromptTemplate';

type CenterTab = 'builtin' | 'installed' | 'catalog' | 'studio';
type InstalledFilter = 'all' | 'enabled' | 'disabled' | 'pinned';
type CatalogFilter = 'all' | 'uninstalled' | 'installed' | 'updatable';

const OFFICIAL_PLUGINS_REPO_URL = 'https://github.com/mmmmiss/DeskSill-Plugins';

function compareSemver(a: string, b: string): number {
  const pa = String(a || '0.0.0')
    .replace(/^[vV]/, '')
    .split('-')[0]
    .split('.')
    .map((n) => Number.parseInt(n, 10) || 0);
  const pb = String(b || '0.0.0')
    .replace(/^[vV]/, '')
    .split('-')[0]
    .split('.')
    .map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va !== vb) return va > vb ? 1 : -1;
  }
  return 0;
}

const PermissionBadges: React.FC<{ permissions: string[] }> = ({ permissions }) => {
  if (!permissions.length) return null;
  const visible = permissions.slice(0, 3);
  const rest = permissions.slice(3);
  return (
    <div className="flex flex-wrap gap-1">
      {visible.map((perm) => (
        <span
          key={perm}
          className="text-[11px] px-2 py-0.5 rounded-full bg-elevated text-txt-secondary"
        >
          {getPermissionLabel(perm)}
        </span>
      ))}
      {rest.length > 0 && (
        <span
          title={permissions.map(getPermissionLabel).join('、')}
          className="text-[11px] px-2 py-0.5 rounded-full bg-elevated text-txt-muted cursor-default"
        >
          +{rest.length}
        </span>
      )}
    </div>
  );
};

export const PluginCenterView: React.FC = () => {
  const config = useAppStore((s) => s.config);
  const plugins = useAppStore((s) => s.plugins);
  const refreshPlugins = useAppStore((s) => s.refreshPlugins);
  const toggleBuiltinModule = useAppStore((s) => s.toggleBuiltinModule);
  const moveBuiltinModule = useAppStore((s) => s.moveBuiltinModule);
  const reorderBuiltinModules = useAppStore((s) => s.reorderBuiltinModules);
  const resetBuiltinModules = useAppStore((s) => s.resetBuiltinModules);
  const togglePluginOnDashboard = useAppStore((s) => s.togglePluginOnDashboard);
  const setActiveModule = useAppStore((s) => s.setActiveModule);
  const pushToast = useAppStore((s) => s.pushToast);

  const [tab, setTab] = useState<CenterTab>('builtin');
  const [busy, setBusy] = useState(false);

  // Builtin drag-and-drop state
  const [draggedBuiltinId, setDraggedBuiltinId] = useState<BuiltinToggleableModuleId | null>(null);
  const [dragOverBuiltinId, setDragOverBuiltinId] = useState<BuiltinToggleableModuleId | null>(null);

  // Installed filter state
  const [installedQuery, setInstalledQuery] = useState('');
  const [installedFilter, setInstalledFilter] = useState<InstalledFilter>('all');

  // Official catalog state
  const [catalogItems, setCatalogItems] = useState<OfficialPluginCatalogItem[]>([]);
  const [catalogLoaded, setCatalogLoaded] = useState(false);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [catalogSource, setCatalogSource] = useState<string | null>(null);
  const [catalogRepoUrl, setCatalogRepoUrl] = useState(OFFICIAL_PLUGINS_REPO_URL);
  const [installingId, setInstallingId] = useState<string | null>(null);
  const [batchUpdating, setBatchUpdating] = useState(false);
  const [catalogQuery, setCatalogQuery] = useState('');
  const [catalogFilter, setCatalogFilter] = useState<CatalogFilter>('all');

  // Uninstall confirmation modal state
  const [uninstallTarget, setUninstallTarget] = useState<{
    id: string;
    name: string;
    icon?: string;
  } | null>(null);
  const [keepDataOnUninstall, setKeepDataOnUninstall] = useState(true);
  const [uninstalling, setUninstalling] = useState(false);

  const loadCatalog = useCallback(async (force = false) => {
    if (catalogLoading) return;
    if (!force && catalogLoaded) return;
    setCatalogLoading(true);
    setCatalogError(null);
    try {
      const res = await window.workbenchAPI.plugins.fetchCatalog();
      if (res.repoUrl) setCatalogRepoUrl(res.repoUrl);
      if (res.ok) {
        setCatalogItems(res.plugins);
        setCatalogSource(res.sourceLabel || null);
        setCatalogLoaded(true);
      } else {
        setCatalogError(res.error || '加载官方插件目录失败');
      }
    } catch (err) {
      setCatalogError(err instanceof Error ? err.message : '加载官方插件目录失败');
    } finally {
      setCatalogLoading(false);
    }
  }, [catalogLoaded, catalogLoading]);

  // Silent background preload so update badges appear on tabs immediately
  useEffect(() => {
    loadCatalog(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pinnedIds = useMemo(() => {
    const set = new Set<string>();
    for (const c of config?.dashboard?.cards ?? []) {
      if (c.visible && c.id.startsWith('plugin:')) {
        set.add(c.id.slice('plugin:'.length));
      }
    }
    return set;
  }, [config?.dashboard?.cards]);

  const catalogById = useMemo(
    () => new Map(catalogItems.map((item) => [item.id, item])),
    [catalogItems]
  );

  const updatableItems = useMemo(
    () =>
      catalogItems.filter((item) => {
        const installed = plugins.find((p) => p.manifest.id === item.id);
        return Boolean(installed && compareSemver(item.version, installed.manifest.version) > 0);
      }),
    [catalogItems, plugins]
  );

  const filteredInstalled = useMemo(() => {
    const q = installedQuery.trim().toLowerCase();
    return plugins.filter((p) => {
      if (installedFilter === 'enabled' && (!p.enabled || p.error)) return false;
      if (installedFilter === 'disabled' && (p.enabled && !p.error)) return false;
      if (installedFilter === 'pinned' && !pinnedIds.has(p.manifest.id)) return false;
      if (!q) return true;
      return (
        p.manifest.name.toLowerCase().includes(q) ||
        p.manifest.id.toLowerCase().includes(q) ||
        (p.manifest.description || '').toLowerCase().includes(q)
      );
    });
  }, [plugins, installedFilter, installedQuery, pinnedIds]);

  const filteredCatalog = useMemo(() => {
    const q = catalogQuery.trim().toLowerCase();
    return catalogItems.filter((item) => {
      const installed = plugins.find((p) => p.manifest.id === item.id);
      const hasUpdate = Boolean(
        installed && compareSemver(item.version, installed.manifest.version) > 0
      );
      if (catalogFilter === 'uninstalled' && installed) return false;
      if (catalogFilter === 'installed' && !installed) return false;
      if (catalogFilter === 'updatable' && !hasUpdate) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)
      );
    });
  }, [catalogItems, plugins, catalogFilter, catalogQuery]);

  if (!config) return null;

  const enabledSet = new Set(config.enabledModules);
  const orderedBuiltins = [
    ...config.enabledModules
      .map((id) => TOGGLEABLE_BUILTIN_MODULES.find((m) => m.id === id))
      .filter((m): m is NonNullable<typeof m> => Boolean(m)),
    ...TOGGLEABLE_BUILTIN_MODULES.filter((m) => !enabledSet.has(m.id)),
  ];

  const handleTogglePlugin = async (id: string, nextEnabled: boolean) => {
    try {
      await window.workbenchAPI.plugins.setEnabled(id, nextEnabled);
      await refreshPlugins();
      pushToast(nextEnabled ? '已启用插件' : '已停用插件', 'info');
    } catch (err) {
      pushToast(`操作失败：${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  };

  const handleInstallFolder = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await window.workbenchAPI.plugins.installFromFolder();
      if (res.error) pushToast(res.error, 'error');
      else if (!res.canceled && res.plugin) {
        await refreshPlugins();
        pushToast(`已安装插件「${res.plugin.manifest.name}」`, 'success');
      }
    } catch (err) {
      pushToast(`安装失败：${err instanceof Error ? err.message : String(err)}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleInstallZip = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await window.workbenchAPI.plugins.installFromZip();
      if (res.error) pushToast(res.error, 'error');
      else if (!res.canceled && res.plugin) {
        await refreshPlugins();
        pushToast(`已安装插件「${res.plugin.manifest.name}」`, 'success');
      }
    } catch (err) {
      pushToast(`安装失败：${err instanceof Error ? err.message : String(err)}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  const openUninstallModal = (id: string, name: string, icon?: string) => {
    setKeepDataOnUninstall(true);
    setUninstallTarget({ id, name, icon });
  };

  const handleConfirmUninstall = async () => {
    if (!uninstallTarget || uninstalling) return;
    setUninstalling(true);
    try {
      await window.workbenchAPI.plugins.uninstall(uninstallTarget.id, {
        purgeData: !keepDataOnUninstall,
      });
      await refreshPlugins();
      try {
        const latestConfig = await window.workbenchAPI.system.getConfig();
        useAppStore.setState({ config: latestConfig });
      } catch {
        // ignore config refresh failure
      }
      pushToast(
        keepDataOnUninstall
          ? `已卸载「${uninstallTarget.name}」，历史数据已保留`
          : `已卸载「${uninstallTarget.name}」并清空历史数据`,
        'info'
      );
      setUninstallTarget(null);
    } catch (err) {
      pushToast(`卸载失败：${err instanceof Error ? err.message : String(err)}`, 'error');
    } finally {
      setUninstalling(false);
    }
  };

  const handleInstallCatalogItem = async (item: OfficialPluginCatalogItem, isUpgrade: boolean) => {
    setInstallingId(item.id);
    try {
      const res = await window.workbenchAPI.plugins.installFromCatalog({
        id: item.id,
        zipPath: item.zipPath,
        sha256: item.sha256,
      });
      if (res.error) {
        pushToast(res.error, 'error');
      } else if (res.plugin) {
        await refreshPlugins();
        pushToast(
          isUpgrade
            ? `已更新「${res.plugin.manifest.name}」至 v${res.plugin.manifest.version}`
            : `已安装「${res.plugin.manifest.name}」`,
          'success'
        );
      }
    } catch (err) {
      pushToast(`安装失败：${err instanceof Error ? err.message : String(err)}`, 'error');
    } finally {
      setInstallingId(null);
    }
  };

  const handleBatchUpdateAll = async () => {
    if (batchUpdating || updatableItems.length === 0) return;
    setBatchUpdating(true);
    let successCount = 0;
    let failCount = 0;
    try {
      for (const item of updatableItems) {
        setInstallingId(item.id);
        try {
          const res = await window.workbenchAPI.plugins.installFromCatalog({
            id: item.id,
            zipPath: item.zipPath,
            sha256: item.sha256,
          });
          if (res.plugin) successCount++;
          else failCount++;
        } catch {
          failCount++;
        }
      }
      await refreshPlugins();
      if (failCount === 0) {
        pushToast(`已全部更新 ${successCount} 款官方插件`, 'success');
      } else {
        pushToast(`更新完成：成功 ${successCount} 款，失败 ${failCount} 款`, 'error');
      }
    } finally {
      setInstallingId(null);
      setBatchUpdating(false);
    }
  };

  const handleDropBuiltin = async (targetId: BuiltinToggleableModuleId) => {
    if (!draggedBuiltinId || draggedBuiltinId === targetId) {
      setDraggedBuiltinId(null);
      setDragOverBuiltinId(null);
      return;
    }
    const list = [...config.enabledModules];
    const fromIdx = list.indexOf(draggedBuiltinId);
    const toIdx = list.indexOf(targetId);
    if (fromIdx >= 0 && toIdx >= 0) {
      const [moved] = list.splice(fromIdx, 1);
      list.splice(toIdx, 0, moved);
      await reorderBuiltinModules(list);
    }
    setDraggedBuiltinId(null);
    setDragOverBuiltinId(null);
  };

  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="max-w-5xl mx-auto space-y-5">
        {/* Hero header */}
        <div className="wb-card px-6 py-5 bg-gradient-to-br from-card via-card to-primary-soft/50 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary-soft text-primary flex items-center justify-center shrink-0">
              <Puzzle className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-txt">插件中心与 AI 扩展工坊</h2>
              <div className="text-xs text-txt-muted mt-0.5">
                已启用 {config.enabledModules.length} 个内置模块 ·{' '}
                {plugins.filter((p) => p.enabled && !p.error).length}/{plugins.length} 个扩展插件
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={handleInstallZip}
              className="wb-btn-outline text-sm whitespace-nowrap shrink-0"
            >
              <FileArchive className="w-4 h-4" /> 导入 ZIP
            </button>
            <button
              type="button"
              onClick={() => setTab('studio')}
              className="wb-btn-primary text-sm whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-4 h-4" /> AI 生成新功能
            </button>
          </div>
        </div>

        {/* Tab bar */}
        <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-2xl bg-card border border-border w-fit">
          {(
            [
              {
                id: 'builtin',
                label: `内置模块 ${config.enabledModules.length}/${TOGGLEABLE_BUILTIN_MODULES.length}`,
                icon: Layers,
                badge: 0,
              },
              {
                id: 'installed',
                label: `已安装插件 ${plugins.length}`,
                icon: Puzzle,
                badge: 0,
              },
              {
                id: 'catalog',
                label: catalogLoaded ? `官方精选 ${catalogItems.length}` : '官方精选',
                icon: Store,
                badge: updatableItems.length,
              },
              {
                id: 'studio',
                label: 'AI 插件工坊',
                icon: Sparkles,
                badge: 0,
              },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold transition whitespace-nowrap ${
                  active
                    ? 'bg-primary text-white shadow-sm'
                    : 'text-txt-secondary hover:text-txt hover:bg-hover'
                }`}
              >
                <Icon className="w-3.5 h-3.5" /> {t.label}
                {t.badge > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold leading-none ${
                      active ? 'bg-white/25 text-white' : 'bg-primary-soft text-primary'
                    }`}
                  >
                    {t.badge} 可更新
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Tab 1: Built-in Modules */}
        {tab === 'builtin' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-txt-muted">
                已启用 {config.enabledModules.length} / {TOGGLEABLE_BUILTIN_MODULES.length} 项 ·
                拖拽已启用卡片调整侧边栏顺序
              </div>
              <button
                type="button"
                onClick={async () => {
                  await resetBuiltinModules();
                  pushToast('已恢复全部默认内置模块与顺序', 'success');
                }}
                className="wb-btn-outline text-xs py-1.5 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" /> 恢复默认
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {orderedBuiltins.map((mod) => {
                const Icon = mod.icon;
                const enabled = enabledSet.has(mod.id);
                const enabledIdx = config.enabledModules.indexOf(mod.id);
                const isDragging = draggedBuiltinId === mod.id;
                const isDragOver = dragOverBuiltinId === mod.id && draggedBuiltinId !== mod.id;
                return (
                  <div
                    key={mod.id}
                    draggable={enabled}
                    onDragStart={(e) => {
                      if (!enabled) return;
                      setDraggedBuiltinId(mod.id);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', mod.id);
                    }}
                    onDragOver={(e) => {
                      if (!enabled || !draggedBuiltinId) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      if (dragOverBuiltinId !== mod.id) setDragOverBuiltinId(mod.id);
                    }}
                    onDragLeave={() => {
                      if (dragOverBuiltinId === mod.id) setDragOverBuiltinId(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (enabled) handleDropBuiltin(mod.id);
                    }}
                    onDragEnd={() => {
                      setDraggedBuiltinId(null);
                      setDragOverBuiltinId(null);
                    }}
                    className={`wb-card p-4 flex items-center gap-3 transition ${
                      enabled ? 'opacity-100' : 'opacity-65 bg-elevated/40'
                    } ${isDragging ? 'opacity-45 scale-[0.98]' : ''} ${
                      isDragOver ? 'ring-2 ring-primary border-primary' : ''
                    }`}
                  >
                    {enabled ? (
                      <div
                        title="拖拽调整顺序"
                        className="text-txt-muted hover:text-txt cursor-grab active:cursor-grabbing shrink-0"
                      >
                        <GripVertical className="w-4 h-4" />
                      </div>
                    ) : (
                      <div className="w-4 shrink-0" />
                    )}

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

                    <div className="flex items-center gap-2 shrink-0">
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
                            onClick={() =>
                              moveBuiltinModule(mod.id as BuiltinToggleableModuleId, 'down')
                            }
                            title="下移顺序"
                            className="p-0.5 text-txt-muted hover:text-txt disabled:opacity-25"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}

                      <WbSwitch
                        size="md"
                        checked={enabled}
                        onChange={(checked) =>
                          toggleBuiltinModule(mod.id as BuiltinToggleableModuleId, checked)
                        }
                        ariaLabel={mod.label}
                      />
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
                  className="wb-btn-outline text-xs py-1.5 whitespace-nowrap shrink-0"
                >
                  <FolderPlus className="w-3.5 h-3.5" /> 导入文件夹
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleInstallZip}
                  className="wb-btn-outline text-xs py-1.5 whitespace-nowrap shrink-0"
                >
                  <FileArchive className="w-3.5 h-3.5" /> 导入 ZIP
                </button>
                <button
                  type="button"
                  onClick={() => window.workbenchAPI.plugins.openFolder()}
                  className="wb-btn-outline text-xs py-1.5 whitespace-nowrap shrink-0"
                >
                  <FolderOpen className="w-3.5 h-3.5" /> 插件目录
                </button>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await refreshPlugins();
                  pushToast('已重新扫描本地插件目录', 'info');
                }}
                className="wb-btn-ghost text-xs py-1.5 whitespace-nowrap shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" /> 刷新
              </button>
            </div>

            {plugins.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-1 p-1 rounded-xl bg-card border border-border">
                  {(
                    [
                      { id: 'all', label: '全部' },
                      { id: 'enabled', label: '已启用' },
                      { id: 'disabled', label: '已停用' },
                      { id: 'pinned', label: '已放首页' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setInstalledFilter(f.id)}
                      className={`px-3 py-1 rounded-lg text-xs font-medium transition whitespace-nowrap ${
                        installedFilter === f.id
                          ? 'bg-primary text-white'
                          : 'text-txt-secondary hover:text-txt hover:bg-hover'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <div className="relative w-full sm:w-64">
                  <Search className="w-3.5 h-3.5 text-txt-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={installedQuery}
                    onChange={(e) => setInstalledQuery(e.target.value)}
                    placeholder="搜索已安装插件…"
                    className="wb-input text-xs pl-8 py-1.5"
                  />
                </div>
              </div>
            )}

            {plugins.length === 0 ? (
              <div className="wb-card p-10 text-center space-y-3">
                <Puzzle className="w-8 h-8 mx-auto text-txt-muted" />
                <div className="text-sm font-medium text-txt">暂无已安装的扩展插件</div>
                <div className="flex justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setTab('catalog')}
                    className="wb-btn-primary text-xs py-1.5 whitespace-nowrap shrink-0"
                  >
                    <Store className="w-3.5 h-3.5" /> 浏览官方精选
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('studio')}
                    className="wb-btn-outline text-xs py-1.5 whitespace-nowrap shrink-0"
                  >
                    <Sparkles className="w-3.5 h-3.5" /> AI 插件工坊
                  </button>
                </div>
              </div>
            ) : filteredInstalled.length === 0 ? (
              <div className="wb-card p-8 text-center space-y-2">
                <div className="text-sm font-medium text-txt">没有匹配的插件</div>
                <button
                  type="button"
                  onClick={() => {
                    setInstalledFilter('all');
                    setInstalledQuery('');
                  }}
                  className="wb-btn-outline text-xs py-1.5"
                >
                  重置筛选
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredInstalled.map((p) => {
                  const isOfficial =
                    p.manifest.author === 'DeskSill Official' ||
                    p.isExample ||
                    catalogById.has(p.manifest.id);
                  const catalogMatch = catalogById.get(p.manifest.id);
                  const hasUpdate = Boolean(
                    catalogMatch && compareSemver(catalogMatch.version, p.manifest.version) > 0
                  );
                  const pinned = pinnedIds.has(p.manifest.id);

                  return (
                    <div key={p.manifest.id} className="wb-card p-4 flex flex-col gap-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-xl bg-elevated flex items-center justify-center text-xl shrink-0">
                            {p.manifest.icon || '🧩'}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-sm font-semibold text-txt">
                                {p.manifest.name}
                              </span>
                              <span className="text-[10px] font-mono text-txt-muted">
                                v{p.manifest.version}
                              </span>
                              {isOfficial && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-primary-soft text-primary font-medium">
                                  官方
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-txt-muted mt-0.5 line-clamp-2">
                              {p.error || p.manifest.description || '本地沙箱插件'}
                            </div>
                          </div>
                        </div>
                        <WbSwitch
                          size="md"
                          checked={p.enabled}
                          disabled={Boolean(p.error)}
                          onChange={(checked) => handleTogglePlugin(p.manifest.id, checked)}
                          ariaLabel={`启用 ${p.manifest.name}`}
                        />
                      </div>

                      <PermissionBadges permissions={p.manifest.permissions} />

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-border">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => window.workbenchAPI.plugins.openFolder(p.manifest.id)}
                            className="wb-btn-ghost text-xs py-1 px-2 whitespace-nowrap shrink-0"
                          >
                            <FolderOpen className="w-3.5 h-3.5" /> 目录
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              openUninstallModal(p.manifest.id, p.manifest.name, p.manifest.icon)
                            }
                            className="wb-btn-ghost text-xs py-1 px-2 text-danger hover:text-danger whitespace-nowrap shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> 卸载
                          </button>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {hasUpdate && catalogMatch && (
                            <button
                              type="button"
                              disabled={Boolean(installingId) || batchUpdating}
                              onClick={() => handleInstallCatalogItem(catalogMatch, true)}
                              className="wb-btn-outline border-primary/40 text-primary text-xs py-1 px-2.5 whitespace-nowrap shrink-0"
                            >
                              {installingId === catalogMatch.id ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Download className="w-3 h-3" />
                              )}
                              更新到 v{catalogMatch.version}
                            </button>
                          )}
                          {p.enabled && !p.error && (
                            <>
                              <button
                                type="button"
                                onClick={() => togglePluginOnDashboard(p.manifest.id)}
                                title={pinned ? '从首页取消固定' : '固定到工作台首页'}
                                className={`text-xs py-1 px-2 whitespace-nowrap shrink-0 ${
                                  pinned
                                    ? 'wb-btn-outline border-primary/40 bg-primary-soft text-primary'
                                    : 'wb-btn-ghost'
                                }`}
                              >
                                {pinned ? (
                                  <PinOff className="w-3.5 h-3.5" />
                                ) : (
                                  <Pin className="w-3.5 h-3.5" />
                                )}
                                {pinned ? '已在首页' : '放首页'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setActiveModule(`plugin:${p.manifest.id}`)}
                                className="wb-btn-primary text-xs py-1 px-3 whitespace-nowrap shrink-0"
                              >
                                打开 <ExternalLink className="w-3 h-3" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Tab 3: Official Plugin Catalog */}
        {tab === 'catalog' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-txt-muted">
                {catalogLoaded && <span>共 {catalogItems.length} 款官方插件</span>}
                {catalogSource && (
                  <span className="px-2 py-0.5 rounded-full bg-elevated border border-border text-[11px] text-txt-secondary">
                    {catalogSource}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {updatableItems.length > 0 && (
                  <button
                    type="button"
                    disabled={batchUpdating || Boolean(installingId)}
                    onClick={handleBatchUpdateAll}
                    className="wb-btn-primary text-xs py-1.5 whitespace-nowrap shrink-0"
                  >
                    {batchUpdating ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" /> 正在更新…
                      </>
                    ) : (
                      <>
                        <Download className="w-3.5 h-3.5" /> 全部更新 ({updatableItems.length})
                      </>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => window.workbenchAPI.system.openExternalUrl(catalogRepoUrl)}
                  className="wb-btn-outline text-xs py-1.5 whitespace-nowrap shrink-0"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> GitHub 仓库
                </button>
                <button
                  type="button"
                  disabled={catalogLoading}
                  onClick={() => loadCatalog(true)}
                  className="wb-btn-ghost text-xs py-1.5 whitespace-nowrap shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${catalogLoading ? 'animate-spin' : ''}`} />{' '}
                  刷新目录
                </button>
              </div>
            </div>

            {catalogItems.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-1 p-1 rounded-xl bg-card border border-border">
                  {(
                    [
                      { id: 'all', label: '全部' },
                      { id: 'uninstalled', label: '未安装' },
                      { id: 'installed', label: '已安装' },
                      {
                        id: 'updatable',
                        label:
                          updatableItems.length > 0
                            ? `可更新 ${updatableItems.length}`
                            : '可更新',
                      },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setCatalogFilter(f.id)}
                      className={`px-3 py-1 rounded-lg text-xs font-medium transition whitespace-nowrap ${
                        catalogFilter === f.id
                          ? 'bg-primary text-white'
                          : 'text-txt-secondary hover:text-txt hover:bg-hover'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <div className="relative w-full sm:w-64">
                  <Search className="w-3.5 h-3.5 text-txt-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={catalogQuery}
                    onChange={(e) => setCatalogQuery(e.target.value)}
                    placeholder="搜索官方插件…"
                    className="wb-input text-xs pl-8 py-1.5"
                  />
                </div>
              </div>
            )}

            {catalogLoading && catalogItems.length === 0 ? (
              <div className="wb-card p-12 text-center space-y-2">
                <Loader2 className="w-7 h-7 mx-auto text-primary animate-spin" />
                <div className="text-sm font-medium text-txt">正在拉取官方插件目录…</div>
              </div>
            ) : catalogError && catalogItems.length === 0 ? (
              <div className="wb-card p-10 text-center space-y-3">
                <AlertTriangle className="w-8 h-8 mx-auto text-amber-500" />
                <div className="text-sm font-medium text-txt">{catalogError}</div>
                <div className="flex justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => loadCatalog(true)}
                    className="wb-btn-primary text-xs py-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> 重试
                  </button>
                  <button
                    type="button"
                    onClick={handleInstallZip}
                    className="wb-btn-outline text-xs py-1.5"
                  >
                    <FileArchive className="w-3.5 h-3.5" /> 手动导入 ZIP
                  </button>
                </div>
              </div>
            ) : catalogItems.length === 0 ? (
              <div className="wb-card p-10 text-center space-y-3">
                <Store className="w-8 h-8 mx-auto text-txt-muted" />
                <div className="text-sm font-medium text-txt">官方精选插件正在筹备上架</div>
                <div className="flex justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => window.workbenchAPI.system.openExternalUrl(catalogRepoUrl)}
                    className="wb-btn-outline text-xs py-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" /> 前往插件仓库
                  </button>
                  <button
                    type="button"
                    onClick={() => loadCatalog(true)}
                    className="wb-btn-ghost text-xs py-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> 重新检查
                  </button>
                </div>
              </div>
            ) : filteredCatalog.length === 0 ? (
              <div className="wb-card p-8 text-center space-y-2">
                <div className="text-sm font-medium text-txt">没有匹配的官方插件</div>
                <button
                  type="button"
                  onClick={() => {
                    setCatalogFilter('all');
                    setCatalogQuery('');
                  }}
                  className="wb-btn-outline text-xs py-1.5"
                >
                  重置筛选
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredCatalog.map((item) => {
                  const installed = plugins.find((p) => p.manifest.id === item.id);
                  const hasUpdate = Boolean(
                    installed && compareSemver(item.version, installed.manifest.version) > 0
                  );
                  const isBusy = installingId === item.id;
                  const pinned = pinnedIds.has(item.id);
                  const sizeKb = item.sizeBytes
                    ? `${Math.max(1, Math.round(item.sizeBytes / 1024))} KB`
                    : null;

                  return (
                    <div key={item.id} className="wb-card p-4 flex flex-col gap-3">
                      <div className="flex items-start gap-3">
                        <div className="w-11 h-11 rounded-xl bg-elevated flex items-center justify-center text-2xl shrink-0">
                          {item.icon || '🧩'}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-sm font-semibold text-txt">{item.name}</span>
                            <span className="text-[10px] font-mono text-txt-muted">
                              v{item.version}
                            </span>
                            {sizeKb && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-elevated text-txt-muted font-mono">
                                {sizeKb}
                              </span>
                            )}
                            {hasUpdate && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-primary-soft text-primary font-semibold">
                                可更新
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-txt-muted mt-1 line-clamp-2">
                            {item.description}
                          </div>
                        </div>
                      </div>

                      <PermissionBadges permissions={item.permissions} />

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-border">
                        <span className="text-[11px] text-txt-muted">{item.author}</span>
                        <div className="flex items-center gap-1.5">
                          {installed && !hasUpdate ? (
                            installed.error ? (
                              <>
                                <span className="text-xs text-danger font-medium px-2">
                                  加载异常
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setTab('installed')}
                                  className="wb-btn-outline text-xs py-1 px-3 whitespace-nowrap shrink-0"
                                >
                                  去查看
                                </button>
                              </>
                            ) : !installed.enabled ? (
                              <>
                                <span className="text-xs text-txt-muted font-medium px-2">
                                  已停用
                                </span>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleTogglePlugin(item.id, true)}
                                  className="wb-btn-outline text-xs py-1 px-3 whitespace-nowrap shrink-0"
                                >
                                  启用
                                </button>
                              </>
                            ) : (
                              <>
                                <span className="inline-flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400 font-medium px-1.5 whitespace-nowrap">
                                  <Check className="w-3.5 h-3.5" /> 已安装
                                </span>
                                <button
                                  type="button"
                                  onClick={() => togglePluginOnDashboard(item.id)}
                                  title={pinned ? '从首页取消固定' : '固定到工作台首页'}
                                  className={`text-xs py-1 px-2 whitespace-nowrap shrink-0 ${
                                    pinned
                                      ? 'wb-btn-outline border-primary/40 bg-primary-soft text-primary'
                                      : 'wb-btn-ghost'
                                  }`}
                                >
                                  {pinned ? (
                                    <PinOff className="w-3.5 h-3.5" />
                                  ) : (
                                    <Pin className="w-3.5 h-3.5" />
                                  )}
                                  {pinned ? '已在首页' : '放首页'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setActiveModule(`plugin:${item.id}`)}
                                  className="wb-btn-outline text-xs py-1 px-3 whitespace-nowrap shrink-0"
                                >
                                  打开
                                </button>
                              </>
                            )
                          ) : (
                            <button
                              type="button"
                              disabled={Boolean(installingId) || batchUpdating}
                              onClick={() => handleInstallCatalogItem(item, hasUpdate)}
                              className="wb-btn-primary text-xs py-1.5 px-3.5 whitespace-nowrap shrink-0"
                            >
                              {isBusy ? (
                                <>
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> 安装中…
                                </>
                              ) : hasUpdate ? (
                                <>
                                  <Download className="w-3.5 h-3.5" /> 更新到 v{item.version}
                                </>
                              ) : (
                                <>
                                  <Download className="w-3.5 h-3.5" /> 一键安装
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Tab 4: AI Agent Prompt Studio */}
        {tab === 'studio' && <AgentPromptStudio />}
      </div>

      {/* Uninstall confirmation modal */}
      <Modal
        open={Boolean(uninstallTarget)}
        title="确认卸载插件"
        maxWidthClass="max-w-md"
        onClose={() => {
          if (!uninstalling) setUninstallTarget(null);
        }}
      >
        {uninstallTarget && (
          <div className="space-y-4">
            <div className="flex items-center gap-3 p-3.5 rounded-xl bg-elevated border border-border">
              <div className="w-10 h-10 rounded-xl bg-card border border-border flex items-center justify-center text-xl shrink-0">
                {uninstallTarget.icon || '🧩'}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-txt truncate">
                  {uninstallTarget.name}
                </div>
                <div className="text-xs text-txt-muted font-mono truncate">
                  {uninstallTarget.id}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-elevated/60 border border-border">
              <div className="text-sm font-medium text-txt">保留该插件的历史数据</div>
              <WbSwitch
                size="md"
                checked={keepDataOnUninstall}
                onChange={setKeepDataOnUninstall}
                ariaLabel="保留该插件的历史数据"
              />
            </div>

            {!keepDataOnUninstall && (
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-red-500/10 border border-red-500/25 text-xs text-danger">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>关闭后将一并清空历史数据，无法恢复</span>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={uninstalling}
                onClick={() => setUninstallTarget(null)}
                className="wb-btn-outline text-xs py-1.5"
              >
                取消
              </button>
              <button
                type="button"
                disabled={uninstalling}
                onClick={handleConfirmUninstall}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-1.5 rounded-xl text-xs font-semibold bg-danger text-white hover:opacity-90 transition cursor-pointer disabled:opacity-50"
              >
                {uninstalling ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" /> 卸载中…
                  </>
                ) : (
                  '确认卸载'
                )}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
