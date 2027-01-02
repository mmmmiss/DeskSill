import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getThemeSnapshotForPlugin } from '../../core/themes';
import { useAppStore } from '../../store/useAppStore';
import { useDataStore } from '../../store/useDataStore';
import { usePomodoroStore } from '../../store/usePomodoroStore';
import type { InstalledPlugin, ModuleId, PluginPermission } from '../../types/workbench';

interface PluginSandboxFrameProps {
  plugin: InstalledPlugin;
  mode: 'full' | 'widget';
  reloadNonce?: number;
  interactive?: boolean;
  className?: string;
}

export const PluginSandboxFrame: React.FC<PluginSandboxFrameProps> = ({
  plugin,
  mode,
  reloadNonce = 0,
  interactive = true,
  className = '',
}) => {
  const effectiveTheme = useAppStore((s) => s.effectiveTheme);
  const accentColor = useAppStore((s) => s.config?.accentColor || 'sky');
  const setActiveModule = useAppStore((s) => s.setActiveModule);
  const pushToast = useAppStore((s) => s.pushToast);
  const bumpTodos = useDataStore((s) => s.bumpTodos);
  const bumpNotes = useDataStore((s) => s.bumpNotes);

  const containerRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const themeRef = useRef(effectiveTheme);
  const accentRef = useRef(accentColor);
  themeRef.current = effectiveTheme;
  accentRef.current = accentColor;

  const pluginId = plugin.manifest.id;
  const isWidget = mode === 'widget';
  const [iframeReady, setIframeReady] = useState(false);
  const [shouldMount, setShouldMount] = useState(!isWidget);

  // Lazy-mount widget iframes when near viewport to keep Dashboard startup snappy
  useEffect(() => {
    if (!isWidget) {
      setShouldMount(true);
      return;
    }
    if (shouldMount) return;
    const node = containerRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setShouldMount(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setShouldMount(true);
          observer.disconnect();
        }
      },
      { rootMargin: '140px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [isWidget, shouldMount]);

  const rawEntryUrl = isWidget
    ? plugin.widgetEntryUrl || plugin.entryUrl
    : plugin.entryUrl;

  const iframeSrc = useMemo(() => {
    if (!rawEntryUrl) return '';
    const sep = rawEntryUrl.includes('?') ? '&' : '?';
    const modeParam = isWidget ? '&_m=widget' : '';
    return `${rawEntryUrl}${sep}_t=${encodeURIComponent(themeRef.current)}&_a=${encodeURIComponent(accentRef.current)}${modeParam}&_r=${reloadNonce}`;
  }, [rawEntryUrl, pluginId, isWidget, reloadNonce]);

  // Reset opacity guard when switching plugins, mode, or reloading
  useEffect(() => {
    setIframeReady(false);
    const guard = window.setTimeout(() => setIframeReady(true), 320);
    return () => window.clearTimeout(guard);
  }, [pluginId, mode, reloadNonce]);

  const markReady = useCallback(() => {
    requestAnimationFrame(() => setIframeReady(true));
  }, []);

  const sendTheme = useCallback(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    const snap = getThemeSnapshotForPlugin(effectiveTheme, accentColor);
    if (isWidget && snap.vars['--bg-card']) {
      snap.vars = { ...snap.vars, '--bg-app': snap.vars['--bg-card'] };
    }
    win.postMessage(
      { __desksill: true, __studydesk: true, type: 'theme-update', theme: snap },
      '*'
    );
  }, [effectiveTheme, accentColor, isWidget]);

  const sendThemeRef = useRef(sendTheme);
  sendThemeRef.current = sendTheme;

  useEffect(() => {
    if (shouldMount) sendTheme();
  }, [sendTheme, reloadNonce, shouldMount]);

  // Handle postMessage RPC bridge from sandboxed plugin iframe
  useEffect(() => {
    let disposed = false;
    const perms = new Set<PluginPermission>(plugin.manifest.permissions || []);

    const isActiveSource = (sourceWin: MessageEventSource | null) =>
      !disposed && Boolean(sourceWin) && iframeRef.current?.contentWindow === sourceWin;

    const requirePerm = (p: PluginPermission) => {
      if (!perms.has(p)) {
        throw new Error(`插件「${plugin.manifest.name}」未声明 ${p} 权限`);
      }
    };

    const reply = (
      sourceWin: MessageEventSource | null,
      id: string,
      ok: boolean,
      data?: unknown,
      error?: string
    ) => {
      if (!isActiveSource(sourceWin)) return;
      iframeRef.current?.contentWindow?.postMessage(
        { __desksill: true, __studydesk: true, type: 'response', id, ok, data, error },
        '*'
      );
    };

    const onMessage = async (event: MessageEvent) => {
      const sourceWin = event.source;
      if (!isActiveSource(sourceWin)) return;
      const msg = event.data;
      if (!msg || (!msg.__desksill && !msg.__studydesk)) return;

      if (msg.type === 'ready') {
        sendThemeRef.current();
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
            if (!isActiveSource(sourceWin)) return;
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
            if (!isActiveSource(sourceWin)) return;
            bumpTodos();
            data = created;
            break;
          }
          case 'notes.list':
            requirePerm('notes:read');
            data = await window.workbenchAPI.notes.list();
            break;
          case 'notes.get': {
            requirePerm('notes:read');
            const notePath = String(params.path || '').trim();
            if (!notePath) {
              throw new Error('notes.get 需要提供笔记路径 path');
            }
            data = await window.workbenchAPI.notes.get(notePath);
            break;
          }
          case 'notes.create': {
            requirePerm('notes:write');
            const note = await window.workbenchAPI.notes.create({
              folder: typeof params.folder === 'string' ? params.folder : '插件记录',
              title: String(params.title || '来自插件的笔记'),
              tags: Array.isArray(params.tags) ? params.tags.map(String) : ['插件'],
              content: String(params.content || ''),
            });
            if (!isActiveSource(sourceWin)) return;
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
          case 'navigate': {
            requirePerm('navigate');
            const targetId = String(params.moduleId || 'dashboard').trim();
            const appState = useAppStore.getState();
            const alwaysAllowed = new Set(['dashboard', 'plugins', 'settings']);
            const enabledBuiltins = new Set<string>(appState.config?.enabledModules || []);
            let allowed = alwaysAllowed.has(targetId) || enabledBuiltins.has(targetId);
            if (!allowed && targetId.startsWith('plugin:')) {
              const targetPluginId = targetId.slice('plugin:'.length);
              allowed = appState.plugins.some(
                (p) => p.manifest.id === targetPluginId && p.enabled && !p.error
              );
            }
            if (!allowed) {
              throw new Error(`目标模块不可用或已停用：${targetId}`);
            }
            if (!isActiveSource(sourceWin)) return;
            setActiveModule(targetId as ModuleId);
            data = true;
            break;
          }
          case 'openExternal': {
            requirePerm('openExternal');
            const targetUrl = String(params.url || '').trim();
            if (!targetUrl) {
              throw new Error('openExternal 需要提供目标链接 url');
            }
            const res = await window.workbenchAPI.plugins.openExternal(pluginId, targetUrl);
            if (!res.ok) {
              throw new Error(res.error || '打开外部链接失败');
            }
            data = true;
            break;
          }
          default:
            throw new Error(`未知 SDK 方法：${method}`);
        }
        reply(sourceWin, id, true, data);
      } catch (err) {
        reply(sourceWin, id, false, undefined, err instanceof Error ? err.message : String(err));
      }
    };

    window.addEventListener('message', onMessage);
    return () => {
      disposed = true;
      window.removeEventListener('message', onMessage);
    };
  }, [plugin, pluginId, markReady, pushToast, bumpTodos, bumpNotes, setActiveModule]);

  const bgClass = isWidget ? 'bg-card' : 'bg-app';

  return (
    <div ref={containerRef} className={`w-full h-full relative ${bgClass} ${className}`}>
      {shouldMount && iframeSrc && (
        <iframe
          key={`${pluginId}:${mode}:${reloadNonce}`}
          ref={iframeRef}
          title={plugin.manifest.name}
          src={iframeSrc}
          sandbox="allow-scripts allow-forms allow-downloads"
          style={{ colorScheme: effectiveTheme }}
          onLoad={() => {
            sendTheme();
            markReady();
          }}
          className={`w-full h-full border-0 ${bgClass} transition-opacity duration-100 ${
            interactive ? '' : 'pointer-events-none select-none'
          } ${iframeReady ? 'opacity-100' : 'opacity-0'}`}
        />
      )}
    </div>
  );
};
