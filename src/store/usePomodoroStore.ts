import { create } from 'zustand';
import { playChime } from '../core/sound';
import type { PomodoroLiveState, PomodoroMode, PomodoroSettings } from '../types/workbench';
import { useAppStore } from './useAppStore';
import { useDataStore } from './useDataStore';

interface PomodoroEngineState extends PomodoroLiveState {
  sessionStartedAt: string | null;
  tickHandle: number | null;
  settings: PomodoroSettings;

  syncSettings: (settings: PomodoroSettings) => void;
  setMode: (mode: PomodoroMode) => void;
  bindTodo: (todoId: number | null, todoTitle?: string) => void;
  setTopic: (topic: string) => void;
  start: () => void;
  pause: () => void;
  toggle: () => void;
  reset: () => void;
  finishEarlyAndSave: () => Promise<void>;
  skip: () => void;
  startForTodo: (todoId: number, title: string) => void;
  broadcastState: () => void;
}

const DEFAULT_SETTINGS: PomodoroSettings = {
  focusMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  longBreakInterval: 4,
  autoStartBreak: false,
  autoStartFocus: false,
  soundEnabled: true,
  notificationEnabled: true,
};

function safeClamp(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function modeSeconds(mode: PomodoroMode, s: PomodoroSettings): number {
  if (mode === 'focus') return safeClamp(s.focusMinutes, 1, 180, 25) * 60;
  if (mode === 'short_break') return safeClamp(s.shortBreakMinutes, 1, 60, 5) * 60;
  if (mode === 'long_break') return safeClamp(s.longBreakMinutes, 1, 90, 15) * 60;
  return 0;
}

export const usePomodoroStore = create<PomodoroEngineState>((set, get) => {
  const pushLive = () => {
    const s = get();
    const payload: PomodoroLiveState = {
      mode: s.mode,
      status: s.status,
      remainingSeconds: s.remainingSeconds,
      elapsedSeconds: s.elapsedSeconds,
      totalSeconds: s.totalSeconds,
      completedCycles: s.completedCycles,
      boundTodoId: s.boundTodoId,
      boundTodoTitle: s.boundTodoTitle,
      topic: s.topic,
    };
    window.workbenchAPI?.system.syncPomodoroState(payload);
  };

  const clearTick = () => {
    const h = get().tickHandle;
    if (h !== null) {
      window.clearInterval(h);
      set({ tickHandle: null });
    }
  };

  const releaseAutoDnd = () => {
    const appState = useAppStore.getState();
    if (appState.dndAutoActivated && appState.dndStatus.enabled) {
      appState.setDndEnabled(false, { auto: true, silent: true }).catch(() => {});
    }
  };

  const handleComplete = async () => {
    clearTick();
    const s = get();
    const endedAt = new Date().toISOString();
    const startedAt = s.sessionStartedAt || endedAt;
    const duration = s.mode === 'stopwatch' ? s.elapsedSeconds : s.totalSeconds;

    set({ status: 'idle', sessionStartedAt: null });
    releaseAutoDnd();

    if (duration >= 10) {
      try {
        await window.workbenchAPI.pomodoro.recordSession({
          todo_id: s.mode === 'focus' || s.mode === 'stopwatch' ? s.boundTodoId : null,
          topic: s.boundTodoTitle || s.topic || '自由专注',
          mode: s.mode,
          duration_seconds: duration,
          started_at: startedAt,
          ended_at: endedAt,
          completed: true,
        });
        useDataStore.getState().bumpPomodoro();
        useDataStore.getState().bumpTodos();
        useDataStore.getState().bumpCheckin();
      } catch (err) {
        console.error('Failed to save pomodoro session:', err);
      }
    }

    if (s.settings.soundEnabled) {
      playChime(s.mode === 'focus' ? 'complete' : 'break');
    }

    const title = s.mode === 'focus' ? '专注时间结束！' : '休息结束，准备出发';
    const body =
      s.mode === 'focus'
        ? `已完成「${s.boundTodoTitle || s.topic || '自由专注'}」(${Math.round(duration / 60)} 分钟)`
        : '可以开始下一轮专注番茄钟了';

    if (s.settings.notificationEnabled) {
      window.workbenchAPI?.system.notify(title, body);
    }
    useAppStore.getState().pushToast(title, 'success');

    // Transition to next mode
    if (s.mode === 'focus') {
      const nextCycles = s.completedCycles + 1;
      const interval = safeClamp(s.settings.longBreakInterval, 2, 10, 4);
      const nextMode: PomodoroMode =
        nextCycles % interval === 0 ? 'long_break' : 'short_break';
      const nextTotal = modeSeconds(nextMode, s.settings);
      set({
        completedCycles: nextCycles,
        mode: nextMode,
        totalSeconds: nextTotal,
        remainingSeconds: nextTotal,
        elapsedSeconds: 0,
      });
      pushLive();
      if (s.settings.autoStartBreak) get().start();
    } else if (s.mode === 'short_break' || s.mode === 'long_break') {
      const nextTotal = modeSeconds('focus', s.settings);
      set({
        mode: 'focus',
        totalSeconds: nextTotal,
        remainingSeconds: nextTotal,
        elapsedSeconds: 0,
      });
      pushLive();
      if (s.settings.autoStartFocus) get().start();
    } else {
      set({ elapsedSeconds: 0 });
      pushLive();
    }
  };

  return {
    mode: 'focus',
    status: 'idle',
    remainingSeconds: DEFAULT_SETTINGS.focusMinutes * 60,
    elapsedSeconds: 0,
    totalSeconds: DEFAULT_SETTINGS.focusMinutes * 60,
    completedCycles: 0,
    boundTodoId: null,
    boundTodoTitle: '',
    topic: '自由专注',
    sessionStartedAt: null,
    tickHandle: null,
    settings: DEFAULT_SETTINGS,

    syncSettings: (settings) => {
      const cur = get();
      set({ settings });
      if (cur.status === 'idle') {
        const secs = modeSeconds(cur.mode, settings);
        set({ totalSeconds: secs, remainingSeconds: secs, elapsedSeconds: 0 });
        pushLive();
      }
    },

    setMode: (mode) => {
      clearTick();
      const s = get();
      if (mode !== 'focus' && mode !== 'stopwatch') {
        releaseAutoDnd();
      }
      const total = modeSeconds(mode, s.settings);
      set({
        mode,
        status: 'idle',
        totalSeconds: total,
        remainingSeconds: total,
        elapsedSeconds: 0,
        sessionStartedAt: null,
      });
      pushLive();
    },

    bindTodo: (todoId, todoTitle = '') => {
      set({
        boundTodoId: todoId,
        boundTodoTitle: todoTitle,
        topic: todoTitle || get().topic || '自由专注',
      });
      pushLive();
    },

    setTopic: (topic) => {
      set({ topic });
      pushLive();
    },

    start: () => {
      const cur = get();
      if (cur.status === 'running') return;
      clearTick();
      const wasIdle = cur.status === 'idle';
      const startedAt = cur.sessionStartedAt || new Date().toISOString();
      set({ status: 'running', sessionStartedAt: startedAt });
      pushLive();

      if (wasIdle && (cur.mode === 'focus' || cur.mode === 'stopwatch')) {
        const appState = useAppStore.getState();
        const autoEnter = appState.config?.focusScreen?.autoEnterOnFocus;
        if (autoEnter) {
          appState.openFocusScreen().catch(() => {});
        }
        const autoDnd = appState.config?.focusScreen?.dndAutoOnFocus;
        if (autoDnd && !appState.dndStatus.enabled) {
          appState.setDndEnabled(true, { auto: true }).catch(() => {});
        }
      }

      const handle = window.setInterval(() => {
        const state = get();
        if (state.status !== 'running') {
          clearTick();
          return;
        }
        if (state.mode === 'stopwatch') {
          set({ elapsedSeconds: state.elapsedSeconds + 1 });
          pushLive();
        } else {
          if (state.remainingSeconds <= 1) {
            set({ remainingSeconds: 0, elapsedSeconds: state.totalSeconds });
            handleComplete();
          } else {
            set({
              remainingSeconds: state.remainingSeconds - 1,
              elapsedSeconds: state.elapsedSeconds + 1,
            });
            pushLive();
          }
        }
      }, 1000);
      set({ tickHandle: handle });
    },

    pause: () => {
      clearTick();
      set({ status: 'paused' });
      pushLive();
    },

    toggle: () => {
      if (get().status === 'running') get().pause();
      else get().start();
    },

    reset: () => {
      clearTick();
      releaseAutoDnd();
      const s = get();
      const total = modeSeconds(s.mode, s.settings);
      set({
        status: 'idle',
        totalSeconds: total,
        remainingSeconds: total,
        elapsedSeconds: 0,
        sessionStartedAt: null,
      });
      pushLive();
    },

    finishEarlyAndSave: async () => {
      const s = get();
      if (s.elapsedSeconds < 60 && s.mode !== 'stopwatch') {
        useAppStore.getState().pushToast('专注不足 1 分钟，未计入统计', 'info');
        get().reset();
        return;
      }
      clearTick();
      const endedAt = new Date().toISOString();
      const startedAt = s.sessionStartedAt || endedAt;
      const duration = Math.max(1, s.elapsedSeconds);
      try {
        await window.workbenchAPI.pomodoro.recordSession({
          todo_id: s.mode === 'focus' || s.mode === 'stopwatch' ? s.boundTodoId : null,
          topic: s.boundTodoTitle || s.topic || '自由专注',
          mode: s.mode,
          duration_seconds: duration,
          started_at: startedAt,
          ended_at: endedAt,
          completed: true,
        });
        useDataStore.getState().bumpPomodoro();
        useDataStore.getState().bumpTodos();
        useDataStore.getState().bumpCheckin();
        useAppStore.getState().pushToast(`已保存 ${Math.max(1, Math.round(duration / 60))} 分钟专注记录`, 'success');
      } catch (err) {
        console.error(err);
      }
      get().reset();
    },

    skip: () => {
      clearTick();
      releaseAutoDnd();
      const s = get();
      const nextMode: PomodoroMode = s.mode === 'focus' ? 'short_break' : 'focus';
      const total = modeSeconds(nextMode, s.settings);
      set({
        mode: nextMode,
        status: 'idle',
        totalSeconds: total,
        remainingSeconds: total,
        elapsedSeconds: 0,
        sessionStartedAt: null,
      });
      pushLive();
    },

    startForTodo: (todoId, title) => {
      clearTick();
      const s = get();
      const total = modeSeconds('focus', s.settings);
      set({
        mode: 'focus',
        boundTodoId: todoId,
        boundTodoTitle: title,
        topic: title,
        totalSeconds: total,
        remainingSeconds: total,
        elapsedSeconds: 0,
        sessionStartedAt: null,
        status: 'idle',
      });
      get().start();
      useAppStore.getState().setActiveModule('pomodoro');
    },

    broadcastState: () => pushLive(),
  };
});
