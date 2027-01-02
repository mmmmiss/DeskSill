import { create } from 'zustand';
import { playChime } from '../core/sound';
import type { PomodoroLiveState, PomodoroMode, PomodoroSettings } from '../types/workbench';
import { useAppStore } from './useAppStore';
import { useDataStore } from './useDataStore';

interface PomodoroEngineState extends PomodoroLiveState {
  sessionStartedAt: string | null;
  tickHandle: number | null;
  isSaving: boolean;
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
  if (mode === 'long_break') return safeClamp(s.longBreakMinutes, 1, 60, 15) * 60;
  return 0;
}

export const usePomodoroStore = create<PomodoroEngineState>((set, get) => {
  let phaseStartedAtMs: number | null = null;
  let baseElapsedMs = 0;
  let targetEndAtMs: number | null = null;
  let visibilityCleanup: (() => void) | null = null;
  let savingLock = false;
  let sessionEpoch = 0;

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
    if (visibilityCleanup) {
      visibilityCleanup();
      visibilityCleanup = null;
    }
  };

  const resetWallClock = () => {
    phaseStartedAtMs = null;
    baseElapsedMs = 0;
    targetEndAtMs = null;
  };

  const releaseAutoDnd = () => {
    const appState = useAppStore.getState();
    if (appState.dndAutoActivated && appState.dndStatus.enabled) {
      appState.setDndEnabled(false, { auto: true, silent: true }).catch(() => {});
    }
  };

  const handleComplete = async () => {
    if (savingLock) return;
    savingLock = true;
    const epoch = ++sessionEpoch;
    clearTick();
    resetWallClock();

    const s = get();
    const endedAt = new Date().toISOString();
    const startedAt = s.sessionStartedAt || endedAt;
    const duration = s.mode === 'stopwatch' ? s.elapsedSeconds : s.totalSeconds;

    set({ status: 'idle', sessionStartedAt: null, isSaving: true });
    releaseAutoDnd();

    try {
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
          ? `已完成「${s.boundTodoTitle || s.topic || '自由专注'}」 · ${Math.round(duration / 60)} 分钟`
          : '可以开始下一轮专注番茄钟了';

      if (s.settings.notificationEnabled) {
        window.workbenchAPI?.system.notify(title, body);
      }
      useAppStore.getState().pushToast(title, 'success');

      // Abort transition if user manually reset/skipped/changed mode/started during await
      if (epoch !== sessionEpoch) return;

      const latestSettings = get().settings;
      if (s.mode === 'focus') {
        const nextCycles = s.completedCycles + 1;
        const interval = safeClamp(latestSettings.longBreakInterval, 2, 10, 4);
        const nextMode: PomodoroMode =
          nextCycles % interval === 0 ? 'long_break' : 'short_break';
        const nextTotal = modeSeconds(nextMode, latestSettings);
        set({
          completedCycles: nextCycles,
          mode: nextMode,
          totalSeconds: nextTotal,
          remainingSeconds: nextTotal,
          elapsedSeconds: 0,
        });
        pushLive();
        if (latestSettings.autoStartBreak) {
          savingLock = false;
          set({ isSaving: false });
          get().start();
          return;
        }
      } else if (s.mode === 'short_break' || s.mode === 'long_break') {
        const nextTotal = modeSeconds('focus', latestSettings);
        set({
          mode: 'focus',
          totalSeconds: nextTotal,
          remainingSeconds: nextTotal,
          elapsedSeconds: 0,
        });
        pushLive();
        if (latestSettings.autoStartFocus) {
          savingLock = false;
          set({ isSaving: false });
          get().start();
          return;
        }
      } else {
        set({ elapsedSeconds: 0 });
        pushLive();
      }
    } finally {
      savingLock = false;
      set({ isSaving: false });
    }
  };

  const syncWallClockTick = () => {
    const state = get();
    if (state.status !== 'running' || phaseStartedAtMs === null) {
      clearTick();
      return;
    }
    const now = Date.now();
    if (state.mode === 'stopwatch') {
      const nextElapsed = Math.max(0, Math.floor((baseElapsedMs + (now - phaseStartedAtMs)) / 1000));
      if (nextElapsed !== state.elapsedSeconds) {
        set({ elapsedSeconds: nextElapsed });
        pushLive();
      }
      return;
    }

    const remainingMs =
      targetEndAtMs !== null
        ? Math.max(0, targetEndAtMs - now)
        : Math.max(0, state.totalSeconds * 1000 - (baseElapsedMs + (now - phaseStartedAtMs)));

    if (remainingMs <= 0) {
      set({ remainingSeconds: 0, elapsedSeconds: state.totalSeconds });
      pushLive();
      void handleComplete();
      return;
    }

    const nextRemaining = Math.min(state.totalSeconds, Math.ceil(remainingMs / 1000));
    const nextElapsed = Math.min(state.totalSeconds, Math.max(0, state.totalSeconds - nextRemaining));
    if (nextRemaining !== state.remainingSeconds || nextElapsed !== state.elapsedSeconds) {
      set({ remainingSeconds: nextRemaining, elapsedSeconds: nextElapsed });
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
    isSaving: false,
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
      sessionEpoch++;
      clearTick();
      resetWallClock();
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
      const prev = get();
      if (todoId === null) {
        const shouldResetTopic = Boolean(prev.boundTodoTitle) && prev.topic === prev.boundTodoTitle;
        set({
          boundTodoId: null,
          boundTodoTitle: '',
          topic: shouldResetTopic ? '自由专注' : prev.topic || '自由专注',
        });
      } else {
        set({
          boundTodoId: todoId,
          boundTodoTitle: todoTitle,
          topic: todoTitle || prev.topic || '自由专注',
        });
      }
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
      if (wasIdle) {
        sessionEpoch++;
        baseElapsedMs = 0;
      }

      const now = Date.now();
      let nextTotal = cur.totalSeconds;
      let nextRemaining = cur.remainingSeconds;
      let nextElapsed = cur.elapsedSeconds;

      if (wasIdle && cur.mode !== 'stopwatch' && nextRemaining <= 0) {
        nextTotal = modeSeconds(cur.mode, cur.settings);
        nextRemaining = nextTotal;
        nextElapsed = 0;
      }

      phaseStartedAtMs = now;
      targetEndAtMs =
        cur.mode === 'stopwatch'
          ? null
          : now + Math.max(0, nextTotal * 1000 - baseElapsedMs);

      const startedAt = cur.sessionStartedAt || new Date(now).toISOString();
      set({
        status: 'running',
        sessionStartedAt: startedAt,
        totalSeconds: nextTotal,
        remainingSeconds: nextRemaining,
        elapsedSeconds: nextElapsed,
      });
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

      if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
        const onVisibility = () => {
          if (document.visibilityState === 'visible') {
            syncWallClockTick();
          }
        };
        document.addEventListener('visibilitychange', onVisibility);
        visibilityCleanup = () => document.removeEventListener('visibilitychange', onVisibility);
      }

      const handle = window.setInterval(syncWallClockTick, 250);
      set({ tickHandle: handle });
    },

    pause: () => {
      const cur = get();
      if (cur.status !== 'running') return;
      if (phaseStartedAtMs !== null) {
        baseElapsedMs += Math.max(0, Date.now() - phaseStartedAtMs);
        phaseStartedAtMs = null;
        targetEndAtMs = null;
        if (cur.mode === 'stopwatch') {
          set({ elapsedSeconds: Math.max(0, Math.floor(baseElapsedMs / 1000)) });
        } else {
          const remainingMs = Math.max(0, cur.totalSeconds * 1000 - baseElapsedMs);
          const nextRemaining = Math.min(cur.totalSeconds, Math.ceil(remainingMs / 1000));
          set({
            remainingSeconds: nextRemaining,
            elapsedSeconds: Math.min(cur.totalSeconds, Math.max(0, cur.totalSeconds - nextRemaining)),
          });
        }
      }
      clearTick();
      set({ status: 'paused' });
      pushLive();
    },

    toggle: () => {
      if (get().status === 'running') get().pause();
      else get().start();
    },

    reset: () => {
      sessionEpoch++;
      clearTick();
      resetWallClock();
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
      if (savingLock) return;

      // Flush exact wall-clock elapsed time if currently running
      if (get().status === 'running' && phaseStartedAtMs !== null) {
        const cur = get();
        const totalElapsedMs = baseElapsedMs + Math.max(0, Date.now() - phaseStartedAtMs);
        if (cur.mode === 'stopwatch') {
          set({ elapsedSeconds: Math.max(0, Math.floor(totalElapsedMs / 1000)) });
        } else {
          const remainingMs = Math.max(0, cur.totalSeconds * 1000 - totalElapsedMs);
          const nextRemaining = Math.min(cur.totalSeconds, Math.ceil(remainingMs / 1000));
          set({
            remainingSeconds: nextRemaining,
            elapsedSeconds: Math.min(cur.totalSeconds, Math.max(0, cur.totalSeconds - nextRemaining)),
          });
        }
      }

      const s = get();
      if (s.mode === 'short_break' || s.mode === 'long_break') {
        get().skip();
        return;
      }
      if (s.elapsedSeconds < 60) {
        useAppStore.getState().pushToast('专注不足 1 分钟，未计入统计', 'info');
        get().reset();
        return;
      }

      savingLock = true;
      sessionEpoch++;
      clearTick();
      resetWallClock();
      releaseAutoDnd();

      const endedAt = new Date().toISOString();
      const startedAt = s.sessionStartedAt || endedAt;
      const duration = Math.max(1, s.elapsedSeconds);
      const total = modeSeconds(s.mode, s.settings);

      set({
        status: 'idle',
        totalSeconds: total,
        remainingSeconds: total,
        elapsedSeconds: 0,
        sessionStartedAt: null,
        isSaving: true,
      });
      pushLive();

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
        useAppStore
          .getState()
          .pushToast(`已保存 ${Math.max(1, Math.round(duration / 60))} 分钟专注记录`, 'success');
      } catch (err) {
        console.error(err);
        useAppStore.getState().pushToast('保存专注记录失败', 'error');
      } finally {
        savingLock = false;
        set({ isSaving: false });
      }
    },

    skip: () => {
      sessionEpoch++;
      clearTick();
      resetWallClock();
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
      sessionEpoch++;
      clearTick();
      resetWallClock();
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
