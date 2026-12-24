import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  Image as ImageIcon,
  Maximize2,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  SkipForward,
  SlidersHorizontal,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useAppStore } from '../../store/useAppStore';
import { useDataStore } from '../../store/useDataStore';
import { usePomodoroStore } from '../../store/usePomodoroStore';
import type {
  FocusHudPosition,
  FocusScreenSettings,
  PomodoroMode,
  PomodoroStats,
  TodoItem,
} from '../../types/workbench';
import { getFocusSceneById, resolveEffectiveSoundUrl } from '../../windows/focusScenes';
import { FocusScenePicker } from './FocusScenePicker';

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

const MODES: Array<{ id: PomodoroMode; label: string }> = [
  { id: 'focus', label: '专注' },
  { id: 'short_break', label: '短休' },
  { id: 'long_break', label: '长休' },
  { id: 'stopwatch', label: '正计时' },
];

const SENSITIVITY_THRESHOLD = {
  high: 28,
  medium: 65,
  low: 140,
};

export const PomodoroView: React.FC = () => {
  const config = useAppStore((s) => s.config);
  const updateConfig = useAppStore((s) => s.updateConfig);
  const sidebarCollapsed = useAppStore((s) => s.sidebarCollapsed);
  const isImmersive = useAppStore((s) => s.isImmersive);
  const toggleFloatingTimer = useAppStore((s) => s.toggleFloatingTimer);
  const floatingTimerOpen = useAppStore((s) => s.floatingTimerOpen);
  const openFocusScreen = useAppStore((s) => s.openFocusScreen);
  const closeFocusScreen = useAppStore((s) => s.closeFocusScreen);
  const scenePickerOpen = useAppStore((s) => s.scenePickerOpen);
  const setScenePickerOpen = useAppStore((s) => s.setScenePickerOpen);
  const ambientPreviewPlaying = useAppStore((s) => s.ambientPreviewPlaying);
  const setAmbientPreviewPlaying = useAppStore((s) => s.setAmbientPreviewPlaying);
  const customWallpapers = useAppStore((s) => s.customWallpapers);
  const customSounds = useAppStore((s) => s.customSounds);
  const pushToast = useAppStore((s) => s.pushToast);

  const pomoVersion = useDataStore((s) => s.pomodoroVersion);
  const todosVersion = useDataStore((s) => s.todosVersion);
  const bumpPomodoro = useDataStore((s) => s.bumpPomodoro);

  const mode = usePomodoroStore((s) => s.mode);
  const status = usePomodoroStore((s) => s.status);
  const remaining = usePomodoroStore((s) => s.remainingSeconds);
  const elapsed = usePomodoroStore((s) => s.elapsedSeconds);
  const total = usePomodoroStore((s) => s.totalSeconds);
  const boundTodoId = usePomodoroStore((s) => s.boundTodoId);
  const boundTodoTitle = usePomodoroStore((s) => s.boundTodoTitle);
  const topic = usePomodoroStore((s) => s.topic);
  const completedCycles = usePomodoroStore((s) => s.completedCycles);
  const setMode = usePomodoroStore((s) => s.setMode);
  const bindTodo = usePomodoroStore((s) => s.bindTodo);
  const setTopic = usePomodoroStore((s) => s.setTopic);
  const toggle = usePomodoroStore((s) => s.toggle);
  const reset = usePomodoroStore((s) => s.reset);
  const skip = usePomodoroStore((s) => s.skip);
  const finishEarlyAndSave = usePomodoroStore((s) => s.finishEarlyAndSave);
  const syncSettings = usePomodoroStore((s) => s.syncSettings);

  const [stats, setStats] = useState<PomodoroStats | null>(null);
  const [todos, setTodos] = useState<TodoItem[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [showVolumePopover, setShowVolumePopover] = useState(false);
  const [showDurationSettings, setShowDurationSettings] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [hideCursor, setHideCursor] = useState(false);
  const [hintFaded, setHintFaded] = useState(false);

  const armedRef = useRef(false);
  const lastPosRef = useRef<{ x: number; y: number } | null>(null);
  const distRef = useRef(0);
  const exitingRef = useRef(false);

  const fsCfg = config?.focusScreen ?? null;
  const hudPosition: FocusHudPosition = fsCfg?.hudPosition || 'bottom-left';
  const showClock = Boolean(fsCfg?.showClock);
  const showCountdown = fsCfg?.showCountdown !== false;
  const showTopic = fsCfg?.showTopic !== false;
  const sensitivityRef = useRef<FocusScreenSettings['mouseExitSensitivity']>('medium');

  useEffect(() => {
    sensitivityRef.current = fsCfg?.mouseExitSensitivity || 'medium';
  }, [fsCfg?.mouseExitSensitivity]);

  const load = useCallback(async () => {
    const [st, td] = await Promise.all([
      window.workbenchAPI.pomodoro.getStats(),
      window.workbenchAPI.todo.list(),
    ]);
    setStats(st);
    setTodos(td.filter((t) => t.status === 'todo'));
  }, []);

  useEffect(() => {
    load();
  }, [load, pomoVersion, todosVersion]);

  // Optional wall clock ticker (only ticks when clock display is enabled & immersive)
  useEffect(() => {
    if (!isImmersive || !showClock) return;
    setNow(new Date());
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, [isImmersive, showClock]);

  // Close drawer & volume popover on entering immersive
  useEffect(() => {
    if (isImmersive) {
      setDrawerOpen(false);
      setShowVolumePopover(false);
      setScenePickerOpen(false);
    }
  }, [isImmersive, setScenePickerOpen]);

  // Immersive mouse-move (with 900ms grace period) & Esc exit handler
  useEffect(() => {
    if (!isImmersive) {
      armedRef.current = false;
      lastPosRef.current = null;
      distRef.current = 0;
      exitingRef.current = false;
      setHideCursor(false);
      setHintFaded(false);
      return;
    }

    exitingRef.current = false;
    armedRef.current = false;
    lastPosRef.current = null;
    distRef.current = 0;
    setHideCursor(false);
    setHintFaded(false);

    const requestExit = () => {
      if (exitingRef.current) return;
      exitingRef.current = true;
      closeFocusScreen();
    };

    const armTimer = window.setTimeout(() => {
      armedRef.current = true;
      setHideCursor(true);
    }, 900);

    const hintTimer = window.setTimeout(() => {
      setHintFaded(true);
    }, 4000);

    const onMouseMove = (e: MouseEvent) => {
      if (!armedRef.current || exitingRef.current) return;
      if (!lastPosRef.current) {
        lastPosRef.current = { x: e.screenX, y: e.screenY };
        return;
      }
      const dx = e.screenX - lastPosRef.current.x;
      const dy = e.screenY - lastPosRef.current.y;
      lastPosRef.current = { x: e.screenX, y: e.screenY };
      distRef.current += Math.hypot(dx, dy);
      const threshold = SENSITIVITY_THRESHOLD[sensitivityRef.current] ?? 65;
      if (distRef.current >= threshold) {
        requestExit();
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        requestExit();
      }
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(armTimer);
      window.clearTimeout(hintTimer);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isImmersive, closeFocusScreen]);

  const activeSceneLabel = useMemo(() => {
    const id = fsCfg?.sceneId || 'study-snow';
    if (id.startsWith('custom:')) {
      return customWallpapers.find((w) => w.id === id)?.name || '自定义壁纸';
    }
    return getFocusSceneById(id).name;
  }, [fsCfg?.sceneId, customWallpapers]);

  const effectiveSoundInfo = useMemo(
    () => resolveEffectiveSoundUrl(fsCfg?.ambientSound, fsCfg?.sceneId, customSounds),
    [fsCfg?.ambientSound, fsCfg?.sceneId, customSounds]
  );

  const displaySec = mode === 'stopwatch' ? elapsed : remaining;
  const progressPct =
    mode === 'stopwatch'
      ? Math.min(100, ((elapsed % 60) / 60) * 100)
      : total > 0
        ? Math.min(100, Math.max(0, ((total - remaining) / total) * 100))
        : 0;

  const modeLabel =
    mode === 'focus'
      ? '深度专注'
      : mode === 'stopwatch'
        ? '正计时'
        : mode === 'short_break'
          ? '短休息'
          : '长休息';

  const statusText =
    status === 'running' ? '进行中' : status === 'paused' ? '已暂停' : '就绪';

  const activeTopicLabel = boundTodoTitle || topic || '自由专注';

  const wallTimeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const wallDateStr = now.toLocaleDateString('zh-CN', {
    month: 'long',
    day: 'numeric',
    weekday: 'short',
  });

  const handleDurationChange = async (
    field: 'focusMinutes' | 'shortBreakMinutes' | 'longBreakMinutes',
    value: number
  ) => {
    if (!config) return;
    const clamped = Math.max(1, Math.min(180, Number(value) || 25));
    const nextPomodoro = { ...config.pomodoro, [field]: clamped };
    await updateConfig({ pomodoro: nextPomodoro });
    syncSettings(nextPomodoro);
    pushToast('已更新专注时长设置', 'success');
  };

  const handleToggleAmbient = () => {
    if (ambientPreviewPlaying) {
      setAmbientPreviewPlaying(false);
      return;
    }
    if (!effectiveSoundInfo.url) {
      pushToast(`当前为「${effectiveSoundInfo.label}」，请在场景设置中选择音效`, 'info');
      return;
    }
    setAmbientPreviewPlaying(true);
  };

  const sidebarOffset = sidebarCollapsed ? 68 : 228;

  // Dynamic positioning of the ultra-light HUD card (respects sidebar offset in study mode)
  const hudStyle: React.CSSProperties = useMemo(() => {
    if (isImmersive) {
      if (hudPosition === 'top-left') return { top: 44, left: 48 };
      if (hudPosition === 'bottom-center') {
        return { bottom: 56, left: '50%', transform: 'translateX(-50%)' };
      }
      return { bottom: 48, left: 48 };
    }
    if (hudPosition === 'top-left') return { top: 112, left: sidebarOffset + 24 };
    if (hudPosition === 'bottom-center') {
      return {
        bottom: 132,
        left: `calc(${sidebarOffset}px + (100% - ${sidebarOffset}px - ${drawerOpen ? 356 : 0}px) / 2)`,
        transform: 'translateX(-50%)',
      };
    }
    return { bottom: 28, left: sidebarOffset + 24 };
  }, [isImmersive, hudPosition, sidebarOffset]);

  return (
    <div
      className={`fixed inset-0 z-20 overflow-hidden select-none text-white ${
        hideCursor ? 'cursor-none' : 'cursor-default'
      }`}
    >
      {/* Top Floating Minimal Glass Capsule Bar (fades out in immersive) */}
      <div
        className={`fixed z-30 flex items-center justify-between gap-2 transition-all duration-[350ms] ease-out ${
          isImmersive ? 'opacity-0 pointer-events-none -translate-y-3' : 'opacity-100 translate-y-0'
        }`}
        style={{
          top: 56,
          left: sidebarOffset + 20,
          right: drawerOpen ? 368 : 20,
        }}
      >
        {/* Left capsules: Scene picker + Ambient sound */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setScenePickerOpen(true)}
            className="wb-glass-pill h-9 px-3.5 rounded-full flex items-center gap-2 text-xs font-medium shadow-lg whitespace-nowrap shrink-0"
            title="切换书房窗景 / 实景视频 / 外观设置"
          >
            <ImageIcon className="w-3.5 h-3.5 text-sky-300 shrink-0" />
            <span>{activeSceneLabel}</span>
          </button>

          <div className="relative flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleToggleAmbient}
              onContextMenu={(e) => {
                e.preventDefault();
                setShowVolumePopover((v) => !v);
              }}
              className={`h-9 px-3 rounded-full flex items-center gap-1.5 text-xs font-medium border backdrop-blur-lg transition shadow-lg whitespace-nowrap shrink-0 ${
                ambientPreviewPlaying
                  ? 'bg-white/[0.24] border-white/35 text-white'
                  : 'bg-black/25 border-white/15 text-white/85 hover:bg-black/[0.38]'
              }`}
              title="点击开启/关闭环境音，右键调节音量"
            >
              {ambientPreviewPlaying ? (
                <Volume2 className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
              ) : (
                <VolumeX className="w-3.5 h-3.5 text-white/65 shrink-0" />
              )}
              <span>{effectiveSoundInfo.label}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowVolumePopover((v) => !v)}
              className="h-9 w-9 inline-flex items-center justify-center rounded-full wb-glass-pill shadow-lg shrink-0"
              title="调节音量"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-white/80" />
            </button>
            {showVolumePopover && fsCfg && (
              <div className="absolute left-0 top-11 w-52 p-3 rounded-2xl wb-glass-panel space-y-2 z-40">
                <div className="flex items-center justify-between text-[11px] text-white/75">
                  <span>环境音量</span>
                  <span className="tabular-nums">{Math.round((fsCfg.ambientVolume ?? 0.45) * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={fsCfg.ambientVolume ?? 0.45}
                  onChange={(e) =>
                    updateConfig({
                      focusScreen: { ...fsCfg, ambientVolume: Number(e.target.value) },
                    })
                  }
                  className="w-full accent-white"
                />
                <button
                  type="button"
                  onClick={() => {
                    setShowVolumePopover(false);
                    setScenePickerOpen(true);
                  }}
                  className="w-full text-center text-[11px] py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white/85 transition"
                >
                  更多音效与场景…
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Center capsule: Mode switcher */}
        <div className="flex items-center gap-0.5 p-1 rounded-full bg-black/[0.26] backdrop-blur-lg border border-white/[0.14] shadow-lg shrink-0">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMode(m.id)}
              className={`px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap transition ${
                mode === m.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-white/80 hover:text-white hover:bg-white/10'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {/* Right capsule: Stats & Todos drawer toggle */}
        <button
          type="button"
          onClick={() => setDrawerOpen((v) => !v)}
          className={`h-9 px-3.5 rounded-full flex items-center gap-1.5 text-xs font-medium border backdrop-blur-lg transition shadow-lg whitespace-nowrap shrink-0 ${
            drawerOpen
              ? 'bg-white text-slate-900 border-white'
              : 'bg-black/25 border-white/15 text-white/90 hover:bg-black/[0.38]'
          }`}
        >
          <BarChart3 className="w-3.5 h-3.5" />
          <span>待办与统计</span>
        </button>
      </div>

      {/* Optional System Clock (strictly OFF by default; only shown when user enables showClock in immersive) */}
      {isImmersive && showClock && (
        <div
          className="fixed z-25 top-10 right-12 text-right pointer-events-none select-none"
          style={{ textShadow: '0 4px 24px rgba(0,0,0,0.45)' }}
        >
          <div className="text-4xl sm:text-5xl font-extralight tracking-wider tabular-nums leading-none text-white/[0.92]">
            {wallTimeStr}
          </div>
          <div className="text-xs tracking-[0.16em] text-white/70 mt-1.5">{wallDateStr}</div>
        </div>
      )}

      {/* Ultra-light Corner Countdown HUD (stays crisp & seamless into immersive!) */}
      {(showCountdown || showTopic || !isImmersive) && (
        <div
          className="fixed z-25 transition-all duration-[400ms] ease-out pointer-events-none"
          style={hudStyle}
        >
          <div
            className={`wb-glass-hud rounded-2xl px-5 py-3.5 min-w-[218px] ${
              isImmersive ? 'backdrop-blur-md bg-black/[0.18] border-white/[0.12]' : 'bg-black/[0.24] border-white/15'
            }`}
          >
            {(showCountdown || !isImmersive) && (
              <>
                <div className="flex items-center justify-between gap-3 text-[11px] tracking-[0.14em] text-white/75 mb-1">
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        status === 'running' ? 'bg-emerald-300 animate-pulse' : 'bg-white/55'
                      }`}
                    />
                    {modeLabel} · {statusText}
                  </span>
                  {!isImmersive && (
                    <span className="text-white/55 tracking-normal">第 {completedCycles + 1} 轮</span>
                  )}
                </div>
                <div
                  className="font-extralight font-mono tabular-nums tracking-tight leading-none text-white"
                  style={{
                    fontSize: isImmersive ? 'clamp(52px, 6.2vw, 72px)' : 'clamp(42px, 4.6vw, 56px)',
                    textShadow: '0 4px 20px rgba(0,0,0,0.35)',
                  }}
                >
                  {formatClock(displaySec)}
                </div>
                <div className="w-full h-[2px] rounded-full bg-white/[0.18] overflow-hidden mt-3">
                  <div
                    className="h-full bg-white/90 rounded-full transition-all duration-700"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </>
            )}

            {(showTopic || !isImmersive) && activeTopicLabel && (
              <div className="mt-2 text-xs text-white/80 max-w-[240px] truncate">
                {activeTopicLabel}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Bottom Center Target Capsule & Compact Control Dock (fades out in immersive) */}
      <div
        className={`fixed z-30 bottom-7 flex flex-col items-center gap-2.5 transition-all duration-[350ms] ease-out ${
          isImmersive ? 'opacity-0 pointer-events-none translate-y-4' : 'opacity-100 translate-y-0'
        }`}
        style={{
          left:
            hudPosition === 'bottom-left'
              ? `calc(${sidebarOffset}px + (100% - ${sidebarOffset}px - ${drawerOpen ? 356 : 0}px) / 2)`
              : `calc(${sidebarOffset}px + (100% - ${sidebarOffset}px - ${drawerOpen ? 356 : 0}px) / 2)`,
          transform: 'translateX(-50%)',
        }}
      >
        {/* Minimal target input pill */}
        <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-black/[0.26] backdrop-blur-lg border border-white/[0.14] shadow-lg">
          <span className="text-[11px] text-white/55 shrink-0">目标</span>
          <input
            value={boundTodoId ? boundTodoTitle : topic}
            onChange={(e) => {
              if (boundTodoId) {
                bindTodo(null, e.target.value);
              }
              setTopic(e.target.value);
            }}
            placeholder="写下此刻专注的一件事…"
            className="bg-transparent border-none outline-none text-xs text-white placeholder:text-white/45 w-48 sm:w-56"
          />
        </div>

        {/* Compact control dock */}
        <div className="flex items-center gap-1.5 px-2 py-1.5 rounded-full bg-black/30 backdrop-blur-xl border border-white/15 shadow-2xl">
          <button
            type="button"
            onClick={reset}
            title="重置计时"
            className="h-9 w-9 rounded-full flex items-center justify-center text-white/75 hover:text-white hover:bg-white/[0.12] transition"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={toggle}
            className="h-9 px-5 rounded-full bg-white text-slate-900 hover:bg-white/[0.92] font-semibold text-xs flex items-center gap-1.5 shadow transition"
          >
            {status === 'running' ? (
              <>
                <Pause className="w-3.5 h-3.5" /> 暂停
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" /> {status === 'paused' ? '继续' : '开始专注'}
              </>
            )}
          </button>

          {mode === 'stopwatch' || elapsed >= 60 ? (
            <button
              type="button"
              onClick={finishEarlyAndSave}
              title="提前结束并记录"
              className="h-9 w-9 rounded-full flex items-center justify-center text-emerald-300 hover:bg-emerald-500/20 transition"
            >
              <CheckCircle2 className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={skip}
              title="跳过当前阶段"
              className="h-9 w-9 rounded-full flex items-center justify-center text-white/75 hover:text-white hover:bg-white/[0.12] transition"
            >
              <SkipForward className="w-4 h-4" />
            </button>
          )}

          <div className="w-px h-5 bg-white/15 mx-0.5" />

          <button
            type="button"
            onClick={() => openFocusScreen()}
            title="纯净全屏（原地隐藏侧边栏与任务栏）"
            className="h-9 px-3 rounded-full flex items-center gap-1.5 text-xs text-white/85 hover:text-white hover:bg-white/[0.12] transition"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">纯净全屏</span>
          </button>

          <button
            type="button"
            onClick={() => toggleFloatingTimer()}
            title={floatingTimerOpen ? '隐藏置顶小窗' : '置顶小窗'}
            className={`h-9 w-9 rounded-full flex items-center justify-center transition ${
              floatingTimerOpen
                ? 'bg-white/[0.22] text-white'
                : 'text-white/75 hover:text-white hover:bg-white/[0.12]'
            }`}
          >
            <PictureInPicture2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setScenePickerOpen(true)}
            title="场景与外观设置"
            className="h-9 w-9 rounded-full flex items-center justify-center text-white/75 hover:text-white hover:bg-white/[0.12] transition"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Right Collapsible Glassmorphic Drawer (Todos, Stats, Logs, Duration Settings) */}
      <aside
        className={`fixed top-14 right-4 bottom-4 z-30 w-[340px] rounded-2xl wb-glass-panel flex flex-col overflow-hidden transition-all duration-300 ease-out ${
          drawerOpen && !isImmersive
            ? 'translate-x-0 opacity-100 pointer-events-auto'
            : 'translate-x-[370px] opacity-0 pointer-events-none'
        }`}
      >
        <div className="shrink-0 px-4 py-3 border-b border-white/10 flex items-center justify-between">
          <div className="text-sm font-semibold text-white">待办与专注统计</div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setShowDurationSettings((v) => !v)}
              title="时长设置"
              className={`p-1.5 rounded-lg transition ${
                showDurationSettings
                  ? 'bg-white/20 text-white'
                  : 'text-white/65 hover:text-white hover:bg-white/10'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              title="收起抽屉"
              className="p-1.5 rounded-lg text-white/65 hover:text-white hover:bg-white/10 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
          {/* Duration Settings */}
          {showDurationSettings && config && (
            <div className="p-3 rounded-xl bg-white/[0.08] border border-white/[0.12] grid grid-cols-3 gap-2">
              <div>
                <label className="text-[10px] text-white/60 block mb-1">专注(分)</label>
                <input
                  type="number"
                  min={1}
                  max={180}
                  defaultValue={config.pomodoro.focusMinutes}
                  onBlur={(e) => handleDurationChange('focusMinutes', Number(e.target.value))}
                  className="w-full rounded-lg bg-black/30 border border-white/15 px-2 py-1 text-xs text-white focus:outline-none focus:border-white/40"
                />
              </div>
              <div>
                <label className="text-[10px] text-white/60 block mb-1">短休(分)</label>
                <input
                  type="number"
                  min={1}
                  max={60}
                  defaultValue={config.pomodoro.shortBreakMinutes}
                  onBlur={(e) => handleDurationChange('shortBreakMinutes', Number(e.target.value))}
                  className="w-full rounded-lg bg-black/30 border border-white/15 px-2 py-1 text-xs text-white focus:outline-none focus:border-white/40"
                />
              </div>
              <div>
                <label className="text-[10px] text-white/60 block mb-1">长休(分)</label>
                <input
                  type="number"
                  min={1}
                  max={90}
                  defaultValue={config.pomodoro.longBreakMinutes}
                  onBlur={(e) => handleDurationChange('longBreakMinutes', Number(e.target.value))}
                  className="w-full rounded-lg bg-black/30 border border-white/15 px-2 py-1 text-xs text-white focus:outline-none focus:border-white/40"
                />
              </div>
            </div>
          )}

          {/* Bind Todo */}
          <div className="space-y-1.5">
            <div className="text-white/70 font-medium">绑定待办任务</div>
            <select
              value={boundTodoId ?? ''}
              onChange={(e) => {
                const id = e.target.value ? Number(e.target.value) : null;
                const found = todos.find((t) => t.id === id);
                bindTodo(id, found?.title || '');
              }}
              className="w-full rounded-xl bg-white/[0.08] border border-white/15 px-2.5 py-2 text-xs text-white focus:outline-none focus:border-white/40"
            >
              <option value="" className="bg-slate-900 text-white">
                自由专注（不绑定任务）
              </option>
              {todos.map((t) => (
                <option key={t.id} value={t.id} className="bg-slate-900 text-white">
                  {t.title}（{t.actual_pomodoros}/{t.estimated_pomodoros} 番茄）
                </option>
              ))}
            </select>
          </div>

          {/* KPI cards */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="p-3 rounded-xl bg-white/[0.08] border border-white/10">
              <div className="text-white/60 text-[11px]">今日专注</div>
              <div className="text-xl font-semibold text-white mt-0.5 tabular-nums">
                {stats?.todayMinutes ?? 0}{' '}
                <span className="text-[11px] font-normal text-white/60">分钟</span>
              </div>
              <div className="text-[10px] text-white/50 mt-0.5">共 {stats?.todayCount ?? 0} 次</div>
            </div>
            <div className="p-3 rounded-xl bg-white/[0.08] border border-white/10">
              <div className="text-white/60 text-[11px]">近 7 天累计</div>
              <div className="text-xl font-semibold text-sky-300 mt-0.5 tabular-nums">
                {stats?.weekMinutes ?? 0}{' '}
                <span className="text-[11px] font-normal text-white/60">分钟</span>
              </div>
              <div className="text-[10px] text-white/50 mt-0.5">总计 {stats?.totalMinutes ?? 0}m</div>
            </div>
          </div>

          {/* 7-day trend chart */}
          <div className="p-3 rounded-xl bg-white/[0.06] border border-white/10">
            <div className="text-white/80 font-medium mb-2">近 7 天专注趋势</div>
            <div className="h-[140px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stats?.dailyChart || []}>
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 10, fill: 'rgba(255,255,255,0.6)' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 10, fill: 'rgba(255,255,255,0.55)' }}
                    axisLine={false}
                    tickLine={false}
                    width={24}
                  />
                  <Tooltip
                    contentStyle={{
                      background: 'rgba(15,18,28,0.92)',
                      border: '1px solid rgba(255,255,255,0.16)',
                      borderRadius: 10,
                      fontSize: 11,
                      color: '#fff',
                    }}
                    formatter={(val) => [`${val} 分钟`, '专注时长']}
                  />
                  <Bar dataKey="minutes" fill="rgba(186,230,253,0.88)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Today focus logs */}
          <div className="space-y-2">
            <div className="text-white/80 font-medium">今日专注流水</div>
            {!stats || stats.sessionsToday.length === 0 ? (
              <div className="text-white/45 text-center py-5 rounded-xl border border-dashed border-white/[0.12]">
                今天还没有专注记录
              </div>
            ) : (
              <div className="space-y-1.5">
                {stats.sessionsToday.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white/[0.08] border border-white/10"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-white truncate">
                        {s.todo_title || s.topic}
                      </div>
                      <div className="text-[10px] text-white/55">
                        {s.mode === 'focus' ? '番茄专注' : s.mode === 'stopwatch' ? '正计时' : '休息'} ·{' '}
                        {new Date(s.ended_at).toLocaleTimeString('zh-CN', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-xs font-semibold text-sky-300 tabular-nums">
                        {Math.max(1, Math.round(s.duration_seconds / 60))}m
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          await window.workbenchAPI.pomodoro.deleteSession(s.id);
                          bumpPomodoro();
                        }}
                        className="p-1 rounded text-white/45 hover:text-red-300 transition"
                        title="删除记录"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* Subtle Bottom Exit Hint (only in immersive) */}
      {isImmersive && (
        <div
          className={`fixed bottom-4 right-6 text-[11px] tracking-wider text-white pointer-events-none transition-opacity duration-1000 ${
            hintFaded ? 'opacity-[0.28]' : 'opacity-70'
          }`}
          style={{ textShadow: '0 1px 8px rgba(0,0,0,0.65)' }}
        >
          轻滑鼠标或按 Esc 退出纯净全屏
        </div>
      )}

      {/* Scene & Appearance Picker Glass Modal */}
      <FocusScenePicker open={scenePickerOpen} onClose={() => setScenePickerOpen(false)} />
    </div>
  );
};
