import React, { Component, Suspense, lazy, useEffect, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import { ToastContainer } from './components/common/Toast';
import { AppShell } from './components/layout/AppShell';
import { DashboardView } from './modules/dashboard/DashboardView';
import { useAppStore } from './store/useAppStore';
import { usePomodoroStore } from './store/usePomodoroStore';

const CheckinView = lazy(() =>
  import('./modules/checkin/CheckinView').then((m) => ({ default: m.CheckinView }))
);
const FlowchartView = lazy(() =>
  import('./modules/flowchart/FlowchartView').then((m) => ({ default: m.FlowchartView }))
);
const MindMapView = lazy(() =>
  import('./modules/mindmap/MindMapView').then((m) => ({ default: m.MindMapView }))
);
const NotesView = lazy(() =>
  import('./modules/notes/NotesView').then((m) => ({ default: m.NotesView }))
);
const PluginCenterView = lazy(() =>
  import('./modules/plugins/PluginCenterView').then((m) => ({ default: m.PluginCenterView }))
);
const PluginHostView = lazy(() =>
  import('./modules/plugins/PluginHostView').then((m) => ({ default: m.PluginHostView }))
);
const PomodoroView = lazy(() =>
  import('./modules/pomodoro/PomodoroView').then((m) => ({ default: m.PomodoroView }))
);
const SettingsView = lazy(() =>
  import('./modules/settings/SettingsView').then((m) => ({ default: m.SettingsView }))
);
const TodosView = lazy(() =>
  import('./modules/todos/TodosView').then((m) => ({ default: m.TodosView }))
);
const CommandPalette = lazy(() =>
  import('./components/layout/CommandPalette').then((m) => ({ default: m.CommandPalette }))
);
const UpdateModal = lazy(() =>
  import('./components/common/UpdateModal').then((m) => ({ default: m.UpdateModal }))
);
const FloatingTimerWindow = lazy(() =>
  import('./windows/FloatingTimerWindow').then((m) => ({ default: m.FloatingTimerWindow }))
);

const ViewFallback: React.FC = () => (
  <div className="h-full w-full flex items-center justify-center text-xs text-txt-muted">
    加载中…
  </div>
);

interface ViewErrorBoundaryProps {
  resetKey: string;
  onBackHome: () => void;
  children: ReactNode;
}

interface ViewErrorBoundaryState {
  error: Error | null;
}

class ViewErrorBoundary extends Component<ViewErrorBoundaryProps, ViewErrorBoundaryState> {
  state: ViewErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ViewErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[DeskSill] View render error:', error, info);
  }

  componentDidUpdate(prevProps: ViewErrorBoundaryProps) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: null });
    }
  }

  render() {
    if (this.state.error) {
      return (
        <div className="h-full w-full flex items-center justify-center p-6">
          <div className="wb-card max-w-md w-full p-6 text-center space-y-3">
            <AlertTriangle className="w-8 h-8 mx-auto text-amber-500" />
            <div className="text-sm font-semibold text-txt">当前页面加载异常</div>
            <div className="text-xs text-txt-muted break-words line-clamp-3">
              {this.state.error.message || '未知渲染错误'}
            </div>
            <div className="flex justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => this.setState({ error: null })}
                className="wb-btn-primary text-xs py-1.5 px-3.5"
              >
                重试
              </button>
              <button
                type="button"
                onClick={() => {
                  this.setState({ error: null });
                  this.props.onBackHome();
                }}
                className="wb-btn-outline text-xs py-1.5 px-3.5"
              >
                返回首页
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const MainWorkbench: React.FC = () => {
  const initialized = useAppStore((s) => s.initialized);
  const init = useAppStore((s) => s.init);
  const activeModule = useAppStore((s) => s.activeModule);
  const setActiveModule = useAppStore((s) => s.setActiveModule);
  const config = useAppStore((s) => s.config);
  const isImmersive = useAppStore((s) => s.isImmersive);
  const closeFocusScreen = useAppStore((s) => s.closeFocusScreen);
  const setCommandPaletteOpen = useAppStore((s) => s.setCommandPaletteOpen);
  const commandPaletteOpen = useAppStore((s) => s.commandPaletteOpen);
  const updateModalOpen = useAppStore((s) => s.updateModalOpen);

  const syncPomoSettings = usePomodoroStore((s) => s.syncSettings);
  const pomoToggle = usePomodoroStore((s) => s.toggle);
  const pomoReset = usePomodoroStore((s) => s.reset);
  const pomoSkip = usePomodoroStore((s) => s.skip);
  const pomoBroadcast = usePomodoroStore((s) => s.broadcastState);

  useEffect(() => {
    init();
  }, [init]);

  // Idle-prefetch PomodoroView chunk so the first click into Focus Mode has zero JS load delay
  useEffect(() => {
    if (!initialized) return;
    let cancelled = false;
    const prefetch = () => {
      if (!cancelled) {
        import('./modules/pomodoro/PomodoroView').catch(() => {});
      }
    };
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === 'function') {
      const id = w.requestIdleCallback(prefetch, { timeout: 1500 });
      return () => {
        cancelled = true;
        w.cancelIdleCallback?.(id);
      };
    }
    const timer = window.setTimeout(prefetch, 1200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [initialized]);

  useEffect(() => {
    if (config?.pomodoro) {
      syncPomoSettings(config.pomodoro);
    }
  }, [config?.pomodoro, syncPomoSettings]);

  // Listen to commands from floating timer window or system tray
  useEffect(() => {
    const unsubCmd = window.workbenchAPI.system.onPomodoroCommand((cmd) => {
      if (cmd.action === 'toggle') pomoToggle();
      else if (cmd.action === 'reset') pomoReset();
      else if (cmd.action === 'skip') pomoSkip();
    });
    const unsubTray = window.workbenchAPI.system.onTrayAction((action) => {
      if (action === 'checkin') setActiveModule('checkin');
    });
    pomoBroadcast();
    return () => {
      unsubCmd();
      unsubTray();
    };
  }, [pomoToggle, pomoReset, pomoSkip, pomoBroadcast, setActiveModule]);

  // Global keyboard shortcuts (dynamic based on enabled modules & plugins)
  const plugins = useAppStore((s) => s.plugins);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isImmersive) {
        if (e.key === 'Escape') {
          e.preventDefault();
          closeFocusScreen();
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen(!commandPaletteOpen);
        return;
      }
      if (e.altKey && !e.ctrlKey && !e.metaKey && /^[1-9]$/.test(e.key)) {
        const idx = Number(e.key) - 1;
        const dynamicOrder: Array<typeof activeModule> = [
          'dashboard',
          ...(config?.enabledModules || []),
          ...plugins.filter((p) => p.enabled && !p.error).map((p) => `plugin:${p.manifest.id}` as const),
        ];
        if (dynamicOrder[idx]) {
          e.preventDefault();
          setActiveModule(dynamicOrder[idx]);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    isImmersive,
    closeFocusScreen,
    commandPaletteOpen,
    setCommandPaletteOpen,
    setActiveModule,
    config?.enabledModules,
    plugins,
  ]);

  if (!initialized) {
    return (
      <div className="h-screen w-screen flex flex-col items-center justify-center bg-app text-txt gap-3">
        <img src="./icon.png" alt="logo" className="w-12 h-12 rounded-2xl shadow-card" />
        <div className="text-sm text-txt-muted">正在初始化 DeskSill…</div>
      </div>
    );
  }

  const renderView = () => {
    if (activeModule.startsWith('plugin:')) {
      return <PluginHostView pluginId={activeModule.slice('plugin:'.length)} />;
    }
    switch (activeModule) {
      case 'dashboard':
        return <DashboardView />;
      case 'checkin':
        return <CheckinView />;
      case 'pomodoro':
        return <PomodoroView />;
      case 'todos':
        return <TodosView />;
      case 'notes':
        return <NotesView />;
      case 'mindmap':
        return <MindMapView />;
      case 'flowchart':
        return <FlowchartView />;
      case 'plugins':
        return <PluginCenterView />;
      case 'settings':
        return <SettingsView />;
      default:
        return <DashboardView />;
    }
  };

  return (
    <AppShell>
      <ViewErrorBoundary
        resetKey={activeModule}
        onBackHome={() => setActiveModule('dashboard')}
      >
        <Suspense fallback={<ViewFallback />}>{renderView()}</Suspense>
      </ViewErrorBoundary>
      {commandPaletteOpen && (
        <Suspense fallback={null}>
          <CommandPalette />
        </Suspense>
      )}
      {updateModalOpen && (
        <Suspense fallback={null}>
          <UpdateModal />
        </Suspense>
      )}
      <ToastContainer />
    </AppShell>
  );
};

export const App: React.FC = () => {
  const hash = window.location.hash;
  if (hash.startsWith('#/floating-timer')) {
    return (
      <Suspense fallback={<ViewFallback />}>
        <FloatingTimerWindow />
      </Suspense>
    );
  }
  return <MainWorkbench />;
};
