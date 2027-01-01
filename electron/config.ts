import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import { writeFileAtomicSync } from './utils/atomicWrite';

export type BuiltinToggleableModuleId =
  | 'checkin'
  | 'pomodoro'
  | 'todos'
  | 'notes'
  | 'mindmap'
  | 'flowchart';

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

export interface UpdateSettings {
  autoCheck: boolean;
  skippedVersion: string | null;
  lastCheckedAt: string | null;
  downloadSource: UpdateDownloadSource;
}

const VALID_UPDATE_SOURCES = new Set<string>(['auto', 'direct', 'mirror']);

export function getDefaultUpdateSettings(): UpdateSettings {
  return {
    autoCheck: true,
    skippedVersion: null,
    lastCheckedAt: null,
    downloadSource: 'auto',
  };
}

export function sanitizeUpdateSettings(raw: unknown): UpdateSettings {
  const defaults = getDefaultUpdateSettings();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return defaults;
  }
  const obj = raw as Record<string, unknown>;
  const autoCheck = typeof obj.autoCheck === 'boolean' ? obj.autoCheck : defaults.autoCheck;
  const skippedVersion =
    typeof obj.skippedVersion === 'string' && obj.skippedVersion.trim()
      ? obj.skippedVersion.trim()
      : null;
  const lastCheckedAt =
    typeof obj.lastCheckedAt === 'string' &&
    obj.lastCheckedAt.trim() &&
    Number.isFinite(Date.parse(obj.lastCheckedAt))
      ? obj.lastCheckedAt.trim()
      : null;
  const downloadSource: UpdateDownloadSource =
    typeof obj.downloadSource === 'string' && VALID_UPDATE_SOURCES.has(obj.downloadSource)
      ? (obj.downloadSource as UpdateDownloadSource)
      : defaults.downloadSource;
  return {
    autoCheck,
    skippedVersion,
    lastCheckedAt,
    downloadSource,
  };
}

export const VALID_ACCENT_PRESETS: readonly AccentPreset[] = ['sky', 'indigo', 'emerald'];
const VALID_ACCENT_SET = new Set<string>(VALID_ACCENT_PRESETS);

export function sanitizeAccentColor(raw: unknown): AccentPreset {
  if (typeof raw === 'string' && VALID_ACCENT_SET.has(raw)) {
    return raw as AccentPreset;
  }
  return 'sky';
}

export const DEFAULT_DASHBOARD_CARDS: DashboardCardConfig[] = [
  { id: 'builtin:todos', visible: true, span: 6, rows: 2 },
  { id: 'builtin:pomodoro', visible: true, span: 6, rows: 1 },
  { id: 'builtin:notes', visible: true, span: 6, rows: 1 },
  { id: 'builtin:diagrams', visible: true, span: 6, rows: 1 },
  { id: 'builtin:heatmap', visible: true, span: 12, rows: 1 },
];

const BUILTIN_DASHBOARD_ID_SET = new Set<string>(DEFAULT_DASHBOARD_CARDS.map((c) => c.id));

export function getDefaultDashboardSettings(): DashboardSettings {
  return {
    showKpi: true,
    cards: DEFAULT_DASHBOARD_CARDS.map((c) => ({ ...c })),
  };
}

export function sanitizeDashboardSettings(raw: unknown): DashboardSettings {
  const defaults = getDefaultDashboardSettings();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return defaults;
  }
  const obj = raw as Record<string, unknown>;
  const showKpi = typeof obj.showKpi === 'boolean' ? obj.showKpi : true;
  const seen = new Set<string>();
  const cards: DashboardCardConfig[] = [];

  if (Array.isArray(obj.cards)) {
    for (const item of obj.cards) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const rec = item as Record<string, unknown>;
      const id = typeof rec.id === 'string' ? rec.id.trim() : '';
      if (!id || seen.has(id)) continue;
      const isBuiltin = BUILTIN_DASHBOARD_ID_SET.has(id);
      const isPlugin = id.startsWith('plugin:') && id.length > 'plugin:'.length;
      if (!isBuiltin && !isPlugin) continue;
      seen.add(id);
      const fallback = DEFAULT_DASHBOARD_CARDS.find((d) => d.id === id);
      const span: 6 | 12 = rec.span === 12 ? 12 : rec.span === 6 ? 6 : fallback?.span ?? 6;
      const rows: 1 | 2 = rec.rows === 2 ? 2 : rec.rows === 1 ? 1 : fallback?.rows ?? 1;
      const visible = typeof rec.visible === 'boolean' ? rec.visible : fallback?.visible ?? true;
      cards.push({ id: id as DashboardCardId, visible, span, rows });
    }
  }

  for (const def of DEFAULT_DASHBOARD_CARDS) {
    if (!seen.has(def.id)) {
      cards.push({ ...def });
    }
  }

  return { showKpi, cards };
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

export const FOCUS_UI_VERSION = 2;
export const DEFAULT_STUDY_SCENE_ID = 'study-snow';

export const DEFAULT_ENABLED_MODULES: BuiltinToggleableModuleId[] = [
  'checkin',
  'pomodoro',
  'todos',
  'notes',
  'mindmap',
  'flowchart',
];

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
  theme: 'light' | 'dark' | 'system';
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

function sanitizeTrustedExternalProtocols(raw: unknown): Record<string, string[]> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, string[]> = {};
  for (const [pluginId, protos] of Object.entries(raw as Record<string, unknown>)) {
    const id = pluginId.trim();
    if (!id || !Array.isArray(protos)) continue;
    const clean = Array.from(
      new Set(
        protos
          .filter((p): p is string => typeof p === 'string')
          .map((p) => p.trim().toLowerCase())
          .filter(Boolean)
      )
    );
    if (clean.length > 0) out[id] = clean;
  }
  return out;
}

export function isPortableMode(): boolean {
  return Boolean(process.env.PORTABLE_EXECUTABLE_DIR);
}

export function getDefaultWorkspacePath(): string {
  if (process.env.PORTABLE_EXECUTABLE_DIR) {
    return path.join(process.env.PORTABLE_EXECUTABLE_DIR, 'WorkbenchData');
  }
  try {
    const docs = app.getPath('documents');
    const legacyDir = path.join(docs, 'PersonalWorkbench');
    const nextDir = path.join(docs, 'DeskSill');
    if (fs.existsSync(legacyDir) && !fs.existsSync(nextDir)) {
      return legacyDir;
    }
    return nextDir;
  } catch {
    return path.join(process.cwd(), 'WorkbenchData');
  }
}

export function getDefaultConfig(): AppConfig {
  return {
    workspacePath: getDefaultWorkspacePath(),
    theme: 'light',
    closeToTray: true,
    accentColor: 'sky',
    enabledModules: [...DEFAULT_ENABLED_MODULES],
    disabledPlugins: [],
    pomodoro: {
      focusMinutes: 25,
      shortBreakMinutes: 5,
      longBreakMinutes: 15,
      longBreakInterval: 4,
      autoStartBreak: false,
      autoStartFocus: false,
      soundEnabled: true,
      notificationEnabled: true,
    },
    focusScreen: {
      autoEnterOnFocus: true,
      sceneId: DEFAULT_STUDY_SCENE_ID,
      wallpaperScope: 'study_only',
      showClock: false,
      showCountdown: true,
      showTopic: true,
      hudPosition: 'bottom-left',
      ambientSound: 'none',
      ambientVolume: 0.45,
      useCustomVideoAudio: true,
      exitMode: 'move',
      mouseExitSensitivity: 'low',
      overlayDim: 0.05,
      dndAutoOnFocus: false,
      musicTrackId: 'serene-view',
      musicVolume: 0.72,
      musicPlayMode: 'list',
      focusUiVersion: FOCUS_UI_VERSION,
    },
    dashboard: getDefaultDashboardSettings(),
    updates: getDefaultUpdateSettings(),
    trustedExternalProtocols: {},
  };
}

function getConfigFilePath(): string {
  const userDataDir = app.getPath('userData');
  fs.mkdirSync(userDataDir, { recursive: true });
  return path.join(userDataDir, 'config.json');
}

const VALID_MODULES = new Set<string>(DEFAULT_ENABLED_MODULES);

function sanitizeEnabledModules(input: unknown): BuiltinToggleableModuleId[] {
  if (!Array.isArray(input)) return [...DEFAULT_ENABLED_MODULES];
  const seen = new Set<string>();
  const out: BuiltinToggleableModuleId[] = [];
  for (const item of input) {
    if (typeof item === 'string' && VALID_MODULES.has(item) && !seen.has(item)) {
      seen.add(item);
      out.push(item as BuiltinToggleableModuleId);
    }
  }
  return out;
}

const VALID_HUD_POSITIONS = new Set<FocusHudPosition>([
  'bottom-left',
  'top-left',
  'bottom-center',
]);

export function migrateFocusScreenSettings(
  rawFocus: Partial<FocusScreenSettings> | undefined,
  defaults: FocusScreenSettings
): { focusScreen: FocusScreenSettings; migrated: boolean } {
  const version = rawFocus?.focusUiVersion;
  if (!version || version < FOCUS_UI_VERSION) {
    const rawScene = typeof rawFocus?.sceneId === 'string' ? rawFocus.sceneId : '';
    const nextSceneId = rawScene.startsWith('custom:') ? rawScene : DEFAULT_STUDY_SCENE_ID;
    return {
      migrated: true,
      focusScreen: {
        autoEnterOnFocus:
          typeof rawFocus?.autoEnterOnFocus === 'boolean'
            ? rawFocus.autoEnterOnFocus
            : defaults.autoEnterOnFocus,
        sceneId: nextSceneId,
        wallpaperScope: 'study_only',
        showClock: false,
        showCountdown:
          typeof rawFocus?.showCountdown === 'boolean'
            ? rawFocus.showCountdown
            : defaults.showCountdown,
        showTopic:
          typeof rawFocus?.showTopic === 'boolean' ? rawFocus.showTopic : defaults.showTopic,
        hudPosition: 'bottom-left',
        ambientSound:
          typeof rawFocus?.ambientSound === 'string' && rawFocus.ambientSound
            ? rawFocus.ambientSound
            : defaults.ambientSound,
        ambientVolume:
          typeof rawFocus?.ambientVolume === 'number' && Number.isFinite(rawFocus.ambientVolume)
            ? Math.max(0, Math.min(1, rawFocus.ambientVolume))
            : defaults.ambientVolume,
        useCustomVideoAudio:
          typeof rawFocus?.useCustomVideoAudio === 'boolean'
            ? rawFocus.useCustomVideoAudio
            : defaults.useCustomVideoAudio,
        exitMode: rawFocus?.exitMode === 'click' ? 'click' : 'move',
        mouseExitSensitivity:
          rawFocus?.mouseExitSensitivity === 'low' ||
          rawFocus?.mouseExitSensitivity === 'medium' ||
          rawFocus?.mouseExitSensitivity === 'high'
            ? rawFocus.mouseExitSensitivity
            : defaults.mouseExitSensitivity,
        overlayDim: 0.05,
        dndAutoOnFocus:
          typeof rawFocus?.dndAutoOnFocus === 'boolean'
            ? rawFocus.dndAutoOnFocus
            : defaults.dndAutoOnFocus,
        musicTrackId:
          typeof rawFocus?.musicTrackId === 'string' && rawFocus.musicTrackId
            ? rawFocus.musicTrackId
            : defaults.musicTrackId,
        musicVolume:
          typeof rawFocus?.musicVolume === 'number' && Number.isFinite(rawFocus.musicVolume)
            ? Math.max(0, Math.min(1, rawFocus.musicVolume))
            : defaults.musicVolume,
        musicPlayMode:
          rawFocus?.musicPlayMode === 'single' ||
          rawFocus?.musicPlayMode === 'shuffle' ||
          rawFocus?.musicPlayMode === 'list'
            ? rawFocus.musicPlayMode
            : defaults.musicPlayMode,
        focusUiVersion: FOCUS_UI_VERSION,
      },
    };
  }

  const rawScope = rawFocus?.wallpaperScope;
  const hud = rawFocus?.hudPosition;
  return {
    migrated: rawScope !== 'study_only',
    focusScreen: {
      ...defaults,
      ...rawFocus,
      wallpaperScope: 'study_only',
      exitMode: rawFocus?.exitMode === 'click' ? 'click' : 'move',
      hudPosition: hud && VALID_HUD_POSITIONS.has(hud) ? hud : defaults.hudPosition,
      focusUiVersion: FOCUS_UI_VERSION,
    },
  };
}

const LEGACY_USERDATA_NAMES = ['知行工作台', 'studydesk-workbench'];

function tryMigrateLegacyConfigFile(targetCfgPath: string): boolean {
  if (fs.existsSync(targetCfgPath)) return false;
  try {
    const appDataDir = app.getPath('appData');
    const currentUserDataDir = path.resolve(app.getPath('userData'));
    const candidates: Array<{ file: string; mtimeMs: number }> = [];
    for (const legacyName of LEGACY_USERDATA_NAMES) {
      const legacyDir = path.resolve(path.join(appDataDir, legacyName));
      if (legacyDir === currentUserDataDir) continue;
      const legacyFile = path.join(legacyDir, 'config.json');
      if (fs.existsSync(legacyFile)) {
        try {
          const stat = fs.statSync(legacyFile);
          if (stat.isFile() && stat.size > 2) {
            candidates.push({ file: legacyFile, mtimeMs: stat.mtimeMs });
          }
        } catch {
          // ignore unreadable legacy file
        }
      }
    }
    if (candidates.length === 0) return false;
    candidates.sort((a, b) => b.mtimeMs - a.mtimeMs);
    fs.copyFileSync(candidates[0].file, targetCfgPath);
    return true;
  } catch {
    return false;
  }
}

interface ConfigCacheEntry {
  filePath: string;
  mtimeMs: number;
  size: number;
  config: AppConfig;
}

let configCache: ConfigCacheEntry | null = null;

export function clearConfigCache(): void {
  configCache = null;
}

function cloneConfig(cfg: AppConfig): AppConfig {
  return {
    ...cfg,
    enabledModules: [...cfg.enabledModules],
    disabledPlugins: [...cfg.disabledPlugins],
    pomodoro: { ...cfg.pomodoro },
    focusScreen: { ...cfg.focusScreen },
    dashboard: {
      showKpi: cfg.dashboard.showKpi,
      cards: cfg.dashboard.cards.map((c) => ({ ...c })),
    },
    updates: { ...cfg.updates },
    trustedExternalProtocols: sanitizeTrustedExternalProtocols(cfg.trustedExternalProtocols),
  };
}

function backupCorruptConfigFile(cfgPath: string): void {
  try {
    if (fs.existsSync(cfgPath)) {
      const backupPath = `${cfgPath}.corrupt.${Date.now()}.bak`;
      fs.copyFileSync(cfgPath, backupPath);
    }
  } catch {
    // ignore backup errors
  }
}

function sleepBriefSync(ms: number): void {
  try {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  } catch {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      // fallback
    }
  }
}

function readConfigTextWithRetry(cfgPath: string): string {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      return fs.readFileSync(cfgPath, 'utf-8');
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code === 'EBUSY' || code === 'EPERM' || code === 'EACCES') {
        lastErr = err;
        if (attempt < 3) sleepBriefSync(20 * attempt);
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

export function loadConfig(): AppConfig {
  const defaults = getDefaultConfig();
  const cfgPath = getConfigFilePath();

  let stat: fs.Stats | null = null;
  try {
    stat = fs.statSync(cfgPath);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'ENOENT') {
      if (configCache?.filePath === cfgPath) {
        configCache = null;
      }
      const migratedLegacy = tryMigrateLegacyConfigFile(cfgPath);
      if (!migratedLegacy) {
        saveConfig(defaults);
        return cloneConfig(defaults);
      }
      try {
        stat = fs.statSync(cfgPath);
      } catch {
        stat = null;
      }
    } else if (code === 'EBUSY' || code === 'EPERM' || code === 'EACCES') {
      if (configCache && configCache.filePath === cfgPath) {
        return cloneConfig(configCache.config);
      }
      throw err;
    } else {
      throw err;
    }
  }

  if (
    stat &&
    configCache &&
    configCache.filePath === cfgPath &&
    configCache.mtimeMs === stat.mtimeMs &&
    configCache.size === stat.size
  ) {
    return cloneConfig(configCache.config);
  }

  let rawText: string;
  try {
    rawText = readConfigTextWithRetry(cfgPath);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if ((code === 'EBUSY' || code === 'EPERM' || code === 'EACCES') && configCache && configCache.filePath === cfgPath) {
      return cloneConfig(configCache.config);
    }
    throw err;
  }

  let raw: Partial<AppConfig>;
  try {
    const parsed: unknown = JSON.parse(rawText);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new SyntaxError('Config root must be a JSON object');
    }
    raw = parsed as Partial<AppConfig>;
  } catch (err) {
    if (err instanceof SyntaxError) {
      console.error('[config] Corrupt config.json detected, backing up and resetting to defaults:', err.message);
      backupCorruptConfigFile(cfgPath);
      saveConfig(defaults);
      return cloneConfig(defaults);
    }
    throw err;
  }

  const { focusScreen, migrated } = migrateFocusScreenSettings(
    raw.focusScreen,
    defaults.focusScreen
  );
  const sanitizedAccent = sanitizeAccentColor(raw.accentColor);
  const accentMigrated = raw.accentColor !== undefined && raw.accentColor !== sanitizedAccent;
  const dashboardMigrated = raw.dashboard === undefined;
  const updatesMigrated = raw.updates === undefined;
  const merged: AppConfig = {
    ...defaults,
    ...raw,
    accentColor: sanitizedAccent,
    enabledModules: Array.isArray(raw.enabledModules)
      ? sanitizeEnabledModules(raw.enabledModules)
      : [...defaults.enabledModules],
    disabledPlugins: Array.isArray(raw.disabledPlugins)
      ? raw.disabledPlugins.filter((id): id is string => typeof id === 'string')
      : [],
    pomodoro: {
      ...defaults.pomodoro,
      ...(raw.pomodoro || {}),
    },
    focusScreen,
    dashboard: sanitizeDashboardSettings(raw.dashboard),
    updates: sanitizeUpdateSettings(raw.updates),
    trustedExternalProtocols: sanitizeTrustedExternalProtocols(raw.trustedExternalProtocols),
  };
  if (!merged.workspacePath || typeof merged.workspacePath !== 'string') {
    merged.workspacePath = defaults.workspacePath;
  }
  if (migrated || accentMigrated || dashboardMigrated || updatesMigrated) {
    saveConfig(merged);
  } else if (stat) {
    configCache = {
      filePath: cfgPath,
      mtimeMs: stat.mtimeMs,
      size: stat.size,
      config: cloneConfig(merged),
    };
  }
  return cloneConfig(merged);
}

export function saveConfig(config: AppConfig): void {
  const cfgPath = getConfigFilePath();
  const payload = JSON.stringify(config, null, 2);
  writeFileAtomicSync(cfgPath, payload);
  try {
    const stat = fs.statSync(cfgPath);
    configCache = {
      filePath: cfgPath,
      mtimeMs: stat.mtimeMs,
      size: stat.size,
      config: cloneConfig(config),
    };
  } catch {
    configCache = null;
  }
}

export function updateConfig(patch: Partial<AppConfig>): AppConfig {
  const current = loadConfig();
  const next: AppConfig = {
    ...current,
    ...patch,
    accentColor: patch.accentColor !== undefined
      ? sanitizeAccentColor(patch.accentColor)
      : sanitizeAccentColor(current.accentColor),
    enabledModules: patch.enabledModules !== undefined
      ? sanitizeEnabledModules(patch.enabledModules)
      : current.enabledModules,
    disabledPlugins: patch.disabledPlugins !== undefined
      ? patch.disabledPlugins.filter((id): id is string => typeof id === 'string')
      : current.disabledPlugins,
    pomodoro: {
      ...current.pomodoro,
      ...(patch.pomodoro || {}),
    },
    focusScreen: {
      ...current.focusScreen,
      ...(patch.focusScreen || {}),
    },
    dashboard: patch.dashboard !== undefined
      ? sanitizeDashboardSettings(patch.dashboard)
      : sanitizeDashboardSettings(current.dashboard),
    updates: patch.updates !== undefined
      ? sanitizeUpdateSettings({ ...sanitizeUpdateSettings(current.updates), ...patch.updates })
      : sanitizeUpdateSettings(current.updates),
    trustedExternalProtocols: patch.trustedExternalProtocols !== undefined
      ? sanitizeTrustedExternalProtocols(patch.trustedExternalProtocols)
      : sanitizeTrustedExternalProtocols(current.trustedExternalProtocols),
  };
  saveConfig(next);
  return next;
}
