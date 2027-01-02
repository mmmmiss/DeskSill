import { BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { loadConfig, updateConfig } from '../config';
import {
  checkPluginExternalRateLimit,
  validatePluginExternalUrl,
} from '../plugins/externalUrlGuard';
import {
  getPluginsRoot,
  installExamplePlugin,
  installPluginFromBundle,
  installPluginFromFolder,
  installPluginFromZip,
  listInstalledPlugins,
  pluginKvDelete,
  pluginKvGet,
  pluginKvList,
  pluginKvSet,
  uninstallPlugin,
} from '../plugins/pluginManager';
import {
  fetchOfficialPluginCatalog,
  installOfficialCatalogPlugin,
} from '../plugins/pluginCatalog';
import type { PluginBundlePayload } from '../../src/types/workbench';
import type { SystemIpcContext } from './system.ipc';
import { resolveSafeSubPath } from '../workspace';

export function registerPluginsIpc(ctx: SystemIpcContext): void {
  ipcMain.handle('plugins:list', () => {
    const cfg = loadConfig();
    return listInstalledPlugins(ctx.getWorkspacePath(), cfg.disabledPlugins);
  });

  ipcMain.handle('plugins:setEnabled', (_e, id: string, enabled: boolean) => {
    const cfg = loadConfig();
    const set = new Set(cfg.disabledPlugins);
    if (enabled) set.delete(id);
    else set.add(id);
    const nextCfg = updateConfig({ disabledPlugins: Array.from(set) });
    return listInstalledPlugins(ctx.getWorkspacePath(), nextCfg.disabledPlugins);
  });

  ipcMain.handle('plugins:installFromFolder', async () => {
    const res = await dialog.showOpenDialog({
      title: '选择插件文件夹（需包含 manifest.json）',
      properties: ['openDirectory'],
    });
    if (res.canceled || !res.filePaths.length) return { canceled: true };
    const installed = installPluginFromFolder(ctx.getWorkspacePath(), res.filePaths[0]);
    if (!installed.ok) return { error: installed.error };
    const cfg = loadConfig();
    if (cfg.disabledPlugins.includes(installed.plugin.manifest.id)) {
      updateConfig({
        disabledPlugins: cfg.disabledPlugins.filter((id) => id !== installed.plugin.manifest.id),
      });
    }
    return { plugin: installed.plugin };
  });

  ipcMain.handle('plugins:installFromZip', async () => {
    const res = await dialog.showOpenDialog({
      title: '选择插件 ZIP 压缩包',
      properties: ['openFile'],
      filters: [{ name: 'ZIP 插件包', extensions: ['zip'] }],
    });
    if (res.canceled || !res.filePaths.length) return { canceled: true };
    const installed = await installPluginFromZip(ctx.getWorkspacePath(), res.filePaths[0]);
    if (!installed.ok) return { error: installed.error };
    const cfg = loadConfig();
    if (cfg.disabledPlugins.includes(installed.plugin.manifest.id)) {
      updateConfig({
        disabledPlugins: cfg.disabledPlugins.filter((id) => id !== installed.plugin.manifest.id),
      });
    }
    return { plugin: installed.plugin };
  });

  ipcMain.handle('plugins:installFromBundle', (_e, bundle: PluginBundlePayload) => {
    const installed = installPluginFromBundle(ctx.getWorkspacePath(), bundle);
    if (!installed.ok) return { error: installed.error };
    const cfg = loadConfig();
    if (cfg.disabledPlugins.includes(installed.plugin.manifest.id)) {
      updateConfig({
        disabledPlugins: cfg.disabledPlugins.filter((id) => id !== installed.plugin.manifest.id),
      });
    }
    return { plugin: installed.plugin };
  });

  ipcMain.handle('plugins:installExample', (_e, exampleId: string) => {
    const installed = installExamplePlugin(ctx.getWorkspacePath(), exampleId);
    if (!installed.ok) return { error: installed.error };
    const cfg = loadConfig();
    if (cfg.disabledPlugins.includes(installed.plugin.manifest.id)) {
      updateConfig({
        disabledPlugins: cfg.disabledPlugins.filter((id) => id !== installed.plugin.manifest.id),
      });
    }
    return { plugin: installed.plugin };
  });

  ipcMain.handle('plugins:fetchCatalog', async () => {
    return fetchOfficialPluginCatalog();
  });

  ipcMain.handle(
    'plugins:installFromCatalog',
    async (_e, item: { id: string; zipPath: string; sha256?: string }) => {
      const installed = await installOfficialCatalogPlugin(ctx.getWorkspacePath(), item);
      if (!installed.ok) return { error: installed.error };
      const cfg = loadConfig();
      if (cfg.disabledPlugins.includes(installed.plugin.manifest.id)) {
        updateConfig({
          disabledPlugins: cfg.disabledPlugins.filter((id) => id !== installed.plugin.manifest.id),
        });
      }
      return { plugin: installed.plugin, sourceLabel: installed.sourceLabel };
    }
  );

  ipcMain.handle(
    'plugins:uninstall',
    (_e, pluginId: string, options?: { purgeData?: boolean }) => {
      uninstallPlugin(ctx.getWorkspacePath(), pluginId, options);
      const cfg = loadConfig();
      const dashId = `plugin:${pluginId}`;
      const hasDisabled = cfg.disabledPlugins.includes(pluginId);
      const hasDashCard = cfg.dashboard.cards.some((c) => c.id === dashId);
      const hasTrusted = Boolean(cfg.trustedExternalProtocols?.[pluginId]);
      if (hasDisabled || hasDashCard || hasTrusted) {
        const nextTrusted = hasTrusted
          ? { ...(cfg.trustedExternalProtocols || {}) }
          : undefined;
        if (nextTrusted) delete nextTrusted[pluginId];
        updateConfig({
          ...(hasDisabled
            ? { disabledPlugins: cfg.disabledPlugins.filter((id) => id !== pluginId) }
            : {}),
          ...(hasDashCard
            ? {
                dashboard: {
                  ...cfg.dashboard,
                  cards: cfg.dashboard.cards.filter((c) => c.id !== dashId),
                },
              }
            : {}),
          ...(nextTrusted ? { trustedExternalProtocols: nextTrusted } : {}),
        });
      }
    }
  );

  ipcMain.handle('plugins:openFolder', async (_e, pluginId?: string) => {
    const root = getPluginsRoot(ctx.getWorkspacePath());
    if (pluginId) {
      try {
        const target = resolveSafeSubPath(root, pluginId);
        await shell.openPath(target);
        return;
      } catch {
        // fallback to root
      }
    }
    await shell.openPath(root);
  });

  ipcMain.handle('plugins:kvGet', (_e, pluginId: string, key: string) =>
    pluginKvGet(pluginId, key)
  );
  ipcMain.handle('plugins:kvSet', (_e, pluginId: string, key: string, value: unknown) =>
    pluginKvSet(pluginId, key, value)
  );
  ipcMain.handle('plugins:kvDelete', (_e, pluginId: string, key: string) =>
    pluginKvDelete(pluginId, key)
  );
  ipcMain.handle('plugins:kvList', (_e, pluginId: string) => pluginKvList(pluginId));

  ipcMain.handle(
    'plugins:revokeExternalProtocol',
    (_e, pluginId: string, protocol?: string) => {
      const id = String(pluginId || '').trim();
      const cfg = loadConfig();
      const nextMap: Record<string, string[]> = { ...(cfg.trustedExternalProtocols || {}) };
      if (id === '*') {
        return updateConfig({ trustedExternalProtocols: {} });
      }
      if (!id || !nextMap[id]) {
        return cfg;
      }
      if (protocol && String(protocol).trim()) {
        const targetProto = String(protocol).trim().toLowerCase();
        const filtered = (nextMap[id] || []).filter((p) => p.toLowerCase() !== targetProto);
        if (filtered.length > 0) {
          nextMap[id] = filtered;
        } else {
          delete nextMap[id];
        }
      } else {
        delete nextMap[id];
      }
      return updateConfig({ trustedExternalProtocols: nextMap });
    }
  );

  ipcMain.handle(
    'plugins:openExternal',
    async (_e, pluginId: string, rawUrl: string): Promise<{ ok: boolean; error?: string; canceled?: boolean }> => {
      const id = String(pluginId || '').trim();
      if (!id) return { ok: false, error: '无效的插件标识' };

      const cfg = loadConfig();
      const plugin = listInstalledPlugins(ctx.getWorkspacePath(), cfg.disabledPlugins).find(
        (p) => p.manifest.id === id
      );
      if (!plugin || !plugin.enabled || plugin.error) {
        return { ok: false, error: '插件未启用或不存在' };
      }
      if (!plugin.manifest.permissions.includes('openExternal')) {
        return { ok: false, error: `插件「${plugin.manifest.name}」未声明 openExternal 权限` };
      }

      const validated = validatePluginExternalUrl(rawUrl);
      if (!validated.ok) return validated;

      const rate = checkPluginExternalRateLimit(id);
      if (!rate.ok) return rate;

      if (validated.kind === 'app') {
        const trustedList = cfg.trustedExternalProtocols?.[id] || [];
        if (!trustedList.includes(validated.protocol)) {
          const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];
          const displayUrl =
            validated.url.length > 240 ? `${validated.url.slice(0, 237)}...` : validated.url;
          const promptOpts = {
            type: 'question' as const,
            buttons: ['允许打开', '取消'],
            defaultId: 0,
            cancelId: 1,
            title: '允许插件打开本地应用',
            message: `插件「${plugin.manifest.name}」请求调用外部应用（${validated.protocol}://）`,
            detail: `目标链接：${displayUrl}`,
            checkboxLabel: `记住此插件的 ${validated.protocol}:// 协议授权`,
            checkboxChecked: true,
          };
          const res = win
            ? await dialog.showMessageBox(win, promptOpts)
            : await dialog.showMessageBox(promptOpts);

          if (res.response !== 0) {
            return { ok: false, canceled: true, error: '用户已取消打开外部应用' };
          }
          if (res.checkboxChecked) {
            const freshCfg = loadConfig();
            const existing = freshCfg.trustedExternalProtocols || {};
            const freshList = existing[id] || [];
            updateConfig({
              trustedExternalProtocols: {
                ...existing,
                [id]: Array.from(new Set([...freshList, validated.protocol])),
              },
            });
          }
        }
      }

      try {
        await shell.openExternal(validated.url);
        return { ok: true };
      } catch {
        return { ok: false, error: '无法打开目标链接，请确认已安装对应应用' };
      }
    }
  );
}
