import React, { useEffect } from 'react';
import { ToastContainer } from './components/common/Toast';
import { UpdateModal } from './components/common/UpdateModal';
import { AppShell } from './components/layout/AppShell';
import { CommandPalette } from './components/layout/CommandPalette';
import { CheckinView } from './modules/checkin/CheckinView';
import { DashboardView } from './modules/dashboard/DashboardView';
import { FlowchartView } from './modules/flowchart/FlowchartView';
import { MindMapView } from './modules/mindmap/MindMapView';
import { NotesView } from './modules/notes/NotesView';
import { PluginCenterView } from './modules/plugins/PluginCenterView';
import { PluginHostView } from './modules/plugins/PluginHostView';
import { PomodoroView } from './modules/pomodoro/PomodoroView';
import { SettingsView } from './modules/settings/SettingsView';
import { TodosView } from './modules/todos/TodosView';
import { useAppStore } from './store/useAppStore';
import { usePomodoroStore } from './store/usePomodoroStore';
import { FloatingTimerWindow } from './windows/FloatingTimerWindow';

const MainWorkbench: React.FC = () => {
  const initialized = useAppStore((s) => s.initialized);
  const init = useAppStore((s) => s.init);
  const activeModule = useAppStore((s) => s.activeModule);
  const setActiveModule = useAppStore((s) => s.setActiveModule);
  const config = useAppStore((s) => s.config);
  const setCommandPaletteOpen = useAppStore((s) => s.setCommandPaletteOpen);
  const commandPaletteOpen = useAppStore((s) => s.commandPaletteOpen);

  const syncPomoSettings = usePomodoroStore((s) => s.syncSettings);
  const pomoToggle = usePomodoroStore((s) => s.toggle);
  const pomoReset = usePomodoroStore((s) => s.reset);
  const pomoSkip = usePomodoroStore((s) => s.skip);
  const pomoBroadcast = usePomodoroStore((s) => s.broadcastState);

  useEffect(() => {
    init();
  }, [init]);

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
  }, [commandPaletteOpen, setCommandPaletteOpen, setActiveModule, config?.enabledModules, plugins]);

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
      {renderView()}
      <CommandPalette />
      <UpdateModal />
      <ToastContainer />
    </AppShell>
  );
};

export const App: React.FC = () => {
  const hash = window.location.hash;
  if (hash.startsWith('#/floating-timer')) {
    return <FloatingTimerWindow />;
  }
  return <MainWorkbench />;
};
