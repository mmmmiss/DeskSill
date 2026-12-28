import { ipcMain } from 'electron';
import type { UpdateDownloadSource } from '../../src/types/workbench';
import type { UpdaterService } from '../services/updaterService';

export function registerUpdaterIpc(updater: UpdaterService): void {
  ipcMain.handle('updater:getState', () => updater.getState());
  ipcMain.handle('updater:check', (_e, options?: { manual?: boolean }) =>
    updater.checkForUpdates({ manual: options?.manual })
  );
  ipcMain.handle('updater:download', (_e, options?: { source?: UpdateDownloadSource }) =>
    updater.downloadUpdate(options)
  );
  ipcMain.handle('updater:cancelDownload', () => updater.cancelDownload());
  ipcMain.handle('updater:installAndRestart', () => updater.installAndRestart());
  ipcMain.handle('updater:skipVersion', (_e, version: string | null) =>
    updater.skipVersion(version)
  );
  ipcMain.handle('updater:openReleasePage', () => updater.openReleasePage());
}
