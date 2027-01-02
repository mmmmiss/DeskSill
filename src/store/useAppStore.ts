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
import { isCustomFocusMusicId } from '../windows/focusMusic';
import { useFocusMusicStore } from './useFocusMusicStore';

interface ToastAction {
  label: string;
  onClick: () => void | Promise<void>;
}

interface ToastMessage {
  id: string;
  text: string;
  kind: 'info' | 'success' | 'error';
  action?: ToastAction;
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
  reorderBuiltinModules: (orderedIds: BuiltinToggleableModuleId[]) => Promise<void>;
  resetBuiltinModules: () => Promise<void>;
  updateDashboard: (patch: Partial<DashboardSettings>) => Promise<void>;
  togglePluginOnDashboard: (pluginId: string, pinned?: boolean) => Promise<void>;
  resetDashboardLayout: () => Promise<void>;
  pushToast: (
    text: string,
    kind?: 'info' | 'success' | 'error',
    options?: { action?: ToastAction; durationMs?: number }
  ) => void;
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

let dashboardToggleQueue: Promise<void> = Promise.resolve();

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
      const [plugins, isMax] = await Promise.all([
        window.workbenchAPI.plugins.list(),
        window.workbenchAPI.system.windowIsMaximized?.() ?? Promise.resolve(false),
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
        window.workbenchAPI.system.onFloatingTimerChanged?.((open) => {
          set({ floatingTimerOpen: open });
        })
      );
      register(
        window.workbenchAPI.system.onDndChanged?.((nextDnd) => {
          set((s) => ({
            dndStatus: nextDnd,
            dndAutoActivated: nextDnd.enabled ? s.dndAutoActivated : false,
          }));
        })
      );
      if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
        const mq = window.matchMedia('(prefers-color-scheme: dark)');
        const onMediaChange = () => {
          const cur = get().config;
          if (cur?.theme === 'system') {
            const nextEffective = mq.matches ? 'dark' : 'light';
            applyThemeToDom(nextEffective, cur.accentColor || 'sky');
            set({ effectiveTheme: nextEffective });
          }
        };
        if (typeof mq.addEventListener === 'function') {
          mq.addEventListener('change', onMediaChange);
          register(() => mq.removeEventListener('change', onMediaChange));
        } else if (typeof mq.addListener === 'function') {
          mq.addListener(onMediaChange);
          register(() => mq.removeListener(onMediaChange));
        }
      }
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
        windowMaximized: Boolean(isMax),
        plugins,
        initialized: true,
      });
      useFocusMusicStore.getState().hydrateFromConfig(cfg.focusScreen);

      // Hydrate secondary runtime state in background so initial splash screen unblocks immediately
      Promise.all([
        window.workbenchAPI.system.isFloatingTimerOpen().catch(() => false),
        window.workbenchAPI.system.isFocusScreenOpen().catch(() => false),
        window.workbenchAPI.wallpapers.list().catch(() => []),
        window.workbenchAPI.wallpapers.listSounds().catch(() => []),
        window.workbenchAPI.system.getDndStatus?.().catch(() => null) ?? Promise.resolve(null),
        window.workbenchAPI.updater?.getState?.().catch(() => null) ?? Promise.resolve(null),
      ]).then(([floatOpen, focusOpen, wps, snds, dnd, updState]) => {
        set((s) => ({
          floatingTimerOpen: Boolean(floatOpen),
          focusScreenOpen: Boolean(focusOpen),
          isImmersive: Boolean(focusOpen),
          customWallpapers: wps || [],
          customSounds: snds || [],
          dndStatus: dnd || s.dndStatus,
          updateState: updState ?? s.updateState,
        }));
        useFocusMusicStore.getState().rehydrateCustomTrackFromConfig(get().config?.focusScreen);
      });
    } catch (err) {
      console.error('Failed to init app store:', err);
      set({ initialized: true });
    }
  },

  setActiveModule: (module) => {
    if (get().isImmersive && module !== 'pomodoro') {
      get().closeFocusScreen().catch(() => {});
    }
    set({ activeModule: module });
  },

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
        isCustomFocusMusicId(musicState.currentTrackId) &&
        !nextSounds.some((s) => s.id === musicState.currentTrackId)
      ) {
        musicState.handleLocalTrackRemoved(musicState.currentTrackId);
      }
    }
  },

  navigateTo: (nav) => {
    if (get().isImmersive && nav.module !== 'pomodoro') {
      get().closeFocusScreen().catch(() => {});
    }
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
    set({ focusScreenOpen: false, isImmersive: false });
    try {
      await window.workbenchAPI.system.closeFocusScreen();
    } catch {
      // ignore IPC close failure
    }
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
        get().pushToast(`已开启勿扰模式 · ${summary}`, 'success');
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
    const [plugins, cfg] = await Promise.all([
      window.workbenchAPI.plugins.list(),
      window.workbenchAPI.system.getConfig().catch(() => null),
    ]);
    if (cfg) {
      const effective = resolveEffectiveTheme(cfg.theme);
      applyThemeToDom(effective, cfg.accentColor || 'sky');
      set({ plugins, config: cfg, effectiveTheme: effective });
    } else {
      set({ plugins });
    }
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

  reorderBuiltinModules: async (orderedIds) => {
    const updated = await window.workbenchAPI.system.updateConfig({
      enabledModules: orderedIds,
    });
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

  togglePluginOnDashboard: (pluginId, pinned) => {
    const run = async () => {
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
        nextVisible ? `已将「${name}」放到工作台首页` : `已从首页移除「${name}」`,
        nextVisible ? 'success' : 'info'
      );
    };
    const next = dashboardToggleQueue.then(run, run);
    dashboardToggleQueue = next.catch(() => {});
    return next;
  },

  resetDashboardLayout: async () => {
    await get().updateDashboard({
      showKpi: DEFAULT_DASHBOARD_SETTINGS.showKpi,
      cards: DEFAULT_DASHBOARD_SETTINGS.cards.map((c) => ({ ...c })),
    });
    get().pushToast('已恢复默认首页布局', 'success');
  },

  pushToast: (text, kind = 'info', options) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const durationMs = options?.durationMs ?? (options?.action ? 5000 : 3200);
    set((s) => ({
      toasts: [...s.toasts.slice(-1), { id, text, kind, action: options?.action }],
    }));
    setTimeout(() => {
      get().dismissToast(id);
    }, durationMs);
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
