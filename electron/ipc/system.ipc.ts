import { app, dialog, ipcMain, Notification, shell } from 'electron';
import type { DndStatus } from '../../src/types/workbench';
import { isPortableMode, loadConfig, updateConfig, type AppConfig, type FocusScreenSettings } from '../config';
import { initDatabase } from '../db/database';
import { seedExamplePluginsIfNeeded } from '../plugins/builtinExamples';
import {
  exportWorkspaceZip,
  initializeWorkspaceData,
  reindexWorkspace,
  restoreWorkspaceZip,
} from '../workspace';

export interface SystemIpcContext {
  getWorkspacePath: () => string;
  setWorkspacePath: (nextPath: string) => void;
  toggleFloatingTimer: (show?: boolean) => boolean;
  isFloatingTimerOpen: () => boolean;
  openFocusScreen: () => boolean;
  closeFocusScreen: () => void;
  isFocusScreenOpen: () => boolean;
  getDndStatus: () => DndStatus;
  setDndEnabled: (enabled: boolean) => Promise<DndStatus>;
  notifyFocusConfigChanged: (cfg: FocusScreenSettings) => void;
  syncPomodoroState: (state: unknown) => void;
  sendPomodoroCommand: (cmd: { action: string }) => void;
  updateWindowTheme: (isDark: boolean) => void;
  focusMainWindow: () => void;
  windowMinimize: () => void;
  windowToggleMaximize: () => boolean;
  windowClose: () => void;
  windowIsMaximized: () => boolean;
}

export function registerSystemIpc(ctx: SystemIpcContext): void {
  ipcMain.handle('system:getConfig', () => loadConfig());

  ipcMain.handle('system:updateConfig', async (_e, patch: Partial<AppConfig>) => {
    const prev = loadConfig();
    const next = updateConfig(patch);
    if (patch.workspacePath && patch.workspacePath !== prev.workspacePath) {
      await initDatabase(next.workspacePath);
      initializeWorkspaceData(next.workspacePath);
      seedExamplePluginsIfNeeded(next.workspacePath);
      ctx.setWorkspacePath(next.workspacePath);
    }
    if (patch.focusScreen || patch.theme) {
      ctx.notifyFocusConfigChanged(next.focusScreen);
    }
    return next;
  });

  ipcMain.handle('system:chooseWorkspaceDir', async () => {
    const res = await dialog.showOpenDialog({
      title: '选择个人工作台本地数据目录',
      properties: ['openDirectory', 'createDirectory'],
      defaultPath: ctx.getWorkspacePath(),
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    return res.filePaths[0];
  });

  ipcMain.handle('system:openWorkspaceDir', async () => {
    await shell.openPath(ctx.getWorkspacePath());
  });

  ipcMain.handle('system:openExternalUrl', async (_e, url: string) => {
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
      await shell.openExternal(url);
    }
  });

  ipcMain.handle('system:exportBackupZip', async () => {
    const stamp = new Date().toISOString().slice(0, 10);
    const res = await dialog.showSaveDialog({
      title: '导出工作台全量备份',
      defaultPath: `DeskSill备份-${stamp}.zip`,
      filters: [{ name: 'ZIP 压缩包', extensions: ['zip'] }],
    });
    if (res.canceled || !res.filePath) return { canceled: true };
    const stats = await exportWorkspaceZip(ctx.getWorkspacePath(), res.filePath);
    return {
      canceled: false,
      filePath: res.filePath,
      fileCount: stats.fileCount,
      sizeBytes: stats.sizeBytes,
    };
  });

  ipcMain.handle('system:restoreBackupZip', async () => {
    const res = await dialog.showOpenDialog({
      title: '选择 DeskSill 备份 ZIP 文件',
      properties: ['openFile'],
      filters: [{ name: 'ZIP 压缩包', extensions: ['zip'] }],
    });
    if (res.canceled || res.filePaths.length === 0) return { canceled: true };
    try {
      const result = await restoreWorkspaceZip(ctx.getWorkspacePath(), res.filePaths[0]);
      return result;
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  });

  ipcMain.handle('system:reindexWorkspace', () => {
    return reindexWorkspace(ctx.getWorkspacePath());
  });

  ipcMain.handle('system:getAppInfo', () => ({
    version: app.getVersion(),
    userDataPath: app.getPath('userData'),
    workspacePath: ctx.getWorkspacePath(),
    isPortable: isPortableMode(),
    platform: process.platform,
  }));

  ipcMain.handle('system:notify', (_e, title: string, body: string) => {
    try {
      if (Notification.isSupported()) {
        new Notification({ title, body }).show();
      }
    } catch {
      // ignore
    }
  });

  ipcMain.handle('system:toggleFloatingTimer', (_e, show?: boolean) => {
    return ctx.toggleFloatingTimer(show);
  });

  ipcMain.handle('system:isFloatingTimerOpen', () => {
    return ctx.isFloatingTimerOpen();
  });

  ipcMain.handle('system:openFocusScreen', () => {
    return ctx.openFocusScreen();
  });

  ipcMain.handle('system:closeFocusScreen', () => {
    ctx.closeFocusScreen();
  });

  ipcMain.handle('system:isFocusScreenOpen', () => {
    return ctx.isFocusScreenOpen();
  });

  ipcMain.handle('system:getDndStatus', () => {
    return ctx.getDndStatus();
  });

  ipcMain.handle('system:setDndEnabled', async (_e, enabled: boolean) => {
    return ctx.setDndEnabled(Boolean(enabled));
  });

  ipcMain.handle('window:minimize', () => {
    ctx.windowMinimize();
  });

  ipcMain.handle('window:toggleMaximize', () => {
    return ctx.windowToggleMaximize();
  });

  ipcMain.handle('window:close', () => {
    ctx.windowClose();
  });

  ipcMain.handle('window:isMaximized', () => {
    return ctx.windowIsMaximized();
  });

  ipcMain.on('system:syncPomodoroState', (_e, state: unknown) => {
    ctx.syncPomodoroState(state);
  });

  ipcMain.on('system:sendPomodoroCommand', (_e, cmd: { action: string }) => {
    if (cmd.action === 'focus-main') {
      ctx.focusMainWindow();
      return;
    }
    if (cmd.action === 'hide-float') {
      ctx.toggleFloatingTimer(false);
      return;
    }
    ctx.sendPomodoroCommand(cmd);
  });

  ipcMain.on('system:updateWindowTheme', (_e, isDark: boolean) => {
    ctx.updateWindowTheme(isDark);
  });
}
