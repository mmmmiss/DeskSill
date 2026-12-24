import { create } from 'zustand';
import { applyAccentToDom } from '../core/themes';
import { DEFAULT_ENABLED_BUILTIN_MODULES } from '../core/moduleRegistry';
import type {
  AccentPreset,
  AppConfig,
  BuiltinToggleableModuleId,
  CustomAudioItem,
  CustomWallpaper,
  InstalledPlugin,
  ModuleId,
  PendingNavigation,
  ThemeMode,
} from '../types/workbench';

interface ToastMessage {
  id: string;
  text: string;
  kind: 'info' | 'success' | 'error';
}

interface AppState {
  initialized: boolean;
  activeModule: ModuleId;
  sidebarCollapsed: boolean;
  commandPaletteOpen: boolean;
  config: AppConfig | null;
  effectiveTheme: 'light' | 'dark';
  pendingNavigation: PendingNavigation | null;
  floatingTimerOpen: boolean;
  focusScreenOpen: boolean;
  isImmersive: boolean;
  windowMaximized: boolean;
  scenePickerOpen: boolean;
  ambientPreviewPlaying: boolean;
  customWallpapers: CustomWallpaper[];
  customSounds: CustomAudioItem[];
  plugins: InstalledPlugin[];
  toasts: ToastMessage[];

  init: () => Promise<void>;
  setActiveModule: (module: ModuleId) => void;
  toggleSidebar: () => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setTheme: (theme: ThemeMode) => Promise<void>;
  setAccentColor: (accent: AccentPreset) => Promise<void>;
  updateConfig: (patch: Partial<AppConfig>) => Promise<void>;
  navigateTo: (nav: PendingNavigation) => void;
  consumePendingNavigation: () => PendingNavigation | null;
  toggleFloatingTimer: (show?: boolean) => Promise<void>;
  openFocusScreen: () => Promise<void>;
  closeFocusScreen: () => Promise<void>;
  setScenePickerOpen: (open: boolean) => void;
  setAmbientPreviewPlaying: (playing: boolean) => void;
  refreshMediaAssets: () => Promise<void>;
  refreshPlugins: () => Promise<void>;
  toggleBuiltinModule: (id: BuiltinToggleableModuleId, enabled: boolean) => Promise<void>;
  moveBuiltinModule: (id: BuiltinToggleableModuleId, direction: 'up' | 'down') => Promise<void>;
  resetBuiltinModules: () => Promise<void>;
  pushToast: (text: string, kind?: 'info' | 'success' | 'error') => void;
  dismissToast: (id: string) => void;
}

function resolveEffectiveTheme(mode: ThemeMode): 'light' | 'dark' {
  if (mode === 'system') {
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return mode;
}

function applyThemeToDom(effective: 'light' | 'dark', accent: AccentPreset = 'indigo'): void {
  const root = document.documentElement;
  if (effective === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
  applyAccentToDom(accent, effective);
  window.workbenchAPI?.system.updateWindowTheme(effective === 'dark');
}

export const useAppStore = create<AppState>((set, get) => ({
  initialized: false,
  activeModule: 'dashboard',
  sidebarCollapsed: false,
  commandPaletteOpen: false,
  config: null,
  effectiveTheme: 'light',
  pendingNavigation: null,
  floatingTimerOpen: false,
  focusScreenOpen: false,
  isImmersive: false,
  windowMaximized: false,
  scenePickerOpen: false,
  ambientPreviewPlaying: false,
  customWallpapers: [],
  customSounds: [],
  plugins: [],
  toasts: [],

  init: async () => {
    try {
      const cfg = await window.workbenchAPI.system.getConfig();
      const effective = resolveEffectiveTheme(cfg.theme);
      applyThemeToDom(effective, cfg.accentColor || 'indigo');
      const [floatOpen, focusOpen, plugins, isMax, wps, snds] = await Promise.all([
        window.workbenchAPI.system.isFloatingTimerOpen(),
        window.workbenchAPI.system.isFocusScreenOpen(),
        window.workbenchAPI.plugins.list(),
        window.workbenchAPI.system.windowIsMaximized?.() ?? Promise.resolve(false),
        window.workbenchAPI.wallpapers.list().catch(() => []),
        window.workbenchAPI.wallpapers.listSounds().catch(() => []),
      ]);
      window.workbenchAPI.system.onFocusScreenClosed(() => {
        set({ focusScreenOpen: false, isImmersive: false });
      });
      window.workbenchAPI.system.onImmersiveChanged?.((immersive) => {
        if (immersive) {
          set({
            isImmersive: true,
            focusScreenOpen: true,
            activeModule: 'pomodoro',
            scenePickerOpen: false,
          });
        } else {
          set({ isImmersive: false, focusScreenOpen: false });
        }
      });
      window.workbenchAPI.system.onFocusConfigSync?.((focusScreen) => {
        const cur = get().config;
        if (cur) {
          set({ config: { ...cur, focusScreen: { ...cur.focusScreen, ...focusScreen } } });
        }
      });
      window.workbenchAPI.system.onWindowMaximizedChanged?.((maximized) => {
        set({ windowMaximized: maximized });
      });
      set({
        config: cfg,
        effectiveTheme: effective,
        floatingTimerOpen: floatOpen,
        focusScreenOpen: focusOpen,
        isImmersive: focusOpen,
        windowMaximized: Boolean(isMax),
        customWallpapers: wps || [],
        customSounds: snds || [],
        plugins,
        initialized: true,
      });
    } catch (err) {
      console.error('Failed to init app store:', err);
      set({ initialized: true });
    }
  },

  setActiveModule: (module) => set({ activeModule: module }),

  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),

  setCommandPaletteOpen: (open) => set({ commandPaletteOpen: open }),

  setTheme: async (theme) => {
    const effective = resolveEffectiveTheme(theme);
    const accent = get().config?.accentColor || 'indigo';
    applyThemeToDom(effective, accent);
    set({ effectiveTheme: effective });
    if (get().config) {
      const next = await window.workbenchAPI.system.updateConfig({ theme });
      set({ config: next });
    }
  },

  setAccentColor: async (accentColor) => {
    const effective = get().effectiveTheme;
    applyThemeToDom(effective, accentColor);
    const cfg = get().config;
    if (cfg) {
      const next = await window.workbenchAPI.system.updateConfig({ accentColor });
      set({ config: next });
    }
  },

  updateConfig: async (patch) => {
    const next = await window.workbenchAPI.system.updateConfig(patch);
    const effective = resolveEffectiveTheme(next.theme);
    applyThemeToDom(effective, next.accentColor || 'indigo');
    set({ config: next, effectiveTheme: effective });
    if (patch.workspacePath) {
      const [plugins, wps, snds] = await Promise.all([
        window.workbenchAPI.plugins.list(),
        window.workbenchAPI.wallpapers.list().catch(() => []),
        window.workbenchAPI.wallpapers.listSounds().catch(() => []),
      ]);
      set({ plugins, customWallpapers: wps || [], customSounds: snds || [] });
    }
  },

  navigateTo: (nav) => {
    set({
      activeModule: nav.module,
      pendingNavigation: nav,
      commandPaletteOpen: false,
    });
  },

  consumePendingNavigation: () => {
    const cur = get().pendingNavigation;
    if (cur) set({ pendingNavigation: null });
    return cur;
  },

  toggleFloatingTimer: async (show) => {
    const open = await window.workbenchAPI.system.toggleFloatingTimer(show);
    set({ floatingTimerOpen: open });
  },

  openFocusScreen: async () => {
    set({ activeModule: 'pomodoro', scenePickerOpen: false });
    const opened = await window.workbenchAPI.system.openFocusScreen();
    set({ focusScreenOpen: opened, isImmersive: opened });
  },

  closeFocusScreen: async () => {
    await window.workbenchAPI.system.closeFocusScreen();
    set({ focusScreenOpen: false, isImmersive: false });
  },

  setScenePickerOpen: (open) => set({ scenePickerOpen: open }),

  setAmbientPreviewPlaying: (playing) => set({ ambientPreviewPlaying: playing }),

  refreshMediaAssets: async () => {
    try {
      const [wps, snds] = await Promise.all([
        window.workbenchAPI.wallpapers.list(),
        window.workbenchAPI.wallpapers.listSounds(),
      ]);
      set({ customWallpapers: wps || [], customSounds: snds || [] });
    } catch {
      set({ customWallpapers: [], customSounds: [] });
    }
  },

  refreshPlugins: async () => {
    const plugins = await window.workbenchAPI.plugins.list();
    set({ plugins });
    const active = get().activeModule;
    if (active.startsWith('plugin:')) {
      const id = active.slice('plugin:'.length);
      if (!plugins.some((p) => p.manifest.id === id && p.enabled)) {
        set({ activeModule: 'plugins' });
      }
    }
  },

  toggleBuiltinModule: async (id, enabled) => {
    const cfg = get().config;
    if (!cfg) return;
    const current = [...cfg.enabledModules];
    let next: BuiltinToggleableModuleId[];
    if (enabled) {
      next = current.includes(id) ? current : [...current, id];
    } else {
      next = current.filter((m) => m !== id);
    }
    const updated = await window.workbenchAPI.system.updateConfig({ enabledModules: next });
    set({ config: updated });
    if (!enabled && get().activeModule === id) {
      set({ activeModule: 'dashboard' });
    }
  },

  moveBuiltinModule: async (id, direction) => {
    const cfg = get().config;
    if (!cfg) return;
    const list = [...cfg.enabledModules];
    const idx = list.indexOf(id);
    if (idx < 0) return;
    const target = direction === 'up' ? idx - 1 : idx + 1;
    if (target < 0 || target >= list.length) return;
    [list[idx], list[target]] = [list[target], list[idx]];
    const updated = await window.workbenchAPI.system.updateConfig({ enabledModules: list });
    set({ config: updated });
  },

  resetBuiltinModules: async () => {
    const updated = await window.workbenchAPI.system.updateConfig({
      enabledModules: [...DEFAULT_ENABLED_BUILTIN_MODULES],
    });
    set({ config: updated });
  },

  pushToast: (text, kind = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, text, kind }] }));
    setTimeout(() => {
      get().dismissToast(id);
    }, 3000);
  },

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));
