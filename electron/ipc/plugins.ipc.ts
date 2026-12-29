import { dialog, ipcMain, shell } from 'electron';
import { loadConfig, updateConfig } from '../config';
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
      if (hasDisabled || hasDashCard) {
        updateConfig({
          disabledPlugins: hasDisabled
            ? cfg.disabledPlugins.filter((id) => id !== pluginId)
            : cfg.disabledPlugins,
          dashboard: hasDashCard
            ? {
                ...cfg.dashboard,
                cards: cfg.dashboard.cards.filter((c) => c.id !== dashId),
              }
            : cfg.dashboard,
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
}
