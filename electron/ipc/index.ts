import { registerCheckinIpc } from './checkin.ipc';
import { registerDiagramsIpc } from './diagrams.ipc';
import { registerNotesIpc } from './notes.ipc';
import { registerPluginsIpc } from './plugins.ipc';
import { registerPomodoroIpc } from './pomodoro.ipc';
import { registerSearchIpc } from './search.ipc';
import { registerSystemIpc, type SystemIpcContext } from './system.ipc';
import { registerTodoIpc } from './todo.ipc';
import { registerUpdaterIpc } from './updater.ipc';
import { registerWallpapersIpc } from './wallpapers.ipc';
import type { UpdaterService } from '../services/updaterService';

export function registerAllIpc(ctx: SystemIpcContext, updater?: UpdaterService): void {
  registerSystemIpc(ctx);
  registerCheckinIpc();
  registerPomodoroIpc();
  registerTodoIpc();
  registerNotesIpc(ctx.getWorkspacePath);
  registerDiagramsIpc(ctx.getWorkspacePath);
  registerSearchIpc();
  registerPluginsIpc(ctx);
  registerWallpapersIpc(ctx);
  if (updater) {
    registerUpdaterIpc(updater);
  }
}
