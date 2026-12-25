import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, FolderOpen, Puzzle, RefreshCw, Shield } from 'lucide-react';
import { getThemeSnapshotForPlugin } from '../../core/themes';
import { useAppStore } from '../../store/useAppStore';
import { useDataStore } from '../../store/useDataStore';
import { usePomodoroStore } from '../../store/usePomodoroStore';
import type { InstalledPlugin, ModuleId, PluginPermission } from '../../types/workbench';

interface PluginHostViewProps {
  pluginId: string;
}

export const PluginHostView: React.FC<PluginHostViewProps> = ({ pluginId }) => {
  const plugins = useAppStore((s) => s.plugins);
  const effectiveTheme = useAppStore((s) => s.effectiveTheme);
  const accentColor = useAppStore((s) => s.config?.accentColor || 'sky');
  const setActiveModule = useAppStore((s) => s.setActiveModule);
  const pushToast = useAppStore((s) => s.pushToast);
  const bumpTodos = useDataStore((s) => s.bumpTodos);
  const bumpNotes = useDataStore((s) => s.bumpNotes);

  const iframeRef = useRef<HTMLIFrameElement>(null);
  const themeRef = useRef(effectiveTheme);
  const accentRef = useRef(accentColor);
  themeRef.current = effectiveTheme;
  accentRef.current = accentColor;

  const [reloadNonce, setReloadNonce] = useState(0);
  const [iframeReady, setIframeReady] = useState(false);

  const plugin: InstalledPlugin | undefined = useMemo(
    () => plugins.find((p) => p.manifest.id === pluginId),
    [plugins, pluginId]
  );

  const pluginEntryUrl = plugin?.entryUrl || '';
  const iframeSrc = useMemo(() => {
    if (!pluginEntryUrl) return '';
    const sep = pluginEntryUrl.includes('?') ? '&' : '?';
    return `${pluginEntryUrl}${sep}_t=${encodeURIComponent(themeRef.current)}&_a=${encodeURIComponent(accentRef.current)}&_r=${reloadNonce}`;
  }, [pluginEntryUrl, pluginId, reloadNonce]);

  // Reset opacity guard when switching plugins or reloading
  useEffect(() => {
    setIframeReady(false);
    const guard = window.setTimeout(() => setIframeReady(true), 300);
    return () => window.clearTimeout(guard);
  }, [pluginId, reloadNonce]);

  const markReady = useCallback(() => {
    requestAnimationFrame(() => setIframeReady(true));
  }, []);

  const sendTheme = useCallback(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    const snap = getThemeSnapshotForPlugin(effectiveTheme, accentColor);
    win.postMessage({ __desksill: true, __studydesk: true, type: 'theme-update', theme: snap }, '*');
  }, [effectiveTheme, accentColor]);

  // Push updated theme variables whenever app theme/accent changes
  useEffect(() => {
    sendTheme();
  }, [sendTheme, reloadNonce]);

  // Handle postMessage RPC bridge from sandboxed plugin iframe
  useEffect(() => {
    if (!plugin) return;
    const perms = new Set<PluginPermission>(plugin.manifest.permissions || []);

    const requirePerm = (p: PluginPermission) => {
      if (!perms.has(p)) {
        throw new Error(`插件「${plugin.manifest.name}」未声明 ${p} 权限`);
      }
    };

    const reply = (id: string, ok: boolean, data?: unknown, error?: string) => {
      iframeRef.current?.contentWindow?.postMessage(
        { __desksill: true, __studydesk: true, type: 'response', id, ok, data, error },
        '*'
      );
    };

    const onMessage = async (event: MessageEvent) => {
      if (event.source !== iframeRef.current?.contentWindow) return;
      const msg = event.data;
      if (!msg || (!msg.__desksill && !msg.__studydesk)) return;

      if (msg.type === 'ready') {
        sendTheme();
        markReady();
        return;
      }
      if (msg.type !== 'request' || !msg.id) return;

      const { id, method, params = {} } = msg as {
        id: string;
        method: string;
        params?: Record<string, unknown>;
      };

      try {
        let data: unknown = null;
        switch (method) {
          case 'storage.get':
            requirePerm('storage');
            data = await window.workbenchAPI.plugins.kvGet(pluginId, String(params.key || ''));
            break;
          case 'storage.set':
            requirePerm('storage');
            await window.workbenchAPI.plugins.kvSet(pluginId, String(params.key || ''), params.value);
            data = true;
            break;
          case 'storage.remove':
            requirePerm('storage');
            await window.workbenchAPI.plugins.kvDelete(pluginId, String(params.key || ''));
            data = true;
            break;
          case 'storage.list':
            requirePerm('storage');
            data = await window.workbenchAPI.plugins.kvList(pluginId);
            break;
          case 'toast':
            requirePerm('toast');
            pushToast(
              String(params.message || ''),
              params.kind === 'success' || params.kind === 'error' ? params.kind : 'info'
            );
            data = true;
            break;
          case 'todos.list':
            requirePerm('todos:read');
            data = await window.workbenchAPI.todo.list();
            break;
          case 'todos.create': {
            requirePerm('todos:write');
            const created = await window.workbenchAPI.todo.create({
              title: String(params.title || '来自插件的待办'),
              description: typeof params.description === 'string' ? params.description : undefined,
              category: typeof params.category === 'string' ? params.category : '学习',
              priority:
                params.priority === 'high' || params.priority === 'low' ? params.priority : 'medium',
              due_date: typeof params.due_date === 'string' ? params.due_date : null,
              estimated_pomodoros:
                typeof params.estimated_pomodoros === 'number' ? params.estimated_pomodoros : 1,
            });
            bumpTodos();
            data = created;
            break;
          }
          case 'notes.list':
            requirePerm('notes:read');
            data = await window.workbenchAPI.notes.list();
            break;
          case 'notes.create': {
            requirePerm('notes:write');
            const note = await window.workbenchAPI.notes.create({
              folder: typeof params.folder === 'string' ? params.folder : '插件记录',
              title: String(params.title || '来自插件的笔记'),
              tags: Array.isArray(params.tags) ? params.tags.map(String) : ['插件'],
              content: String(params.content || ''),
            });
            bumpNotes();
            data = note;
            break;
          }
          case 'pomodoro.getStats':
            requirePerm('pomodoro:read');
            data = await window.workbenchAPI.pomodoro.getStats();
            break;
          case 'pomodoro.getLiveState': {
            requirePerm('pomodoro:read');
            const ps = usePomodoroStore.getState();
            data = {
              mode: ps.mode,
              status: ps.status,
              remainingSeconds: ps.remainingSeconds,
              elapsedSeconds: ps.elapsedSeconds,
              totalSeconds: ps.totalSeconds,
              completedCycles: ps.completedCycles,
              topic: ps.boundTodoTitle || ps.topic,
            };
            break;
          }
          case 'checkin.getSummary':
            requirePerm('checkin:read');
            data = await window.workbenchAPI.checkin.getSummary();
            break;
          case 'navigate':
            requirePerm('navigate');
            setActiveModule(String(params.moduleId || 'dashboard') as ModuleId);
            data = true;
            break;
          default:
            throw new Error(`未知 SDK 方法：${method}`);
        }
        reply(id, true, data);
      } catch (err) {
        reply(id, false, undefined, err instanceof Error ? err.message : String(err));
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [plugin, pluginId, sendTheme, markReady, pushToast, bumpTodos, bumpNotes, setActiveModule]);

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
              title={`已授权权限：${plugin.manifest.permissions.join(', ')}`}
              className="hidden sm:inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-elevated text-txt-muted"
            >
              <Shield className="w-3 h-3" /> {plugin.manifest.permissions.length} 项权限
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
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
      <iframe
        key={`${pluginId}:${reloadNonce}`}
        ref={iframeRef}
        title={plugin.manifest.name}
        src={iframeSrc}
        sandbox="allow-scripts allow-forms allow-modals allow-downloads"
        style={{ colorScheme: effectiveTheme }}
        onLoad={() => {
          sendTheme();
          markReady();
        }}
        className={`flex-1 w-full h-full border-0 bg-app transition-opacity duration-100 ${
          iframeReady ? 'opacity-100' : 'opacity-0'
        }`}
      />
    </div>
  );
};
