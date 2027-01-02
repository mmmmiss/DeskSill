export type BuiltinToggleableModuleId =
  | 'checkin'
  | 'pomodoro'
  | 'todos'
  | 'notes'
  | 'mindmap'
  | 'flowchart';

export type ModuleId =
  | 'dashboard'
  | BuiltinToggleableModuleId
  | 'plugins'
  | 'settings'
  | `plugin:${string}`;

export type ThemeMode = 'light' | 'dark' | 'system';

export type AccentPreset = 'sky' | 'indigo' | 'emerald';

export type BuiltinDashboardCardId =
  | 'builtin:todos'
  | 'builtin:pomodoro'
  | 'builtin:notes'
  | 'builtin:diagrams'
  | 'builtin:heatmap';

export type DashboardCardId = BuiltinDashboardCardId | `plugin:${string}`;

export interface DashboardCardConfig {
  id: DashboardCardId;
  visible: boolean;
  span: 6 | 12;
  rows: 1 | 2;
}

export interface DashboardSettings {
  showKpi: boolean;
  cards: DashboardCardConfig[];
}

export type UpdateDownloadSource = 'auto' | 'direct' | 'mirror';

export type UpdateInstallKind =
  | 'win-portable'
  | 'win-setup'
  | 'win-zip'
  | 'mac-arm64'
  | 'mac-x64'
  | 'unsupported';

export interface UpdateSettings {
  autoCheck: boolean;
  skippedVersion: string | null;
  lastCheckedAt: string | null;
  downloadSource: UpdateDownloadSource;
}

export interface UpdateReleaseAsset {
  name: string;
  size: number;
  downloadUrl: string;
  sha256?: string | null;
}

export interface UpdateReleaseInfo {
  version: string;
  tag: string;
  publishedAt: string;
  releaseUrl: string;
  releaseNotes: string;
  asset: UpdateReleaseAsset;
  installKind: UpdateInstallKind;
}

export type UpdateStatus =
  | 'idle'
  | 'checking'
  | 'up-to-date'
  | 'available'
  | 'downloading'
  | 'verifying'
  | 'ready'
  | 'installing'
  | 'error';

export interface UpdateState {
  status: UpdateStatus;
  currentVersion: string;
  installKind: UpdateInstallKind;
  isPackaged: boolean;
  release: UpdateReleaseInfo | null;
  progress: {
    percent: number;
    transferredBytes: number;
    totalBytes: number;
    bytesPerSecond: number;
    sourceLabel: string;
  } | null;
  downloadedFilePath: string | null;
  error: string | null;
  lastCheckedAt: string | null;
  skippedVersion: string | null;
}

export type AmbientSoundType =
  | 'auto'
  | 'none'
  | 'ocean'
  | 'rain'
  | 'stream'
  | 'forest'
  | 'campfire'
  | 'night'
  | string;

export type WallpaperScope = 'study_only';

export type FocusHudPosition = 'bottom-left' | 'top-left' | 'bottom-center';

export type FocusMusicPlayMode = 'list' | 'single' | 'shuffle';

export interface DndStatus {
  enabled: boolean;
  supported: boolean;
  platform: string;
  mutedApps: string[];
  error?: string | null;
}

export type FocusExitMode = 'move' | 'click';

export interface FocusScreenSettings {
  autoEnterOnFocus: boolean;
  sceneId: string;
  wallpaperScope: WallpaperScope;
  showClock: boolean;
  showCountdown: boolean;
  showTopic: boolean;
  hudPosition: FocusHudPosition;
  ambientSound: AmbientSoundType;
  ambientVolume: number;
  useCustomVideoAudio: boolean;
  exitMode?: FocusExitMode;
  mouseExitSensitivity: 'low' | 'medium' | 'high';
  overlayDim: number;
  dndAutoOnFocus?: boolean;
  musicTrackId?: string;
  musicVolume?: number;
  musicPlayMode?: FocusMusicPlayMode;
  focusUiVersion?: number;
}

export interface CustomAudioItem {
  id: string;
  name: string;
  filename: string;
  url: string;
  sizeBytes: number;
}

export type PluginPermission =
  | 'storage'
  | 'toast'
  | 'theme'
  | 'todos:read'
  | 'todos:write'
  | 'notes:read'
  | 'notes:write'
  | 'pomodoro:read'
  | 'checkin:read'
  | 'navigate'
  | 'openExternal';

export interface PluginWidgetConfig {
  entry?: string;
  defaultSpan?: 6 | 12;
  defaultRows?: 1 | 2;
}

export interface PluginManifest {
  id: string;
  name: string;
  version: string;
  description: string;
  author?: string;
  icon?: string;
  entry?: string;
  widget?: PluginWidgetConfig;
  permissions: PluginPermission[];
}

export interface InstalledPlugin {
  manifest: PluginManifest;
  enabled: boolean;
  dirPath: string;
  entryUrl: string;
  widgetEntryUrl?: string;
  isExample?: boolean;
  error?: string;
}

export interface PluginBundlePayload {
  manifest: PluginManifest;
  files: Record<string, string>;
}

export interface OfficialPluginCatalogItem {
  id: string;
  name: string;
  version: string;
  description: string;
  author: string;
  icon: string;
  widget?: PluginWidgetConfig;
  permissions: PluginPermission[];
  zipPath: string;
  zipUrl: string;
  mirrorZipUrl?: string;
  sha256?: string;
  sizeBytes?: number;
}

export interface OfficialPluginCatalogResult {
  ok: boolean;
  repoUrl: string;
  sourceLabel?: string;
  plugins: OfficialPluginCatalogItem[];
  error?: string;
}

export interface CustomWallpaper {
  id: string;
  name: string;
  filename: string;
  kind: 'video' | 'image';
  url: string;
  sizeBytes: number;
}

export type Priority = 'high' | 'medium' | 'low';

export type PomodoroMode = 'focus' | 'short_break' | 'long_break' | 'stopwatch';

export interface PomodoroSettings {
  focusMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  longBreakInterval: number;
  autoStartBreak: boolean;
  autoStartFocus: boolean;
  soundEnabled: boolean;
  notificationEnabled: boolean;
}

export interface AppConfig {
  workspacePath: string;
  theme: ThemeMode;
  closeToTray: boolean;
  pomodoro: PomodoroSettings;
  accentColor: AccentPreset;
  enabledModules: BuiltinToggleableModuleId[];
  disabledPlugins: string[];
  focusScreen: FocusScreenSettings;
  dashboard: DashboardSettings;
  updates: UpdateSettings;
  trustedExternalProtocols?: Record<string, string[]>;
}

export interface CheckinRecord {
  id: number;
  date: string; // YYYY-MM-DD
  mood: string; // 'great' | 'good' | 'neutral' | 'tired' | 'stressed'
  note: string;
  focus_minutes: number;
  completed_todos: number;
  created_at: string;
}

export interface CheckinSummary {
  checkedInToday: boolean;
  todayRecord: CheckinRecord | null;
  currentStreak: number;
  longestStreak: number;
  totalDays: number;
  heatmap: Array<{
    date: string;
    checked: boolean;
    mood: string;
    note: string;
    focusMinutes: number;
    completedTodos: number;
    level: 0 | 1 | 2 | 3 | 4;
  }>;
}

export interface TodoSubtask {
  id: number;
  todo_id: number;
  title: string;
  done: number; // 0 | 1
  sort_order: number;
  created_at: string;
}

export type TodoGoalStatus = 'not_started' | 'active' | 'completed' | 'archived';

export interface TodoGoalLog {
  id: number;
  goal_id: number;
  date: string;
  delta: number;
  note: string;
  created_at: string;
}

export interface TodoGoal {
  id: number;
  title: string;
  category: string;
  notes: string;
  duration_text: string;
  progress_mode: 'percent' | 'count';
  current_value: number;
  target_value: number;
  unit: string;
  step: number;
  daily_target: number;
  deadline: string | null;
  pinned: number; // 0 | 1
  auto_daily: number; // 0 | 1
  last_auto_date: string | null;
  has_today_todo: boolean;
  status: TodoGoalStatus;
  sort_order: number;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  progress: number; // 0 - 100
  remaining: number;
  today_delta: number;
  recent_7d_delta: number;
  estimated_days_left: number | null;
  estimated_finish_date: string | null;
  required_daily_for_deadline: number | null;
}

export interface TodoItem {
  id: number;
  title: string;
  description: string;
  category: string;
  tags: string[];
  priority: Priority;
  due_date: string | null; // YYYY-MM-DD
  status: 'todo' | 'done';
  estimated_pomodoros: number;
  actual_pomodoros: number;
  actual_minutes: number;
  linked_note_path: string | null;
  goal_id: number | null;
  goal_increment: number;
  goal_title?: string | null;
  goal_unit?: string | null;
  sort_order: number;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  subtasks: TodoSubtask[];
  progress: number; // 0 - 100
}

export interface TodoStats {
  today: { total: number; done: number; rate: number };
  week: { total: number; done: number; rate: number };
  month: { total: number; done: number; rate: number };
  overall: { total: number; done: number; rate: number; overdue: number };
  dailyTrend: Array<{
    date: string;
    label: string;
    created: number;
    completed: number;
    focusMinutes: number;
  }>;
  byCategory: Array<{
    category: string;
    total: number;
    done: number;
    rate: number;
  }>;
  byPriority: Array<{
    priority: Priority;
    total: number;
    done: number;
  }>;
  goals: {
    total: number;
    active: number;
    completed: number;
    avgProgress: number;
    todayLogsCount: number;
    items: Array<{
      id: number;
      title: string;
      category: string;
      current_value: number;
      target_value: number;
      unit: string;
      progress: number;
      today_delta: number;
      recent_7d_delta: number;
      status: 'active' | 'completed' | 'archived';
    }>;
  };
}

export interface PomodoroSession {
  id: number;
  todo_id: number | null;
  todo_title?: string | null;
  topic: string;
  mode: PomodoroMode;
  duration_seconds: number;
  started_at: string;
  ended_at: string;
  date: string; // YYYY-MM-DD
  completed: number; // 0 | 1
}

export interface PomodoroStats {
  todayCount: number;
  todayMinutes: number;
  weekMinutes: number;
  totalMinutes: number;
  sessionsToday: PomodoroSession[];
  dailyChart: Array<{ date: string; label: string; minutes: number; count: number }>;
}

export interface PomodoroLiveState {
  mode: PomodoroMode;
  status: 'idle' | 'running' | 'paused';
  remainingSeconds: number;
  elapsedSeconds: number;
  totalSeconds: number;
  completedCycles: number;
  boundTodoId: number | null;
  boundTodoTitle: string;
  topic: string;
}

export interface NoteMeta {
  path: string; // relative inside notes/, e.g. "学习笔记/欢迎使用.md"
  title: string;
  folder: string;
  tags: string[];
  pinned: boolean;
  excerpt: string;
  word_count: number;
  links: string[];
  updated_at: string;
  created_at: string;
}

export interface NoteDetail extends NoteMeta {
  content: string; // raw markdown body (without frontmatter)
  frontmatter: Record<string, unknown>;
  contentHash?: string;
  mtimeMs?: number;
  conflict?: boolean;
  diskNote?: NoteDetail;
}

export interface BacklinkItem {
  sourcePath: string;
  sourceTitle: string;
  snippet: string;
}

export type DiagramKind = 'mindmap' | 'flowchart';

export type MindMapLayout = 'logic' | 'mindmap' | 'org';

export type MindMapTheme = 'indigo' | 'emerald' | 'amber' | 'slate';

export interface MindMapNode {
  id: string;
  text: string;
  collapsed?: boolean;
  color?: string;
  note?: string;
  children: MindMapNode[];
}

export interface MindMapDocument {
  id: string;
  title: string;
  kind: 'mindmap';
  tags: string[];
  layout: MindMapLayout;
  theme: MindMapTheme;
  root: MindMapNode;
  createdAt: string;
  updatedAt: string;
}

export type FlowNodeType =
  | 'startEnd'
  | 'process'
  | 'decision'
  | 'io'
  | 'database'
  | 'note'
  | 'group';

export interface FlowNodeData extends Record<string, unknown> {
  label: string;
  fill?: string;
  stroke?: string;
  textColor?: string;
  note?: string;
}

export interface FlowNodeItem {
  id: string;
  type: FlowNodeType;
  position: { x: number; y: number };
  data: FlowNodeData;
  width?: number;
  height?: number;
  zIndex?: number;
  style?: Record<string, string | number>;
}

export interface FlowEdgeItem {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
  label?: string;
  type?: string;
  animated?: boolean;
  style?: Record<string, string | number>;
}

export interface FlowchartDocument {
  id: string;
  title: string;
  kind: 'flowchart';
  tags: string[];
  nodes: FlowNodeItem[];
  edges: FlowEdgeItem[];
  createdAt: string;
  updatedAt: string;
}

export interface DiagramMeta {
  id: string;
  folder: string;
  kind: DiagramKind;
  title: string;
  path: string;
  tags: string[];
  item_count: number;
  updated_at: string;
  created_at: string;
}

export interface SearchResultItem {
  id: string;
  kind: 'note' | 'todo' | 'mindmap' | 'flowchart';
  title: string;
  subtitle: string;
  tags: string[];
  target: string; // note path, todo id string, or diagram id
  updatedAt: string;
}

export interface PendingNavigation {
  module: ModuleId;
  notePath?: string;
  todoId?: number;
  diagramId?: string;
  action?: 'new-note' | 'new-todo' | 'new-mindmap' | 'new-flowchart';
}

export interface BackupResult {
  canceled?: boolean;
  filePath?: string;
  fileCount?: number;
  sizeBytes?: number;
}

export interface RestoreBackupResult {
  canceled?: boolean;
  ok?: boolean;
  error?: string;
  restoredFiles?: number;
  preBackupPath?: string;
  notes?: number;
  diagrams?: number;
}

export interface WorkbenchAPI {
  system: {
    getConfig: () => Promise<AppConfig>;
    updateConfig: (patch: Partial<AppConfig>) => Promise<AppConfig>;
    chooseWorkspaceDir: () => Promise<string | null>;
    openWorkspaceDir: () => Promise<void>;
    openExternalUrl: (url: string) => Promise<void>;
    exportBackupZip: () => Promise<BackupResult>;
    restoreBackupZip: () => Promise<RestoreBackupResult>;
    reindexWorkspace: () => Promise<{ notes: number; diagrams: number }>;
    getAppInfo: () => Promise<{
      version: string;
      userDataPath: string;
      workspacePath: string;
      isPortable: boolean;
      platform: string;
    }>;
    notify: (title: string, body: string) => Promise<void>;
    toggleFloatingTimer: (show?: boolean) => Promise<boolean>;
    isFloatingTimerOpen: () => Promise<boolean>;
    onFloatingTimerChanged: (cb: (open: boolean) => void) => () => void;
    openFocusScreen: () => Promise<boolean>;
    closeFocusScreen: () => Promise<void>;
    isFocusScreenOpen: () => Promise<boolean>;
    getDndStatus: () => Promise<DndStatus>;
    setDndEnabled: (enabled: boolean) => Promise<DndStatus>;
    onDndChanged: (cb: (status: DndStatus) => void) => () => void;
    onFocusConfigSync: (cb: (cfg: FocusScreenSettings) => void) => () => void;
    onFocusScreenClosed: (cb: () => void) => () => void;
    onImmersiveChanged: (cb: (immersive: boolean) => void) => () => void;
    windowMinimize: () => Promise<void>;
    windowToggleMaximize: () => Promise<boolean>;
    windowClose: () => Promise<void>;
    windowIsMaximized: () => Promise<boolean>;
    onWindowMaximizedChanged: (cb: (maximized: boolean) => void) => () => void;
    syncPomodoroState: (state: PomodoroLiveState) => void;
    sendPomodoroCommand: (cmd: {
      action: 'toggle' | 'pause' | 'start' | 'reset' | 'skip' | 'focus-main' | 'hide-float';
    }) => void;
    onPomodoroStateSync: (cb: (state: PomodoroLiveState) => void) => () => void;
    onPomodoroCommand: (cb: (cmd: { action: string }) => void) => () => void;
    onTrayAction: (cb: (action: string) => void) => () => void;
    updateWindowTheme: (isDark: boolean) => void;
  };
  checkin: {
    getSummary: () => Promise<CheckinSummary>;
    getRecords: (month?: string) => Promise<CheckinRecord[]>;
    checkIn: (payload: { date?: string; mood: string; note: string }) => Promise<CheckinRecord>;
  };
  pomodoro: {
    recordSession: (payload: {
      todo_id: number | null;
      topic: string;
      mode: PomodoroMode;
      duration_seconds: number;
      started_at: string;
      ended_at: string;
      completed: boolean;
    }) => Promise<PomodoroSession>;
    getStats: () => Promise<PomodoroStats>;
    getSessions: (date?: string) => Promise<PomodoroSession[]>;
    deleteSession: (id: number) => Promise<void>;
  };
  todo: {
    list: () => Promise<TodoItem[]>;
    create: (payload: {
      title: string;
      description?: string;
      category?: string;
      tags?: string[];
      priority?: Priority;
      due_date?: string | null;
      estimated_pomodoros?: number;
      linked_note_path?: string | null;
      goal_id?: number | null;
      goal_increment?: number;
      subtasks?: string[];
      status?: 'todo' | 'done';
      completed_at?: string | null;
      actual_pomodoros?: number;
      actual_minutes?: number;
      subtasks_with_state?: Array<{ title: string; done: boolean }>;
      skipGoalSync?: boolean;
    }) => Promise<TodoItem>;
    update: (
      id: number,
      patch: Partial<{
        title: string;
        description: string;
        category: string;
        tags: string[];
        priority: Priority;
        due_date: string | null;
        status: 'todo' | 'done';
        estimated_pomodoros: number;
        linked_note_path: string | null;
        goal_id: number | null;
        goal_increment: number;
        sort_order: number;
      }>
    ) => Promise<TodoItem>;
    remove: (id: number) => Promise<void>;
    clearCompleted: () => Promise<{ deletedCount: number }>;
    addSubtask: (todoId: number, title: string) => Promise<TodoItem>;
    toggleSubtask: (subtaskId: number, done: boolean) => Promise<TodoItem>;
    deleteSubtask: (subtaskId: number) => Promise<TodoItem>;
    updateSubtaskTitle: (subtaskId: number, title: string) => Promise<TodoItem>;
    getStats: (days?: number) => Promise<TodoStats>;
    listGoals: () => Promise<TodoGoal[]>;
    listGoalLogs: (goalId: number) => Promise<TodoGoalLog[]>;
    createGoal: (payload: {
      title: string;
      category?: string;
      notes?: string;
      duration_text?: string;
      progress_mode?: 'percent' | 'count';
      status?: 'not_started' | 'active' | 'completed';
      current_value?: number;
      target_value: number;
      unit?: string;
      step?: number;
      daily_target?: number;
      deadline?: string | null;
      pinned?: boolean | number;
      auto_daily?: boolean | number;
    }) => Promise<TodoGoal>;
    updateGoal: (
      id: number,
      patch: Partial<{
        title: string;
        category: string;
        notes: string;
        duration_text: string;
        progress_mode: 'percent' | 'count';
        current_value: number;
        target_value: number;
        unit: string;
        step: number;
        daily_target: number;
        deadline: string | null;
        pinned: boolean | number;
        auto_daily: boolean | number;
        status: TodoGoalStatus;
        sort_order: number;
      }>
    ) => Promise<TodoGoal>;
    advanceGoal: (id: number, delta: number, note?: string) => Promise<TodoGoal>;
    removeGoal: (id: number) => Promise<void>;
    spawnDailyTodo: (goalId: number) => Promise<TodoItem>;
    spawnAllDailyTodos: () => Promise<{ createdCount: number; skippedCount: number }>;
    syncAutoDailyTodos: () => Promise<{ createdCount: number }>;
    setAllAutoDaily: (enabled: boolean) => Promise<TodoGoal[]>;
  };
  notes: {
    list: () => Promise<NoteMeta[]>;
    get: (relPath: string) => Promise<NoteDetail>;
    save: (payload: {
      path: string;
      title?: string;
      tags?: string[];
      pinned?: boolean;
      content: string;
      baseHash?: string;
      forceOverwrite?: boolean;
      saveAsConflictCopy?: boolean;
    }) => Promise<NoteDetail>;
    create: (payload: {
      folder?: string;
      title: string;
      tags?: string[];
      content: string;
    }) => Promise<NoteDetail>;
    rename: (oldPath: string, newTitleOrPath: string) => Promise<NoteDetail>;
    remove: (relPath: string) => Promise<void>;
    createFolder: (folderPath: string) => Promise<string>;
    listFolders: () => Promise<string[]>;
    renameFolder: (folder: string, name: string) => Promise<string>;
    deleteFolder: (folder: string) => Promise<void>;
    move: (relPath: string, folder: string) => Promise<NoteDetail>;
    getBacklinks: (notePath: string, title: string) => Promise<BacklinkItem[]>;
    saveAsset: (payload: {
      filename: string;
      base64: string;
    }) => Promise<{ relativePath: string; assetUrl: string }>;
  };
  diagrams: {
    list: (kind?: DiagramKind) => Promise<DiagramMeta[]>;
    listFolders: (kind: DiagramKind) => Promise<string[]>;
    createFolder: (kind: DiagramKind, folder: string) => Promise<string>;
    renameFolder: (kind: DiagramKind, folder: string, name: string) => Promise<string>;
    deleteFolder: (kind: DiagramKind, folder: string) => Promise<void>;
    move: (kind: DiagramKind, id: string, folder: string) => Promise<string>;
    getMindMap: (id: string) => Promise<MindMapDocument>;
    saveMindMap: (doc: MindMapDocument, folder?: string) => Promise<MindMapDocument>;
    getFlowchart: (id: string) => Promise<FlowchartDocument>;
    saveFlowchart: (doc: FlowchartDocument, folder?: string) => Promise<FlowchartDocument>;
    remove: (kind: DiagramKind, id: string) => Promise<void>;
  };
  search: {
    query: (q: string) => Promise<SearchResultItem[]>;
  };
  plugins: {
    list: () => Promise<InstalledPlugin[]>;
    setEnabled: (id: string, enabled: boolean) => Promise<InstalledPlugin[]>;
    installFromFolder: () => Promise<{ canceled?: boolean; plugin?: InstalledPlugin; error?: string }>;
    installFromZip: () => Promise<{ canceled?: boolean; plugin?: InstalledPlugin; error?: string }>;
    installFromBundle: (bundle: PluginBundlePayload) => Promise<{ plugin?: InstalledPlugin; error?: string }>;
    installExample: (id: string) => Promise<{ plugin?: InstalledPlugin; error?: string }>;
    fetchCatalog: () => Promise<OfficialPluginCatalogResult>;
    installFromCatalog: (item: {
      id: string;
      zipPath: string;
      sha256?: string;
    }) => Promise<{ plugin?: InstalledPlugin; sourceLabel?: string; error?: string }>;
    uninstall: (id: string, options?: { purgeData?: boolean }) => Promise<void>;
    openFolder: (id?: string) => Promise<void>;
    kvGet: (pluginId: string, key: string) => Promise<unknown>;
    kvSet: (pluginId: string, key: string, value: unknown) => Promise<void>;
    kvDelete: (pluginId: string, key: string) => Promise<void>;
    kvList: (pluginId: string) => Promise<Record<string, unknown>>;
    openExternal: (
      pluginId: string,
      url: string
    ) => Promise<{ ok: boolean; error?: string; canceled?: boolean }>;
    revokeExternalProtocol: (pluginId: string, protocol?: string) => Promise<AppConfig>;
  };
  wallpapers: {
    list: () => Promise<CustomWallpaper[]>;
    importFile: () => Promise<{ canceled?: boolean; wallpaper?: CustomWallpaper; error?: string }>;
    importFromWallpaperEngine: () => Promise<{ canceled?: boolean; wallpaper?: CustomWallpaper; error?: string }>;
    remove: (filename: string) => Promise<void>;
    listSounds: () => Promise<CustomAudioItem[]>;
    importSound: () => Promise<{ canceled?: boolean; sound?: CustomAudioItem; error?: string }>;
    importSounds: () => Promise<{ canceled?: boolean; sounds?: CustomAudioItem[]; error?: string }>;
    removeSound: (filename: string) => Promise<void>;
  };
  updater: {
    getState: () => Promise<UpdateState>;
    check: (options?: { manual?: boolean }) => Promise<UpdateState>;
    download: (options?: { source?: UpdateDownloadSource }) => Promise<UpdateState>;
    cancelDownload: () => Promise<UpdateState>;
    installAndRestart: () => Promise<{ ok: boolean; revealedPath?: string; message?: string }>;
    skipVersion: (version: string | null) => Promise<UpdateState>;
    openReleasePage: () => Promise<void>;
    onStateChanged: (cb: (state: UpdateState) => void) => () => void;
  };
}

declare global {
  interface Window {
    workbenchAPI: WorkbenchAPI;
  }
}
