import { create } from 'zustand';
import { applyAccentToDom } from '../core/themes';
import { DEFAULT_ENABLED_BUILTIN_MODULES } from '../core/moduleRegistry';
import type {
  AccentPreset,
  AppConfig,
  BuiltinToggleableModuleId,
  CustomAudioItem,
  CustomWallpaper,
  DashboardCardConfig,
  DashboardSettings,
  DndStatus,
  InstalledPlugin,
  ModuleId,
  PendingNavigation,
  ThemeMode,
  UpdateDownloadSource,
  UpdateState,
} from '../types/workbench';
import { useFocusMusicStore } from './useFocusMusicStore';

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
  dndStatus: DndStatus;
  dndAutoActivated: boolean;
  customWallpapers: CustomWallpaper[];
  customSounds: CustomAudioItem[];
  plugins: InstalledPlugin[];
  toasts: ToastMessage[];
  updateState: UpdateState | null;
  updateModalOpen: boolean;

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
  setDndEnabled: (
    enabled: boolean,
    options?: { auto?: boolean; silent?: boolean }
  ) => Promise<DndStatus>;
  refreshMediaAssets: () => Promise<void>;
  refreshPlugins: () => Promise<void>;
  toggleBuiltinModule: (id: BuiltinToggleableModuleId, enabled: boolean) => Promise<void>;
  moveBuiltinModule: (id: BuiltinToggleableModuleId, direction: 'up' | 'down') => Promise<void>;
  resetBuiltinModules: () => Promise<void>;
  updateDashboard: (patch: Partial<DashboardSettings>) => Promise<void>;
  togglePluginOnDashboard: (pluginId: string, pinned?: boolean) => Promise<void>;
  resetDashboardLayout: () => Promise<void>;
  pushToast: (text: string, kind?: 'info' | 'success' | 'error') => void;
  dismissToast: (id: string) => void;
  setUpdateModalOpen: (open: boolean) => void;
  checkForUpdates: (manual?: boolean) => Promise<void>;
  downloadUpdate: (options?: { source?: UpdateDownloadSource }) => Promise<void>;
  cancelUpdateDownload: () => Promise<void>;
  installDownloadedUpdate: () => Promise<void>;
  skipUpdateVersion: (version: string | null) => Promise<void>;
  openUpdateReleasePage: () => Promise<void>;
}

const DEFAULT_DASHBOARD_SETTINGS: DashboardSettings = {
  showKpi: true,
  cards: [
    { id: 'builtin:todos', visible: true, span: 6, rows: 2 },
    { id: 'builtin:pomodoro', visible: true, span: 6, rows: 1 },
    { id: 'builtin:notes', visible: true, span: 6, rows: 1 },
    { id: 'builtin:diagrams', visible: true, span: 6, rows: 1 },
    { id: 'builtin:heatmap', visible: true, span: 12, rows: 1 },
  ],
};

let ipcUnsubs: Array<() => void> = [];

function resolveEffectiveTheme(mode: ThemeMode): 'light' | 'dark' {
  if (mode === 'system') {
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return mode;
}

function applyThemeToDom(effective: 'light' | 'dark', accent: AccentPreset = 'sky'): void {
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
  dndStatus: {
    enabled: false,
    supported: true,
    platform: 'win32',
    mutedApps: [],
  },
  dndAutoActivated: false,
  customWallpapers: [],
  customSounds: [],
  plugins: [],
  toasts: [],
  updateState: null,
  updateModalOpen: false,

  init: async () => {
    try {
      const cfg = await window.workbenchAPI.system.getConfig();
      const effective = resolveEffectiveTheme(cfg.theme);
      applyThemeToDom(effective, cfg.accentColor || 'sky');
      const [floatOpen, focusOpen, plugins, isMax, wps, snds, dnd, updState] = await Promise.all([
        window.workbenchAPI.system.isFloatingTimerOpen(),
        window.workbenchAPI.system.isFocusScreenOpen(),
        window.workbenchAPI.plugins.list(),
        window.workbenchAPI.system.windowIsMaximized?.() ?? Promise.resolve(false),
        window.workbenchAPI.wallpapers.list().catch(() => []),
        window.workbenchAPI.wallpapers.listSounds().catch(() => []),
        window.workbenchAPI.system.getDndStatus?.().catch(() => ({
          enabled: false,
          supported: true,
          platform: 'win32',
          mutedApps: [],
        })) ??
          Promise.resolve({
            enabled: false,
            supported: true,
            platform: 'win32',
            mutedApps: [],
          }),
        window.workbenchAPI.updater?.getState?.().catch(() => null) ?? Promise.resolve(null),
      ]);
      for (const unsub of ipcUnsubs) {
        try {
          unsub();
        } catch {
          // ignore cleanup failure
        }
      }
      ipcUnsubs = [];
      const register = (fn: (() => void) | undefined) => {
        if (typeof fn === 'function') ipcUnsubs.push(fn);
      };
      register(
        window.workbenchAPI.system.onDndChanged?.((nextDnd) => {
          set((s) => ({
            dndStatus: nextDnd,
            dndAutoActivated: nextDnd.enabled ? s.dndAutoActivated : false,
          }));
        })
      );
      register(
        window.workbenchAPI.system.onFocusScreenClosed(() => {
          set({ focusScreenOpen: false, isImmersive: false });
        })
      );
      register(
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
        })
      );
      register(
        window.workbenchAPI.system.onFocusConfigSync?.((focusScreen) => {
          const cur = get().config;
          if (cur) {
            set({ config: { ...cur, focusScreen: { ...cur.focusScreen, ...focusScreen } } });
          }
        })
      );
      register(
        window.workbenchAPI.system.onWindowMaximizedChanged?.((maximized) => {
          set({ windowMaximized: maximized });
        })
      );
      register(
        window.workbenchAPI.updater?.onStateChanged?.((nextUpdateState) => {
          set({ updateState: nextUpdateState });
        })
      );
      set({
        config: cfg,
        effectiveTheme: effective,
        floatingTimerOpen: floatOpen,
        focusScreenOpen: focusOpen,
        isImmersive: focusOpen,
        windowMaximized: Boolean(isMax),
        dndStatus: dnd,
        customWallpapers: wps || [],
        customSounds: snds || [],
        plugins,
        updateState: updState,
        initialized: true,
      });
      useFocusMusicStore.getState().hydrateFromConfig(cfg.focusScreen);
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
    const accent = get().config?.accentColor || 'sky';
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
    applyThemeToDom(effective, next.accentColor || 'sky');
    set({ config: next, effectiveTheme: effective });
    if (patch.workspacePath) {
      const [plugins, wps, snds] = await Promise.all([
        window.workbenchAPI.plugins.list(),
        window.workbenchAPI.wallpapers.list().catch(() => []),
        window.workbenchAPI.wallpapers.listSounds().catch(() => []),
      ]);
      const nextSounds = snds || [];
      set({ plugins, customWallpapers: wps || [], customSounds: nextSounds });
      const musicState = useFocusMusicStore.getState();
      if (
        musicState.currentTrackId.startsWith('custom:') &&
        !nextSounds.some((s) => s.id === musicState.currentTrackId)
      ) {
        musicState.handleLocalTrackRemoved(musicState.currentTrackId);
      }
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

  setDndEnabled: async (enabled, options = {}) => {
    const api = window.workbenchAPI?.system;
    if (!api?.setDndEnabled) {
      return get().dndStatus;
    }
    const status = await api.setDndEnabled(enabled);
    set((s) => ({
      dndStatus: status,
      dndAutoActivated: status.enabled ? Boolean(options.auto ?? s.dndAutoActivated) : false,
    }));
    if (!options.silent) {
      if (!status.supported) {
        get().pushToast(
          status.error || '当前系统暂不支持按进程自动静音，请配合系统「专注模式」使用',
          'info'
        );
      } else if (status.error) {
        get().pushToast(`勿扰模式操作提示：${status.error}`, 'error');
      } else if (status.enabled) {
        const summary =
          status.mutedApps.length > 0
            ? `已静音 ${status.mutedApps.slice(0, 4).join('、')}${
                status.mutedApps.length > 4 ? ` 等 ${status.mutedApps.length} 个应用` : ''
              }`
            : '已拦截外部应用新提示音';
        get().pushToast(`已开启勿扰模式（${summary}）`, 'success');
      } else {
        get().pushToast('已关闭勿扰模式，其他应用声音已恢复', 'info');
      }
    }
    return status;
  },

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

  updateDashboard: async (patch) => {
    const cfg = get().config;
    if (!cfg) return;
    const current: DashboardSettings = cfg.dashboard || {
      showKpi: DEFAULT_DASHBOARD_SETTINGS.showKpi,
      cards: DEFAULT_DASHBOARD_SETTINGS.cards.map((c) => ({ ...c })),
    };
    const next: DashboardSettings = {
      showKpi: patch.showKpi !== undefined ? patch.showKpi : current.showKpi,
      cards: patch.cards !== undefined ? patch.cards : current.cards,
    };
    set({ config: { ...cfg, dashboard: next } });
    const updated = await window.workbenchAPI.system.updateConfig({ dashboard: next });
    set({ config: updated });
  },

  togglePluginOnDashboard: async (pluginId, pinned) => {
    const cfg = get().config;
    if (!cfg) return;
    const targetId = `plugin:${pluginId}` as const;
    const plugin = get().plugins.find((p) => p.manifest.id === pluginId);
    const current: DashboardSettings = cfg.dashboard || {
      showKpi: DEFAULT_DASHBOARD_SETTINGS.showKpi,
      cards: DEFAULT_DASHBOARD_SETTINGS.cards.map((c) => ({ ...c })),
    };
    const existing = current.cards.find((c) => c.id === targetId);
    const nextVisible = pinned !== undefined ? pinned : !(existing?.visible ?? false);
    let nextCards: DashboardCardConfig[];
    if (existing) {
      nextCards = current.cards.map((c) =>
        c.id === targetId ? { ...c, visible: nextVisible } : c
      );
    } else {
      nextCards = [
        ...current.cards,
        {
          id: targetId,
          visible: nextVisible,
          span: plugin?.manifest.widget?.defaultSpan ?? 6,
          rows: plugin?.manifest.widget?.defaultRows ?? 1,
        },
      ];
    }
    await get().updateDashboard({ cards: nextCards });
    const name = plugin?.manifest.name || pluginId;
    get().pushToast(
      nextVisible ? `已将「${name}」放到工作台首页` : `已从首页移除「${name}」（不会卸载插件）`,
      nextVisible ? 'success' : 'info'
    );
  },

  resetDashboardLayout: async () => {
    await get().updateDashboard({
      showKpi: DEFAULT_DASHBOARD_SETTINGS.showKpi,
      cards: DEFAULT_DASHBOARD_SETTINGS.cards.map((c) => ({ ...c })),
    });
    get().pushToast('已恢复默认首页布局', 'success');
  },

  pushToast: (text, kind = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, text, kind }] }));
    setTimeout(() => {
      get().dismissToast(id);
    }, 3000);
  },

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  setUpdateModalOpen: (open) => set({ updateModalOpen: open }),

  checkForUpdates: async (manual = false) => {
    const api = window.workbenchAPI?.updater;
    if (!api) return;
    const next = await api.check({ manual });
    set({ updateState: next });
    if (manual) {
      if (next.status === 'up-to-date') {
        get().pushToast(`当前已是最新版本 DeskSill v${next.currentVersion}`, 'success');
      } else if (next.status === 'available' || next.status === 'ready') {
        set({ updateModalOpen: true });
      } else if (next.status === 'error' && next.error) {
        get().pushToast(next.error, 'error');
      }
    }
    const cfg = get().config;
    if (cfg && next.lastCheckedAt) {
      set({
        config: {
          ...cfg,
          updates: {
            ...cfg.updates,
            lastCheckedAt: next.lastCheckedAt,
          },
        },
      });
    }
  },

  downloadUpdate: async (options) => {
    const api = window.workbenchAPI?.updater;
    if (!api) return;
    const next = await api.download(options);
    set({ updateState: next });
    if (options?.source) {
      const cfg = get().config;
      if (cfg) {
        set({
          config: {
            ...cfg,
            updates: {
              ...cfg.updates,
              downloadSource: options.source,
            },
          },
        });
      }
    }
  },

  cancelUpdateDownload: async () => {
    const api = window.workbenchAPI?.updater;
    if (!api) return;
    const next = await api.cancelDownload();
    set({ updateState: next });
  },

  installDownloadedUpdate: async () => {
    const api = window.workbenchAPI?.updater;
    if (!api) return;
    const res = await api.installAndRestart();
    if (!res.ok && res.message) {
      get().pushToast(res.message, 'info');
    }
  },

  skipUpdateVersion: async (version) => {
    const api = window.workbenchAPI?.updater;
    if (!api) return;
    const next = await api.skipVersion(version);
    set({ updateState: next });
    const cfg = get().config;
    if (cfg) {
      set({
        config: {
          ...cfg,
          updates: {
            ...cfg.updates,
            skippedVersion: next.skippedVersion,
          },
        },
      });
    }
    if (version) {
      get().pushToast(`已跳过版本 v${version}，不会再自动提醒`, 'info');
    } else {
      get().pushToast('已取消跳过版本，可重新接收更新提醒', 'success');
    }
  },

  openUpdateReleasePage: async () => {
    const api = window.workbenchAPI?.updater;
    if (!api) return;
    await api.openReleasePage();
  },
}));
