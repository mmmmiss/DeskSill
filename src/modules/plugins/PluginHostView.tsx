import React, { useMemo, useState } from 'react';
import { AlertTriangle, FolderOpen, Pin, PinOff, Puzzle, RefreshCw, Shield } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import type { InstalledPlugin } from '../../types/workbench';
import { getPermissionLabel } from './agentPromptTemplate';
import { PluginSandboxFrame } from './PluginSandboxFrame';

interface PluginHostViewProps {
  pluginId: string;
}

export const PluginHostView: React.FC<PluginHostViewProps> = ({ pluginId }) => {
  const plugins = useAppStore((s) => s.plugins);
  const config = useAppStore((s) => s.config);
  const setActiveModule = useAppStore((s) => s.setActiveModule);
  const togglePluginOnDashboard = useAppStore((s) => s.togglePluginOnDashboard);
  const refreshPlugins = useAppStore((s) => s.refreshPlugins);
  const pushToast = useAppStore((s) => s.pushToast);

  const [reloadNonce, setReloadNonce] = useState(0);
  const [enabling, setEnabling] = useState(false);

  const plugin: InstalledPlugin | undefined = useMemo(
    () => plugins.find((p) => p.manifest.id === pluginId),
    [plugins, pluginId]
  );

  const isPinned = Boolean(
    config?.dashboard?.cards?.some((c) => c.id === `plugin:${pluginId}` && c.visible)
  );

  const handleEnablePlugin = async () => {
    if (!plugin || enabling) return;
    setEnabling(true);
    try {
      await window.workbenchAPI.plugins.setEnabled(plugin.manifest.id, true);
      await refreshPlugins();
      pushToast(`已启用「${plugin.manifest.name}」`, 'success');
    } catch (err) {
      pushToast(`启用失败：${err instanceof Error ? err.message : String(err)}`, 'error');
    } finally {
      setEnabling(false);
    }
  };

  if (!plugin) {
    return (
      <div className="h-full flex flex-col items-center justify-center p-8 text-center gap-3">
        <AlertTriangle className="w-8 h-8 text-warning" />
        <div className="text-sm font-medium text-txt">未找到插件「{pluginId}」</div>
        <button type="button" onClick={() => setActiveModule('plugins')} className="wb-btn-primary text-xs">
          返回插件中心
        </button>
      </div>
    );
  }

  if (plugin.error) {
    return (
      <div className="h-full flex flex-col items-center justify-center p-8 text-center gap-3">
        <AlertTriangle className="w-8 h-8 text-danger" />
        <div className="text-sm font-medium text-txt">插件「{plugin.manifest.name}」加载异常</div>
        <div className="text-xs text-txt-muted max-w-md">{plugin.error}</div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => window.workbenchAPI.plugins.openFolder(pluginId)}
            className="wb-btn-outline text-xs"
          >
            打开插件目录
          </button>
          <button type="button" onClick={() => setActiveModule('plugins')} className="wb-btn-primary text-xs">
            返回插件中心
          </button>
        </div>
      </div>
    );
  }

  if (!plugin.enabled) {
    return (
      <div className="h-full flex flex-col items-center justify-center p-8 text-center gap-3">
        <Puzzle className="w-8 h-8 text-txt-muted" />
        <div className="text-sm font-medium text-txt">插件「{plugin.manifest.name}」已停用</div>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={enabling}
            onClick={handleEnablePlugin}
            className="wb-btn-primary text-xs"
          >
            {enabling ? '启用中…' : '重新启用'}
          </button>
          <button
            type="button"
            onClick={() => setActiveModule('plugins')}
            className="wb-btn-outline text-xs"
          >
            返回插件中心
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col bg-app overflow-hidden">
      {/* Compact plugin toolbar */}
      <div className="h-10 shrink-0 px-4 border-b border-border bg-card flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-base leading-none">{plugin.manifest.icon || '🧩'}</span>
          <span className="text-sm font-semibold text-txt truncate">{plugin.manifest.name}</span>
          <span className="text-[11px] font-mono text-txt-muted">v{plugin.manifest.version}</span>
          {plugin.manifest.permissions.length > 0 && (
            <span
              title={plugin.manifest.permissions.map(getPermissionLabel).join('、')}
              className="hidden sm:inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-elevated text-txt-muted"
            >
              <Shield className="w-3 h-3" /> {plugin.manifest.permissions.length} 项权限
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => togglePluginOnDashboard(pluginId)}
            title={isPinned ? '从工作台首页取消固定' : '固定到工作台首页'}
            className={`text-xs py-1 px-2.5 ${isPinned ? 'wb-btn-outline border-primary/40 bg-primary-soft text-primary' : 'wb-btn-ghost'}`}
          >
            {isPinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
            {isPinned ? '已在首页' : '固定到首页'}
          </button>
          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            title="热重载插件页面"
            className="wb-btn-ghost text-xs py-1 px-2"
          >
            <RefreshCw className="w-3.5 h-3.5" /> 热重载
          </button>
          <button
            type="button"
            onClick={() => window.workbenchAPI.plugins.openFolder(pluginId)}
            title="打开插件本地源码目录"
            className="wb-btn-ghost text-xs py-1 px-2"
          >
            <FolderOpen className="w-3.5 h-3.5" /> 源码
          </button>
          <button
            type="button"
            onClick={() => setActiveModule('plugins')}
            className="wb-btn-outline text-xs py-1 px-2.5"
          >
            <Puzzle className="w-3.5 h-3.5" /> 插件中心
          </button>
        </div>
      </div>

      {/* Isolated Sandbox Iframe */}
      <PluginSandboxFrame
        plugin={plugin}
        mode="full"
        reloadNonce={reloadNonce}
        className="flex-1 min-h-0"
      />
    </div>
  );
};
