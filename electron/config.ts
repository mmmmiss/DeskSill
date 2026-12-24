import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';

export type BuiltinToggleableModuleId =
  | 'checkin'
  | 'pomodoro'
  | 'todos'
  | 'notes'
  | 'mindmap'
  | 'flowchart';

export type AccentPreset = 'indigo' | 'emerald' | 'sky' | 'amber' | 'rose' | 'violet';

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
  mouseExitSensitivity: 'low' | 'medium' | 'high';
  overlayDim: number;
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
    accentColor: 'indigo',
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
      ambientSound: 'auto',
      ambientVolume: 0.45,
      useCustomVideoAudio: true,
      mouseExitSensitivity: 'medium',
      overlayDim: 0.05,
      focusUiVersion: FOCUS_UI_VERSION,
    },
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
        mouseExitSensitivity:
          rawFocus?.mouseExitSensitivity === 'low' ||
          rawFocus?.mouseExitSensitivity === 'medium' ||
          rawFocus?.mouseExitSensitivity === 'high'
            ? rawFocus.mouseExitSensitivity
            : defaults.mouseExitSensitivity,
        overlayDim: 0.05,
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

export function loadConfig(): AppConfig {
  const defaults = getDefaultConfig();
  const cfgPath = getConfigFilePath();
  if (!fs.existsSync(cfgPath)) {
    const migratedLegacy = tryMigrateLegacyConfigFile(cfgPath);
    if (!migratedLegacy) {
      saveConfig(defaults);
      return defaults;
    }
  }
  try {
    const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as Partial<AppConfig>;
    const { focusScreen, migrated } = migrateFocusScreenSettings(
      raw.focusScreen,
      defaults.focusScreen
    );
    const merged: AppConfig = {
      ...defaults,
      ...raw,
      accentColor: raw.accentColor || defaults.accentColor,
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
    };
    if (!merged.workspacePath || typeof merged.workspacePath !== 'string') {
      merged.workspacePath = defaults.workspacePath;
    }
    if (migrated) {
      saveConfig(merged);
    }
    return merged;
  } catch {
    saveConfig(defaults);
    return defaults;
  }
}

export function saveConfig(config: AppConfig): void {
  const cfgPath = getConfigFilePath();
  const tmpPath = `${cfgPath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(config, null, 2), 'utf-8');
  fs.renameSync(tmpPath, cfgPath);
}

export function updateConfig(patch: Partial<AppConfig>): AppConfig {
  const current = loadConfig();
  const next: AppConfig = {
    ...current,
    ...patch,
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
  };
  saveConfig(next);
  return next;
}
