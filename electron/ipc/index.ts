import { registerCheckinIpc } from './checkin.ipc';
import { registerDiagramsIpc } from './diagrams.ipc';
import { registerNotesIpc } from './notes.ipc';
import { registerPluginsIpc } from './plugins.ipc';
import { registerPomodoroIpc } from './pomodoro.ipc';
import { registerSearchIpc } from './search.ipc';
import { registerSystemIpc, type SystemIpcContext } from './system.ipc';
import { registerTodoIpc } from './todo.ipc';
import { registerWallpapersIpc } from './wallpapers.ipc';

export function registerAllIpc(ctx: SystemIpcContext): void {
  registerSystemIpc(ctx);
  registerCheckinIpc();
  registerPomodoroIpc();
  registerTodoIpc();
  registerNotesIpc(ctx.getWorkspacePath);
  registerDiagramsIpc(ctx.getWorkspacePath);
  registerSearchIpc();
  registerPluginsIpc(ctx);
  registerWallpapersIpc(ctx);
}
