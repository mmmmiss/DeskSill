import React, { useEffect, useState } from 'react';
import { Maximize2, Pause, Play, RotateCcw, X } from 'lucide-react';
import type { PomodoroLiveState } from '../types/workbench';

function fmt(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export const FloatingTimerWindow: React.FC = () => {
  const [state, setState] = useState<PomodoroLiveState>({
    mode: 'focus',
    status: 'idle',
    remainingSeconds: 25 * 60,
    elapsedSeconds: 0,
    totalSeconds: 25 * 60,
    completedCycles: 0,
    boundTodoId: null,
    boundTodoTitle: '',
    topic: '自由专注',
  });

  useEffect(() => {
    const unsub = window.workbenchAPI.system.onPomodoroStateSync((next) => {
      if (next) setState(next);
    });
    return unsub;
  }, []);

  const displaySec = state.mode === 'stopwatch' ? state.elapsedSeconds : state.remainingSeconds;
  const pct =
    state.mode === 'stopwatch'
      ? Math.min(100, (state.elapsedSeconds % 60) * (100 / 60))
      : state.totalSeconds > 0
        ? Math.min(100, ((state.totalSeconds - state.remainingSeconds) / state.totalSeconds) * 100)
        : 0;

  const modeLabel =
    state.mode === 'focus'
      ? '专注中'
      : state.mode === 'stopwatch'
        ? '正计时'
        : state.mode === 'short_break'
          ? '短休息'
          : '长休息';

  const send = (action: 'toggle' | 'reset' | 'focus-main' | 'hide-float') => {
    window.workbenchAPI.system.sendPomodoroCommand({ action });
  };

  return (
    <div className="h-screen w-screen bg-[#141720] text-[#EEF0F6] flex flex-col justify-between p-3 select-none border border-[#2D3348] overflow-hidden">
      {/* Top draggable header */}
      <div className="flex items-center justify-between gap-2 app-drag">
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              state.status === 'running'
                ? state.mode === 'focus' || state.mode === 'stopwatch'
                  ? 'bg-indigo-400 animate-pulse'
                  : 'bg-emerald-400 animate-pulse'
                : 'bg-slate-500'
            }`}
          />
          <span className="text-[11px] font-medium text-slate-300 truncate">
            {modeLabel} · {state.boundTodoTitle || state.topic || '自由专注'}
          </span>
        </div>
        <div className="flex items-center gap-1 app-no-drag shrink-0">
          <button
            type="button"
            onClick={() => send('focus-main')}
            title="回到主窗口"
            className="p-1 rounded hover:bg-white/10 text-slate-400 hover:text-white transition"
          >
            <Maximize2 className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => send('hide-float')}
            title="隐藏小窗"
            className="p-1 rounded hover:bg-white/10 text-slate-400 hover:text-white transition"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Timer + controls */}
      <div className="flex items-center justify-between gap-3">
        <div className="text-[36px] font-bold font-mono tabular-nums leading-none tracking-tight text-white">
          {fmt(displaySec)}
        </div>
        <div className="flex items-center gap-1.5 app-no-drag">
          <button
            type="button"
            onClick={() => send('reset')}
            title="重置"
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-slate-200 transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => send('toggle')}
            title={state.status === 'running' ? '暂停' : '开始'}
            className={`w-9 h-9 rounded-full flex items-center justify-center text-white transition ${
              state.status === 'running'
                ? 'bg-amber-500 hover:bg-amber-400'
                : 'bg-indigo-500 hover:bg-indigo-400'
            }`}
          >
            {state.status === 'running' ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
          </button>
        </div>
      </div>

      {/* Bottom progress bar */}
      <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-500 ${
            state.mode === 'short_break' || state.mode === 'long_break' ? 'bg-emerald-400' : 'bg-indigo-400'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
};
