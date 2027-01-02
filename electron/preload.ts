import { contextBridge, ipcRenderer } from 'electron';

function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const handler = (_event: Electron.IpcRendererEvent, payload: T) => cb(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

const api = {
  system: {
    getConfig: () => ipcRenderer.invoke('system:getConfig'),
    updateConfig: (patch: unknown) => ipcRenderer.invoke('system:updateConfig', patch),
    chooseWorkspaceDir: () => ipcRenderer.invoke('system:chooseWorkspaceDir'),
    openWorkspaceDir: () => ipcRenderer.invoke('system:openWorkspaceDir'),
    openExternalUrl: (url: string) => ipcRenderer.invoke('system:openExternalUrl', url),
    exportBackupZip: () => ipcRenderer.invoke('system:exportBackupZip'),
    restoreBackupZip: () => ipcRenderer.invoke('system:restoreBackupZip'),
    reindexWorkspace: () => ipcRenderer.invoke('system:reindexWorkspace'),
    getAppInfo: () => ipcRenderer.invoke('system:getAppInfo'),
    notify: (title: string, body: string) => ipcRenderer.invoke('system:notify', title, body),
    toggleFloatingTimer: (show?: boolean) => ipcRenderer.invoke('system:toggleFloatingTimer', show),
    isFloatingTimerOpen: () => ipcRenderer.invoke('system:isFloatingTimerOpen'),
    onFloatingTimerChanged: (cb: (open: boolean) => void) =>
      subscribe('floating-timer:changed', cb),
    openFocusScreen: () => ipcRenderer.invoke('system:openFocusScreen'),
    closeFocusScreen: () => ipcRenderer.invoke('system:closeFocusScreen'),
    isFocusScreenOpen: () => ipcRenderer.invoke('system:isFocusScreenOpen'),
    getDndStatus: () => ipcRenderer.invoke('system:getDndStatus'),
    setDndEnabled: (enabled: boolean) => ipcRenderer.invoke('system:setDndEnabled', enabled),
    onDndChanged: (cb: (status: unknown) => void) => subscribe('system:dnd-changed', cb),
    onFocusConfigSync: (cb: (cfg: unknown) => void) => subscribe('focus:config-sync', cb),
    onFocusScreenClosed: (cb: () => void) => subscribe('focus:closed', () => cb()),
    onImmersiveChanged: (cb: (immersive: boolean) => void) =>
      subscribe('focus:immersive-changed', cb),
    windowMinimize: () => ipcRenderer.invoke('window:minimize'),
    windowToggleMaximize: () => ipcRenderer.invoke('window:toggleMaximize'),
    windowClose: () => ipcRenderer.invoke('window:close'),
    windowIsMaximized: () => ipcRenderer.invoke('window:isMaximized'),
    onWindowMaximizedChanged: (cb: (maximized: boolean) => void) =>
      subscribe('window:maximized-changed', cb),
    syncPomodoroState: (state: unknown) => ipcRenderer.send('system:syncPomodoroState', state),
    sendPomodoroCommand: (cmd: unknown) => ipcRenderer.send('system:sendPomodoroCommand', cmd),
    onPomodoroStateSync: (cb: (state: unknown) => void) => subscribe('pomodoro:state-sync', cb),
    onPomodoroCommand: (cb: (cmd: { action: string }) => void) => subscribe('pomodoro:command', cb),
    onTrayAction: (cb: (action: string) => void) => subscribe('tray:action', cb),
    updateWindowTheme: (isDark: boolean) => ipcRenderer.send('system:updateWindowTheme', isDark),
  },
  checkin: {
    getSummary: () => ipcRenderer.invoke('checkin:getSummary'),
    getRecords: (month?: string) => ipcRenderer.invoke('checkin:getRecords', month),
    checkIn: (payload: unknown) => ipcRenderer.invoke('checkin:checkIn', payload),
  },
  pomodoro: {
    recordSession: (payload: unknown) => ipcRenderer.invoke('pomodoro:recordSession', payload),
    getStats: () => ipcRenderer.invoke('pomodoro:getStats'),
    getSessions: (date?: string) => ipcRenderer.invoke('pomodoro:getSessions', date),
    deleteSession: (id: number) => ipcRenderer.invoke('pomodoro:deleteSession', id),
  },
  todo: {
    list: () => ipcRenderer.invoke('todo:list'),
    create: (payload: unknown) => ipcRenderer.invoke('todo:create', payload),
    update: (id: number, patch: unknown) => ipcRenderer.invoke('todo:update', id, patch),
    remove: (id: number) => ipcRenderer.invoke('todo:remove', id),
    clearCompleted: () => ipcRenderer.invoke('todo:clearCompleted'),
    addSubtask: (todoId: number, title: string) => ipcRenderer.invoke('todo:addSubtask', todoId, title),
    toggleSubtask: (subtaskId: number, done: boolean) => ipcRenderer.invoke('todo:toggleSubtask', subtaskId, done),
    deleteSubtask: (subtaskId: number) => ipcRenderer.invoke('todo:deleteSubtask', subtaskId),
    updateSubtaskTitle: (subtaskId: number, title: string) =>
      ipcRenderer.invoke('todo:updateSubtaskTitle', subtaskId, title),
    getStats: (days?: number) => ipcRenderer.invoke('todo:getStats', days),
    listGoals: () => ipcRenderer.invoke('todo:listGoals'),
    listGoalLogs: (goalId: number) => ipcRenderer.invoke('todo:listGoalLogs', goalId),
    createGoal: (payload: unknown) => ipcRenderer.invoke('todo:createGoal', payload),
    updateGoal: (id: number, patch: unknown) => ipcRenderer.invoke('todo:updateGoal', id, patch),
    advanceGoal: (id: number, delta: number, note?: string) =>
      ipcRenderer.invoke('todo:advanceGoal', id, delta, note),
    removeGoal: (id: number) => ipcRenderer.invoke('todo:removeGoal', id),
    spawnDailyTodo: (goalId: number) => ipcRenderer.invoke('todo:spawnDailyTodo', goalId),
    spawnAllDailyTodos: () => ipcRenderer.invoke('todo:spawnAllDailyTodos'),
    syncAutoDailyTodos: () => ipcRenderer.invoke('todo:syncAutoDailyTodos'),
    setAllAutoDaily: (enabled: boolean) => ipcRenderer.invoke('todo:setAllAutoDaily', enabled),
  },
  notes: {
    list: () => ipcRenderer.invoke('notes:list'),
    get: (relPath: string) => ipcRenderer.invoke('notes:get', relPath),
    save: (payload: unknown) => ipcRenderer.invoke('notes:save', payload),
    create: (payload: unknown) => ipcRenderer.invoke('notes:create', payload),
    rename: (oldPath: string, newTitleOrPath: string) => ipcRenderer.invoke('notes:rename', oldPath, newTitleOrPath),
    remove: (relPath: string) => ipcRenderer.invoke('notes:remove', relPath),
    createFolder: (folderPath: string) => ipcRenderer.invoke('notes:createFolder', folderPath),
    listFolders: () => ipcRenderer.invoke('notes:listFolders'),
    renameFolder: (folder: string, name: string) => ipcRenderer.invoke('notes:renameFolder', folder, name),
    deleteFolder: (folder: string) => ipcRenderer.invoke('notes:deleteFolder', folder),
    move: (relPath: string, folder: string) => ipcRenderer.invoke('notes:move', relPath, folder),
    getBacklinks: (notePath: string, title: string) => ipcRenderer.invoke('notes:getBacklinks', notePath, title),
    saveAsset: (payload: unknown) => ipcRenderer.invoke('notes:saveAsset', payload),
  },
  diagrams: {
    list: (kind?: string) => ipcRenderer.invoke('diagrams:list', kind),
    listFolders: (kind: string) => ipcRenderer.invoke('diagrams:listFolders', kind),
    createFolder: (kind: string, folder: string) => ipcRenderer.invoke('diagrams:createFolder', kind, folder),
    renameFolder: (kind: string, folder: string, name: string) => ipcRenderer.invoke('diagrams:renameFolder', kind, folder, name),
    deleteFolder: (kind: string, folder: string) => ipcRenderer.invoke('diagrams:deleteFolder', kind, folder),
    move: (kind: string, id: string, folder: string) => ipcRenderer.invoke('diagrams:move', kind, id, folder),
    getMindMap: (id: string) => ipcRenderer.invoke('diagrams:getMindMap', id),
    saveMindMap: (doc: unknown, folder?: string) => ipcRenderer.invoke('diagrams:saveMindMap', doc, folder),
    getFlowchart: (id: string) => ipcRenderer.invoke('diagrams:getFlowchart', id),
    saveFlowchart: (doc: unknown, folder?: string) => ipcRenderer.invoke('diagrams:saveFlowchart', doc, folder),
    remove: (kind: string, id: string) => ipcRenderer.invoke('diagrams:remove', kind, id),
  },
  search: {
    query: (q: string) => ipcRenderer.invoke('search:query', q),
  },
  plugins: {
    list: () => ipcRenderer.invoke('plugins:list'),
    setEnabled: (id: string, enabled: boolean) => ipcRenderer.invoke('plugins:setEnabled', id, enabled),
    installFromFolder: () => ipcRenderer.invoke('plugins:installFromFolder'),
    installFromZip: () => ipcRenderer.invoke('plugins:installFromZip'),
    installFromBundle: (bundle: unknown) => ipcRenderer.invoke('plugins:installFromBundle', bundle),
    installExample: (id: string) => ipcRenderer.invoke('plugins:installExample', id),
    fetchCatalog: () => ipcRenderer.invoke('plugins:fetchCatalog'),
    installFromCatalog: (item: unknown) => ipcRenderer.invoke('plugins:installFromCatalog', item),
    uninstall: (id: string, options?: { purgeData?: boolean }) =>
      ipcRenderer.invoke('plugins:uninstall', id, options),
    openFolder: (id?: string) => ipcRenderer.invoke('plugins:openFolder', id),
    kvGet: (pluginId: string, key: string) => ipcRenderer.invoke('plugins:kvGet', pluginId, key),
    kvSet: (pluginId: string, key: string, value: unknown) =>
      ipcRenderer.invoke('plugins:kvSet', pluginId, key, value),
    kvDelete: (pluginId: string, key: string) => ipcRenderer.invoke('plugins:kvDelete', pluginId, key),
    kvList: (pluginId: string) => ipcRenderer.invoke('plugins:kvList', pluginId),
    openExternal: (pluginId: string, url: string) =>
      ipcRenderer.invoke('plugins:openExternal', pluginId, url),
    revokeExternalProtocol: (pluginId: string, protocol?: string) =>
      ipcRenderer.invoke('plugins:revokeExternalProtocol', pluginId, protocol),
  },
  wallpapers: {
    list: () => ipcRenderer.invoke('wallpapers:list'),
    importFile: () => ipcRenderer.invoke('wallpapers:importFile'),
    importFromWallpaperEngine: () => ipcRenderer.invoke('wallpapers:importFromWallpaperEngine'),
    remove: (filename: string) => ipcRenderer.invoke('wallpapers:remove', filename),
    listSounds: () => ipcRenderer.invoke('wallpapers:listSounds'),
    importSound: () => ipcRenderer.invoke('wallpapers:importSound'),
    importSounds: () => ipcRenderer.invoke('wallpapers:importSounds'),
    removeSound: (filename: string) => ipcRenderer.invoke('wallpapers:removeSound', filename),
  },
  updater: {
    getState: () => ipcRenderer.invoke('updater:getState'),
    check: (options?: { manual?: boolean }) => ipcRenderer.invoke('updater:check', options),
    download: (options?: { source?: string }) => ipcRenderer.invoke('updater:download', options),
    cancelDownload: () => ipcRenderer.invoke('updater:cancelDownload'),
    installAndRestart: () => ipcRenderer.invoke('updater:installAndRestart'),
    skipVersion: (version: string | null) => ipcRenderer.invoke('updater:skipVersion', version),
    openReleasePage: () => ipcRenderer.invoke('updater:openReleasePage'),
    onStateChanged: (cb: (state: unknown) => void) => subscribe('updater:state-changed', cb),
  },
};

contextBridge.exposeInMainWorld('workbenchAPI', api);
