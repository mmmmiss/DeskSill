import React from 'react';
import {
  Copy,
  Maximize2,
  Minus,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PictureInPicture2,
  Search,
  Square,
  Sun,
  Timer,
  X,
} from 'lucide-react';
import {
  getModuleById,
  getOrderedEnabledBuiltinModules,
  WORKBENCH_MODULES,
} from '../../core/moduleRegistry';
import { useAppStore } from '../../store/useAppStore';
import { usePomodoroStore } from '../../store/usePomodoroStore';
import { StudyBackdrop } from './StudyBackdrop';

function formatTimer(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

interface AppShellProps {
  children: React.ReactNode;
}

const SidebarPomodoroPill: React.FC<{ isStudyMode: boolean }> = React.memo(({ isStudyMode }) => {
  const pomoStatus = usePomodoroStore((s) => s.status);
  const pomoMode = usePomodoroStore((s) => s.mode);
  const pomoRemaining = usePomodoroStore((s) => s.remainingSeconds);
  const pomoElapsed = usePomodoroStore((s) => s.elapsedSeconds);
  if (pomoStatus !== 'running') return null;
  const displaySec = pomoMode === 'stopwatch' ? pomoElapsed : pomoRemaining;
  return (
    <span
      className={`text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded-md ${
        isStudyMode ? 'bg-white/25 text-white' : 'bg-primary text-white'
      }`}
    >
      {formatTimer(displaySec)}
    </span>
  );
});

const TopbarPomodoroBadge: React.FC<{
  isStudyMode: boolean;
  onOpen: () => void;
}> = React.memo(({ isStudyMode, onOpen }) => {
  const pomoStatus = usePomodoroStore((s) => s.status);
  const pomoMode = usePomodoroStore((s) => s.mode);
  const pomoRemaining = usePomodoroStore((s) => s.remainingSeconds);
  const pomoElapsed = usePomodoroStore((s) => s.elapsedSeconds);
  const displaySec = pomoMode === 'stopwatch' ? pomoElapsed : pomoRemaining;

  return (
    <button
      type="button"
      onClick={onOpen}
      title="查看自习室番茄钟"
      className={`flex items-center gap-1.5 h-7 px-2.5 rounded-lg text-xs font-mono tabular-nums border transition ${
        isStudyMode
          ? pomoStatus === 'running'
            ? 'bg-white/25 text-white border-white/30'
            : 'bg-white/10 hover:bg-white/[0.18] text-white/90 border-white/15'
          : pomoStatus === 'running'
            ? 'bg-primary text-white border-primary'
            : 'bg-card hover:bg-hover text-txt-secondary border-border'
      }`}
    >
      <Timer className="w-3.5 h-3.5" />
      <span>{formatTimer(displaySec)}</span>
    </button>
  );
});

export const AppShell: React.FC<AppShellProps> = ({ children }) => {
  const activeModule = useAppStore((s) => s.activeModule);
  const setActiveModule = useAppStore((s) => s.setActiveModule);
  const sidebarCollapsed = useAppStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useAppStore((s) => s.toggleSidebar);
  const setCommandPaletteOpen = useAppStore((s) => s.setCommandPaletteOpen);
  const effectiveTheme = useAppStore((s) => s.effectiveTheme);
  const setTheme = useAppStore((s) => s.setTheme);
  const toggleFloatingTimer = useAppStore((s) => s.toggleFloatingTimer);
  const floatingTimerOpen = useAppStore((s) => s.floatingTimerOpen);
  const openFocusScreen = useAppStore((s) => s.openFocusScreen);
  const isImmersive = useAppStore((s) => s.isImmersive);
  const windowMaximized = useAppStore((s) => s.windowMaximized);
  const config = useAppStore((s) => s.config);
  const plugins = useAppStore((s) => s.plugins);
  const updateState = useAppStore((s) => s.updateState);
  const setUpdateModalOpen = useAppStore((s) => s.setUpdateModalOpen);

  const hasUpdateBadge = Boolean(
    updateState &&
      (updateState.status === 'available' ||
        updateState.status === 'downloading' ||
        updateState.status === 'verifying' ||
        updateState.status === 'ready')
  );
  const updateBadgeLabel =
    updateState?.status === 'downloading'
      ? `${updateState.progress?.percent ?? 0}%`
      : updateState?.status === 'verifying'
        ? '校验中'
        : updateState?.status === 'ready'
          ? '待重启'
          : '有新版';

  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent);
  const isStudyMode = isImmersive || activeModule === 'pomodoro';

  const isPluginActive = activeModule.startsWith('plugin:');
  const activePlugin = isPluginActive
    ? plugins.find((p) => p.manifest.id === activeModule.slice('plugin:'.length))
    : undefined;
  const currentMeta = activePlugin
    ? {
        label: activePlugin.manifest.name,
        description: activePlugin.manifest.description || '本地沙箱扩展插件',
      }
    : getModuleById(activeModule);

  const enabledBuiltins = getOrderedEnabledBuiltinModules(config?.enabledModules || []);
  const coreModules = [
    WORKBENCH_MODULES[0], // dashboard always visible
    ...enabledBuiltins.filter((m) => m.group === 'core'),
  ];
  const knowledgeModules = enabledBuiltins.filter((m) => m.group === 'knowledge');
  const systemModules = WORKBENCH_MODULES.filter((m) => m.group === 'system');
  const activePlugins = plugins.filter((p) => p.enabled && !p.error);
  const hasPomodoro = Boolean(config?.enabledModules?.includes('pomodoro'));

  const sidebarWidth = sidebarCollapsed ? 'w-[68px]' : 'w-[228px]';
  const headerLeftOffset = sidebarCollapsed ? 'left-[68px]' : 'left-[228px]';

  const renderGroup = (title: string, items: typeof WORKBENCH_MODULES) =>
    items.length === 0 ? null : (
      <div className="mb-4">
        {!sidebarCollapsed && (
          <div
            className={`px-3 mb-1.5 text-[11px] font-semibold tracking-wider uppercase ${
              isStudyMode ? 'text-white/55' : 'text-txt-muted'
            }`}
          >
            {title}
          </div>
        )}
        <div className="space-y-0.5">
          {items.map((mod) => {
            const Icon = mod.icon;
            const active = activeModule === mod.id;
            const showUpdatePill = !sidebarCollapsed && mod.id === 'settings' && hasUpdateBadge;
            return (
              <div key={mod.id} className="relative flex items-center">
                <button
                  type="button"
                  onClick={() => setActiveModule(mod.id)}
                  title={sidebarCollapsed ? mod.label : mod.description}
                  className={`relative w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition-all duration-150 ${
                    showUpdatePill ? 'pr-16' : ''
                  } ${
                    isStudyMode
                      ? active
                        ? 'bg-white/[0.18] text-white shadow-sm backdrop-blur-md'
                        : 'text-white/75 hover:bg-white/10 hover:text-white'
                      : active
                        ? 'bg-primary-soft text-primary shadow-sm'
                        : 'text-txt-secondary hover:bg-hover hover:text-txt'
                  } ${sidebarCollapsed ? 'justify-center px-0' : ''}`}
                >
                  {active && !sidebarCollapsed && (
                    <span
                      className={`absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-4 rounded-r-full ${
                        isStudyMode ? 'bg-white' : 'bg-primary'
                      }`}
                    />
                  )}
                  <Icon
                    className={`w-[18px] h-[18px] shrink-0 ${
                      isStudyMode
                        ? active
                          ? 'text-white'
                          : 'text-white/65'
                        : active
                          ? 'text-primary'
                          : 'text-txt-muted'
                    }`}
                  />
                  {!sidebarCollapsed && <span className="truncate flex-1 text-left">{mod.label}</span>}
                  {!sidebarCollapsed && mod.id === 'pomodoro' && (
                    <SidebarPomodoroPill isStudyMode={isStudyMode} />
                  )}
                  {sidebarCollapsed && mod.id === 'settings' && hasUpdateBadge && (
                    <span
                      aria-label="有新版本可用"
                      className={`absolute top-1.5 right-1.5 w-2 h-2 rounded-full ${
                        isStudyMode ? 'bg-white' : 'bg-primary'
                      }`}
                    />
                  )}
                </button>
                {showUpdatePill && (
                  <button
                    type="button"
                    title={`发现新版本 v${updateState?.release?.version ?? ''}`}
                    onClick={() => setUpdateModalOpen(true)}
                    className={`absolute right-2.5 text-[10px] font-medium px-1.5 py-0.5 rounded-full leading-none transition ${
                      isStudyMode
                        ? 'bg-white/25 text-white hover:bg-white/35'
                        : 'bg-primary text-white hover:opacity-90'
                    }`}
                  >
                    {updateBadgeLabel}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );

  const sidebarClasses = isStudyMode
    ? `fixed top-0 left-0 bottom-0 z-30 ${sidebarWidth} bg-[linear-gradient(180deg,rgba(16,22,36,0.46)_0%,rgba(10,15,28,0.56)_100%)] backdrop-blur-2xl backdrop-saturate-[1.7] border-r border-white/[0.14] shadow-[inset_-1px_0_0_rgba(255,255,255,0.06)] text-white flex flex-col transition-all duration-[350ms] ease-out ${
        isImmersive ? 'opacity-0 pointer-events-none -translate-x-4' : 'opacity-100 translate-x-0'
      }`
    : `relative z-10 ${sidebarWidth} shrink-0 bg-sidebar border-r border-border flex flex-col transition-all duration-200`;

  const headerClasses = isStudyMode
    ? `fixed top-0 right-0 ${headerLeftOffset} z-30 h-11 bg-[linear-gradient(180deg,rgba(16,22,36,0.34)_0%,rgba(10,15,28,0.22)_100%)] backdrop-blur-2xl backdrop-saturate-[1.7] border-b border-white/[0.12] px-4 flex items-center justify-between gap-3 app-drag text-white transition-all duration-[350ms] ease-out ${
        isImmersive ? 'opacity-0 pointer-events-none -translate-y-3' : 'opacity-100 translate-y-0'
      }`
    : 'h-11 shrink-0 bg-sidebar border-b border-border px-4 flex items-center justify-between gap-3 app-drag';

  const winBtnBase = isStudyMode
    ? 'h-8 w-9 flex items-center justify-center rounded-md text-white/75 hover:bg-white/[0.14] hover:text-white transition'
    : 'h-8 w-9 flex items-center justify-center rounded-md text-txt-secondary hover:bg-hover hover:text-txt transition';

  const winCloseBtn = isStudyMode
    ? 'h-8 w-9 flex items-center justify-center rounded-md text-white/75 hover:bg-red-500/90 hover:text-white transition'
    : 'h-8 w-9 flex items-center justify-center rounded-md text-txt-secondary hover:bg-red-500 hover:text-white transition';

  return (
    <div className="relative h-screen w-screen flex bg-app text-txt overflow-hidden">
      {/* Persistent full-bleed backdrop + shared ambient audio engine */}
      <StudyBackdrop />

      {/* Sidebar */}
      <aside className={sidebarClasses}>
        {/* Brand header (draggable) */}
        <div
          className={`h-11 px-3 flex items-center justify-between border-b app-drag ${
            isStudyMode ? 'border-white/10' : 'border-border'
          }`}
        >
          <div className={`flex items-center gap-2.5 overflow-hidden ${sidebarCollapsed ? 'mx-auto' : ''}`}>
            <img src="./icon.png" alt="logo" className="w-7 h-7 rounded-lg shrink-0" />
            {!sidebarCollapsed && (
              <div className="leading-tight truncate">
                <div className={`text-[14px] font-bold tracking-tight ${isStudyMode ? 'text-white' : 'text-txt'}`}>
                  DeskSill
                </div>
              </div>
            )}
          </div>
          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={toggleSidebar}
              title="收起侧边栏"
              className={`app-no-drag p-1.5 rounded-lg transition ${
                isStudyMode
                  ? 'text-white/65 hover:text-white hover:bg-white/[0.12]'
                  : 'text-txt-muted hover:text-txt hover:bg-hover'
              }`}
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          )}
        </div>

        <nav className="flex-1 overflow-y-auto px-2.5 py-3">
          {renderGroup('日常执行', coreModules)}
          {renderGroup('知识与创作', knowledgeModules)}
          {activePlugins.length > 0 && (
            <div className="mb-4">
              {!sidebarCollapsed && (
                <div
                  className={`px-3 mb-1.5 text-[11px] font-semibold tracking-wider uppercase ${
                    isStudyMode ? 'text-white/55' : 'text-txt-muted'
                  }`}
                >
                  扩展插件
                </div>
              )}
              <div className="space-y-0.5">
                {activePlugins.map((p) => {
                  const id = `plugin:${p.manifest.id}` as const;
                  const active = activeModule === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setActiveModule(id)}
                      title={sidebarCollapsed ? p.manifest.name : p.manifest.description}
                      className={`relative w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition-all duration-150 ${
                        isStudyMode
                          ? active
                            ? 'bg-white/[0.18] text-white shadow-sm'
                            : 'text-white/75 hover:bg-white/10 hover:text-white'
                          : active
                            ? 'bg-primary-soft text-primary shadow-sm'
                            : 'text-txt-secondary hover:bg-hover hover:text-txt'
                      } ${sidebarCollapsed ? 'justify-center px-0' : ''}`}
                    >
                      {active && !sidebarCollapsed && (
                        <span
                          className={`absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-4 rounded-r-full ${
                            isStudyMode ? 'bg-white' : 'bg-primary'
                          }`}
                        />
                      )}
                      <span className="text-base leading-none shrink-0">{p.manifest.icon || '🧩'}</span>
                      {!sidebarCollapsed && <span className="truncate flex-1 text-left">{p.manifest.name}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </nav>

        <div className={`px-2.5 pb-3 pt-2 border-t ${isStudyMode ? 'border-white/10' : 'border-border'}`}>
          {renderGroup('系统', systemModules)}
          {sidebarCollapsed && (
            <button
              type="button"
              onClick={toggleSidebar}
              title="展开侧边栏"
              className={`w-full flex items-center justify-center p-2 rounded-xl transition ${
                isStudyMode
                  ? 'text-white/70 hover:bg-white/[0.12] hover:text-white'
                  : 'text-txt-muted hover:bg-hover hover:text-txt'
              }`}
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
          )}
        </div>
      </aside>

      {/* Main Column */}
      <div className="relative z-10 flex-1 min-w-0 flex flex-col overflow-hidden">
        {/* Top bar (custom HTML window controls replace native titleBarOverlay) */}
        <header className={headerClasses}>
          <div className="flex items-center gap-2 min-w-0">
            <h1 className={`text-sm font-semibold whitespace-nowrap truncate ${isStudyMode ? 'text-white' : 'text-txt'}`}>
              {currentMeta.label}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0 app-no-drag">
            {/* Search pill */}
            <button
              type="button"
              onClick={() => setCommandPaletteOpen(true)}
              className={`flex items-center gap-2 h-7 px-2.5 rounded-lg border text-xs whitespace-nowrap shrink-0 transition ${
                isStudyMode
                  ? 'bg-white/10 hover:bg-white/[0.18] border-white/15 text-white/85'
                  : 'bg-elevated hover:bg-hover border-border text-txt-secondary'
              }`}
            >
              <Search className={`w-3.5 h-3.5 shrink-0 ${isStudyMode ? 'text-white/70' : 'text-txt-muted'}`} />
              <span className="hidden sm:inline whitespace-nowrap">全局搜索…</span>
              <kbd
                className={`text-[10px] px-1 py-0.5 rounded border font-mono whitespace-nowrap shrink-0 ${
                  isStudyMode
                    ? 'bg-black/25 border-white/15 text-white/75'
                    : 'bg-card border-border text-txt-muted'
                }`}
              >
                {isMac ? '⌘K' : 'Ctrl+K'}
              </kbd>
            </button>

            {/* Live Pomodoro Pill */}
            {hasPomodoro && (
              <>
                <TopbarPomodoroBadge
                  isStudyMode={isStudyMode}
                  onOpen={() => setActiveModule('pomodoro')}
                />

                {/* Fullscreen immersive focus button */}
                <button
                  type="button"
                  onClick={() => openFocusScreen()}
                  title="进入纯净全屏专注模式"
                  className={`h-7 w-7 flex items-center justify-center rounded-lg border transition ${
                    isStudyMode
                      ? 'bg-white/10 border-white/15 text-white/85 hover:bg-white/[0.22] hover:text-white'
                      : 'border-border bg-card text-txt-secondary hover:bg-primary-soft hover:text-primary hover:border-primary/40'
                  }`}
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>

                {/* Floating mini window toggle */}
                <button
                  type="button"
                  onClick={() => toggleFloatingTimer()}
                  title={floatingTimerOpen ? '隐藏置顶番茄小窗' : '打开置顶番茄小窗'}
                  className={`h-7 w-7 flex items-center justify-center rounded-lg border transition ${
                    isStudyMode
                      ? floatingTimerOpen
                        ? 'bg-white/25 text-white border-white/35'
                        : 'bg-white/10 border-white/15 text-white/85 hover:bg-white/20'
                      : floatingTimerOpen
                        ? 'bg-primary-soft text-primary border-primary/30'
                        : 'bg-card text-txt-secondary border-border hover:bg-hover'
                  }`}
                >
                  <PictureInPicture2 className="w-3.5 h-3.5" />
                </button>
              </>
            )}

            {/* Theme toggle */}
            <button
              type="button"
              onClick={() => setTheme(effectiveTheme === 'dark' ? 'light' : 'dark')}
              title={effectiveTheme === 'dark' ? '切换浅色主题' : '切换深色主题'}
              className={`h-7 w-7 flex items-center justify-center rounded-lg border transition ${
                isStudyMode
                  ? 'bg-white/10 border-white/15 text-white/85 hover:bg-white/20 hover:text-white'
                  : 'border-border bg-card text-txt-secondary hover:bg-hover hover:text-txt'
              }`}
            >
              {effectiveTheme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>

            {/* Custom HTML window controls divider & buttons */}
            <div className={`w-px h-4 mx-0.5 ${isStudyMode ? 'bg-white/[0.18]' : 'bg-border'}`} />
            <div className="flex items-center -mr-1.5" data-window-controls="true">
              <button
                type="button"
                aria-label="最小化"
                title="最小化"
                onClick={() => window.workbenchAPI.system.windowMinimize()}
                className={winBtnBase}
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label={windowMaximized ? '还原窗口' : '最大化'}
                title={windowMaximized ? '还原窗口' : '最大化'}
                onClick={() => window.workbenchAPI.system.windowToggleMaximize()}
                className={winBtnBase}
              >
                {windowMaximized ? (
                  <Copy className="w-3 h-3 rotate-90" />
                ) : (
                  <Square className="w-3 h-3" />
                )}
              </button>
              <button
                type="button"
                aria-label="关闭"
                title="关闭"
                onClick={() => window.workbenchAPI.system.windowClose()}
                className={winCloseBtn}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </header>

        {/* Active Module Content */}
        <main
          className={`flex-1 min-h-0 overflow-hidden ${
            isStudyMode ? 'bg-transparent' : 'bg-app'
          }`}
        >
          {children}
        </main>
      </div>
    </div>
  );
};
