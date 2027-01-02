import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  BellOff,
  CheckCircle2,
  ChevronDown,
  Image as ImageIcon,
  Maximize2,
  Music2,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  SkipForward,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { Modal } from '../../components/common/Modal';
import { WbSelect } from '../../components/common/WbSelect';
import { WbSwitch } from '../../components/common/WbSwitch';
import { useAppStore } from '../../store/useAppStore';
import { useDataStore } from '../../store/useDataStore';
import { useFocusMusicStore } from '../../store/useFocusMusicStore';
import { usePomodoroStore } from '../../store/usePomodoroStore';
import type {
  FocusHudPosition,
  FocusScreenSettings,
  PomodoroMode,
  PomodoroStats,
  TodoItem,
} from '../../types/workbench';
import {
  BUILTIN_FOCUS_MUSIC,
  findFocusMusicTrack,
  shortTrackTitle,
} from '../../windows/focusMusic';
import {
  getFocusSceneById,
  resolveEffectiveAmbientDescriptor,
} from '../../windows/focusScenes';

const FocusMusicDrawer = lazy(() =>
  import('./FocusMusicDrawer').then((m) => ({ default: m.FocusMusicDrawer }))
);
const FocusScenePicker = lazy(() =>
  import('./FocusScenePicker').then((m) => ({ default: m.FocusScenePicker }))
);
const PomodoroTrendChart = lazy(() =>
  import('./PomodoroTrendChart').then((m) => ({ default: m.PomodoroTrendChart }))
);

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

const SENSITIVITY_THRESHOLD: Record<'low' | 'medium' | 'high', number> = {
  high: 80,
  medium: 420,
  low: 420,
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
  const dndStatus = useAppStore((s) => s.dndStatus);
  const setDndEnabled = useAppStore((s) => s.setDndEnabled);
  const customWallpapers = useAppStore((s) => s.customWallpapers);
  const customSounds = useAppStore((s) => s.customSounds);
  const pushToast = useAppStore((s) => s.pushToast);

  const musicTrackId = useFocusMusicStore((s) => s.currentTrackId);
  const musicPlaying = useFocusMusicStore((s) => s.playing);

  const pomoVersion = useDataStore((s) => s.pomodoroVersion);
  const todosVersion = useDataStore((s) => s.todosVersion);
  const bumpPomodoro = useDataStore((s) => s.bumpPomodoro);
  const bumpTodos = useDataStore((s) => s.bumpTodos);
  const bumpCheckin = useDataStore((s) => s.bumpCheckin);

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
  const [drawerTab, setDrawerTab] = useState<'music' | 'stats'>('music');
  const [showDndPopover, setShowDndPopover] = useState(false);
  const [showDurationSettings, setShowDurationSettings] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [hideCursor, setHideCursor] = useState(false);
  const [hintFaded, setHintFaded] = useState(false);

  const dndWrapRef = useRef<HTMLDivElement | null>(null);
  const armedRef = useRef(false);
  const lastPosRef = useRef<{ x: number; y: number } | null>(null);
  const lastMoveAtRef = useRef(0);
  const distRef = useRef(0);
  const exitingRef = useRef(false);

  const fsCfg = config?.focusScreen ?? null;
  const hudPosition: FocusHudPosition = fsCfg?.hudPosition || 'bottom-left';
  const showClock = Boolean(fsCfg?.showClock);
  const showCountdown = fsCfg?.showCountdown !== false;
  const showTopic = fsCfg?.showTopic !== false;
  const exitModeRef = useRef<'move' | 'click'>('move');
  const sensitivityRef = useRef<FocusScreenSettings['mouseExitSensitivity']>('low');

  useEffect(() => {
    exitModeRef.current = fsCfg?.exitMode === 'click' ? 'click' : 'move';
  }, [fsCfg?.exitMode]);

  useEffect(() => {
    sensitivityRef.current = fsCfg?.mouseExitSensitivity === 'high' ? 'high' : 'low';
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

  // Close drawer & DND popover on entering immersive
  useEffect(() => {
    if (isImmersive) {
      setDrawerOpen(false);
      setShowDndPopover(false);
      setScenePickerOpen(false);
    }
  }, [isImmersive, setScenePickerOpen]);

  // Close DND popover when clicking outside
  useEffect(() => {
    if (!showDndPopover) return;
    const onPointerDown = (e: MouseEvent) => {
      if (dndWrapRef.current && !dndWrapRef.current.contains(e.target as Node)) {
        setShowDndPopover(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, [showDndPopover]);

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
    lastMoveAtRef.current = 0;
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
      if (exitModeRef.current !== 'move' || !armedRef.current || exitingRef.current) return;
      const nowMs = Date.now();
      if (!lastPosRef.current || nowMs - lastMoveAtRef.current > 600) {
        lastPosRef.current = { x: e.screenX, y: e.screenY };
        lastMoveAtRef.current = nowMs;
        distRef.current = 0;
        return;
      }
      const dx = e.screenX - lastPosRef.current.x;
      const dy = e.screenY - lastPosRef.current.y;
      lastPosRef.current = { x: e.screenX, y: e.screenY };
      lastMoveAtRef.current = nowMs;
      distRef.current += Math.hypot(dx, dy);
      const threshold = SENSITIVITY_THRESHOLD[sensitivityRef.current] ?? 420;
      if (distRef.current >= threshold) {
        requestExit();
      }
    };

    const onMouseDown = (e: MouseEvent) => {
      if (exitModeRef.current !== 'click' || e.button !== 0 || !armedRef.current || exitingRef.current) {
        return;
      }
      e.preventDefault();
      requestExit();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        requestExit();
      }
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(armTimer);
      window.clearTimeout(hintTimer);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mousedown', onMouseDown);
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

  const activeMusicTrack = useMemo(
    () => findFocusMusicTrack(musicTrackId, customSounds),
    [musicTrackId, customSounds]
  );

  const activeAmbientInfo = useMemo(() => {
    if (!ambientPreviewPlaying) return null;
    return resolveEffectiveAmbientDescriptor(fsCfg?.ambientSound, fsCfg?.sceneId, customSounds);
  }, [ambientPreviewPlaying, fsCfg?.ambientSound, fsCfg?.sceneId, customSounds]);

  const anyAudioPlaying = musicPlaying || Boolean(activeAmbientInfo);

  const hudPlayingLabel = musicPlaying
    ? `♪ ${shortTrackTitle(activeMusicTrack.title)}`
    : activeAmbientInfo
      ? `${activeAmbientInfo.emoji} ${activeAmbientInfo.label}`
      : '♪ 待播放';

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

  const [deleteSessionTarget, setDeleteSessionTarget] = useState<{ id: number; label: string } | null>(null);
  const [focusMinDraft, setFocusMinDraft] = useState(() => String(config?.pomodoro.focusMinutes ?? 25));
  const [shortBreakDraft, setShortBreakDraft] = useState(() => String(config?.pomodoro.shortBreakMinutes ?? 5));
  const [longBreakDraft, setLongBreakDraft] = useState(() => String(config?.pomodoro.longBreakMinutes ?? 15));

  useEffect(() => {
    if (!config) return;
    setFocusMinDraft(String(config.pomodoro.focusMinutes));
    setShortBreakDraft(String(config.pomodoro.shortBreakMinutes));
    setLongBreakDraft(String(config.pomodoro.longBreakMinutes));
  }, [config?.pomodoro.focusMinutes, config?.pomodoro.shortBreakMinutes, config?.pomodoro.longBreakMinutes]);

  const handleDurationChange = async (
    field: 'focusMinutes' | 'shortBreakMinutes' | 'longBreakMinutes',
    rawValue: string
  ) => {
    if (!config) return;
    const bounds =
      field === 'focusMinutes'
        ? { min: 1, max: 180, def: 25, setDraft: setFocusMinDraft }
        : field === 'shortBreakMinutes'
          ? { min: 1, max: 60, def: 5, setDraft: setShortBreakDraft }
          : { min: 1, max: 60, def: 15, setDraft: setLongBreakDraft };
    const parsed = Number(rawValue.trim());
    const clamped =
      rawValue.trim() !== '' && Number.isFinite(parsed)
        ? Math.max(bounds.min, Math.min(bounds.max, Math.round(parsed)))
        : bounds.def;
    bounds.setDraft(String(clamped));
    if (config.pomodoro[field] === clamped) return;
    const nextPomodoro = { ...config.pomodoro, [field]: clamped };
    await updateConfig({ pomodoro: nextPomodoro });
    syncSettings(nextPomodoro);
    pushToast('已更新专注时长设置', 'success');
  };

  const handleToggleDnd = () => {
    setDndEnabled(!dndStatus.enabled).catch(() => {});
  };

  const handleToggleDrawerTab = (tab: 'music' | 'stats') => {
    if (drawerOpen && drawerTab === tab) {
      setDrawerOpen(false);
      return;
    }
    setDrawerTab(tab);
    setDrawerOpen(true);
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
    if (hudPosition === 'top-left') return { top: drawerOpen ? 142 : 112, left: sidebarOffset + 24 };
    if (hudPosition === 'bottom-center') {
      return {
        bottom: 132,
        left: `calc(${sidebarOffset}px + (100% - ${sidebarOffset}px - ${drawerOpen ? 368 : 0}px) / 2)`,
        transform: 'translateX(-50%)',
      };
    }
    return { bottom: 28, left: sidebarOffset + 24 };
  }, [isImmersive, hudPosition, sidebarOffset, drawerOpen]);

  return (
    <div
      className={`fixed inset-0 z-20 overflow-hidden select-none text-white ${
        hideCursor ? 'cursor-none' : 'cursor-default'
      }`}
    >
      {/* Top Floating Minimal Glass Capsule Bar (fades out in immersive) */}
      <div
        className={`fixed z-30 flex flex-wrap items-center justify-between gap-2 transition-all duration-[350ms] ease-out ${
          isImmersive ? 'opacity-0 pointer-events-none -translate-y-3' : 'opacity-100 translate-y-0'
        }`}
        style={{
          top: 56,
          left: sidebarOffset + 20,
          right: drawerOpen ? 384 : 20,
        }}
      >
        {/* Left capsules: Scene picker + Do Not Disturb */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setScenePickerOpen(true)}
            className="wb-glass-pill h-[38px] px-3.5 rounded-full flex items-center gap-2 text-[12.5px] font-medium whitespace-nowrap shrink-0"
            title="切换书房窗景 / 实景视频 / 外观设置"
          >
            <ImageIcon className="w-3.5 h-3.5 text-sky-300 shrink-0" />
            <span className="max-w-[120px] truncate">{activeSceneLabel}</span>
          </button>

          <div className="relative flex items-center shrink-0" ref={dndWrapRef}>
            <div
              className={`h-[38px] rounded-full flex items-center border transition-all duration-200 ${
                dndStatus.enabled ? 'wb-glass-dnd-active backdrop-blur-xl' : 'wb-glass-pill'
              }`}
            >
              <button
                type="button"
                onClick={handleToggleDnd}
                className="h-full pl-3.5 pr-2 rounded-l-full flex items-center gap-1.5 text-[12.5px] font-medium whitespace-nowrap"
                title="开启后静音微信 / QQ / 飞书 / 浏览器 / 系统提示音，保留 DeskSill 音频"
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full transition-all ${
                    dndStatus.enabled
                      ? 'bg-violet-300 shadow-[0_0_10px_rgba(196,181,253,0.95)] animate-pulse'
                      : 'bg-white/45'
                  }`}
                />
                <BellOff className="w-3.5 h-3.5 shrink-0" />
                <span>{dndStatus.enabled ? '勿扰中' : '勿扰模式'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowDndPopover((v) => !v)}
                className="h-full pl-1 pr-2.5 rounded-r-full flex items-center text-white/70 hover:text-white transition border-l border-white/15"
                title="查看勿扰详情与自动开启设置"
                aria-label="勿扰设置"
              >
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
            </div>

            {showDndPopover && fsCfg && (
              <div className="absolute left-0 top-[46px] w-[280px] p-3.5 rounded-[20px] wb-glass-panel space-y-2.5 z-50">
                <div className="flex items-center justify-between gap-2 text-[12.5px] font-semibold">
                  <span className="truncate">🔕 专注勿扰</span>
                  <span
                    className={`text-[10.5px] px-2 py-0.5 rounded-full shrink-0 font-semibold ${
                      dndStatus.enabled
                        ? 'bg-violet-400/30 border border-violet-300/50 text-violet-100'
                        : 'bg-white/[0.12] text-white/75'
                    }`}
                  >
                    {dndStatus.enabled ? '已开启' : '未开启'}
                  </span>
                </div>

                {dndStatus.supported ? (
                  <div className="text-[11.5px] text-white/75 leading-relaxed">
                    {dndStatus.mutedApps.length > 0
                      ? `已静音 ${dndStatus.mutedApps.length} 个应用提示音`
                      : 'DeskSill 音乐与白噪音保持正常播放'}
                  </div>
                ) : (
                  <p className="text-[11.5px] text-amber-200/90 leading-relaxed">
                    {dndStatus.error || '当前系统暂不支持按进程自动静音'}
                  </p>
                )}

                <div className="flex flex-wrap gap-1.5">
                  {dndStatus.enabled && dndStatus.mutedApps.length > 0 ? (
                    dndStatus.mutedApps.map((appName) => (
                      <span
                        key={appName}
                        className="text-[10.5px] px-2 py-0.5 rounded-lg bg-white/[0.08] border border-white/[0.14] text-white/80"
                      >
                        ✕ {appName}
                      </span>
                    ))
                  ) : (
                    <>
                      <span className="text-[10.5px] px-2 py-0.5 rounded-lg bg-white/[0.08] border border-white/[0.14] text-white/75">
                        ✕ 微信
                      </span>
                      <span className="text-[10.5px] px-2 py-0.5 rounded-lg bg-white/[0.08] border border-white/[0.14] text-white/75">
                        ✕ QQ / 飞书
                      </span>
                      <span className="text-[10.5px] px-2 py-0.5 rounded-lg bg-white/[0.08] border border-white/[0.14] text-white/75">
                        ✕ 浏览器
                      </span>
                      <span className="text-[10.5px] px-2 py-0.5 rounded-lg bg-white/[0.08] border border-white/[0.14] text-white/75">
                        ✕ 系统提示音
                      </span>
                    </>
                  )}
                  <span className="text-[10.5px] px-2 py-0.5 rounded-lg bg-emerald-400/15 border border-emerald-300/35 text-emerald-200">
                    ✓ 保留 DeskSill
                  </span>
                </div>

                {dndStatus.error && dndStatus.supported && (
                  <div className="text-[10.5px] text-red-200/90 bg-red-500/15 border border-red-300/25 rounded-lg px-2 py-1">
                    {dndStatus.error}
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 text-[11.5px] text-white/85 pt-2 border-t border-white/10">
                  <span>开始专注时自动开启勿扰模式</span>
                  <WbSwitch
                    variant="glass"
                    size="sm"
                    checked={Boolean(fsCfg.dndAutoOnFocus)}
                    onChange={(checked) => {
                      const latestFocus = useAppStore.getState().config?.focusScreen ?? fsCfg;
                      updateConfig({
                        focusScreen: { ...latestFocus, dndAutoOnFocus: checked },
                      });
                    }}
                    ariaLabel="开始专注时自动开启勿扰模式"
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Center capsule: Mode switcher */}
        <div className="wb-glass-pill-static flex items-center gap-0.5 p-1 rounded-full shrink-0">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMode(m.id)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition ${
                mode === m.id
                  ? 'bg-white/[0.95] text-slate-900 font-semibold shadow-[0_4px_14px_rgba(0,0,0,0.22),inset_0_1px_0_#fff]'
                  : 'text-white/80 hover:text-white hover:bg-white/10'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {/* Right capsule: Dual Drawer Switcher (Music / Stats) */}
        <div className="wb-glass-pill-static flex items-center gap-0.5 p-1 rounded-full shrink-0">
          <button
            type="button"
            onClick={() => handleToggleDrawerTab('music')}
            className={`px-3 py-1.5 rounded-full text-xs font-medium flex items-center gap-1.5 whitespace-nowrap transition ${
              drawerOpen && drawerTab === 'music'
                ? 'bg-white/[0.95] text-slate-900 font-semibold shadow-[0_4px_14px_rgba(0,0,0,0.22)]'
                : 'text-white/85 hover:text-white hover:bg-white/[0.12]'
            }`}
          >
            <Music2 className="w-3.5 h-3.5" />
            <span>音乐台</span>
            {anyAudioPlaying && !(drawerOpen && drawerTab === 'music') && (
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-300 shadow-[0_0_8px_rgba(110,231,183,0.9)] animate-pulse" />
            )}
          </button>
          <button
            type="button"
            onClick={() => handleToggleDrawerTab('stats')}
            className={`px-3 py-1.5 rounded-full text-xs font-medium flex items-center gap-1.5 whitespace-nowrap transition ${
              drawerOpen && drawerTab === 'stats'
                ? 'bg-white/[0.95] text-slate-900 font-semibold shadow-[0_4px_14px_rgba(0,0,0,0.22)]'
                : 'text-white/85 hover:text-white hover:bg-white/[0.12]'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>待办统计</span>
          </button>
        </div>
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
          <div className="wb-glass-hud rounded-[22px] px-5 py-4 min-w-[236px]">
            {(showCountdown || !isImmersive) && (
              <>
                <div className="flex items-center justify-between gap-3 text-[11px] tracking-[0.1em] text-white/78 mb-1">
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        status === 'running'
                          ? 'bg-emerald-300 shadow-[0_0_10px_rgba(110,231,183,0.9)] animate-pulse'
                          : 'bg-white/60'
                      }`}
                    />
                    {modeLabel} · {statusText}
                  </span>
                  {!isImmersive && (
                    <span className="text-white/60 tracking-normal">第 {completedCycles + 1} 轮</span>
                  )}
                </div>
                <div
                  className="font-extralight font-mono tabular-nums tracking-tight leading-none text-white"
                  style={{
                    fontSize: isImmersive ? 'clamp(52px, 6.2vw, 72px)' : 'clamp(42px, 4.4vw, 56px)',
                    textShadow: '0 4px 20px rgba(0,0,0,0.36)',
                  }}
                >
                  {formatClock(displaySec)}
                </div>
                <div className="w-full h-[3px] rounded-full bg-white/[0.18] overflow-hidden mt-3">
                  <div
                    className="h-full rounded-full transition-all duration-700 bg-[linear-gradient(90deg,rgba(255,255,255,0.92),rgba(125,211,252,0.95))] shadow-[0_0_10px_rgba(125,211,252,0.55)]"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </>
            )}

            {(showTopic || !isImmersive) && (
              <div className="mt-2.5 flex items-center justify-between gap-2.5 text-[11.5px] text-white/82">
                <span className="max-w-[140px] truncate">{activeTopicLabel}</span>
                <span className="text-[10.5px] text-sky-200 max-w-[106px] truncate shrink-0">
                  {hudPlayingLabel}
                </span>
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
          left: `calc(${sidebarOffset}px + (100% - ${sidebarOffset}px - ${drawerOpen ? 368 : 0}px) / 2)`,
          transform: 'translateX(-50%)',
        }}
      >
        {/* Minimal target input pill */}
        <div className="wb-glass-pill-static flex items-center gap-2 px-4 py-1.5 rounded-full">
          <span className="text-[11px] text-white/60 shrink-0">目标</span>
          <input
            value={boundTodoId ? boundTodoTitle : topic}
            onChange={(e) => {
              if (boundTodoId) {
                bindTodo(null, '');
              }
              setTopic(e.target.value);
            }}
            placeholder="写下此刻专注的一件事…"
            className="bg-transparent border-none outline-none text-[12.5px] text-white placeholder:text-white/48 w-48 sm:w-56"
          />
        </div>

        {/* Compact Liquid Glass control dock */}
        <div className="wb-glass-pill-static flex items-center gap-1.5 px-2.5 py-[7px] rounded-full">
          <button
            type="button"
            onClick={reset}
            title="重置计时"
            className="h-[38px] w-[38px] rounded-full border border-transparent flex items-center justify-center text-white/82 hover:text-white hover:bg-white/[0.16] hover:border-white/[0.22] transition"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={toggle}
            className="h-[38px] px-5 rounded-full bg-[linear-gradient(180deg,#ffffff_0%,#f1f5f9_100%)] text-slate-900 border border-white/85 font-semibold text-[12.5px] flex items-center gap-1.5 shadow-[0_8px_22px_rgba(0,0,0,0.28),inset_0_1px_0_#fff] hover:-translate-y-[1px] hover:scale-[1.02] hover:shadow-[0_12px_26px_rgba(0,0,0,0.34)] active:scale-95 transition"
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

          {(mode === 'focus' || mode === 'stopwatch') && elapsed >= 60 ? (
            <button
              type="button"
              onClick={finishEarlyAndSave}
              title="提前结束并记录"
              className="h-[38px] w-[38px] rounded-full border border-transparent flex items-center justify-center text-emerald-300 hover:bg-emerald-500/20 hover:border-emerald-300/30 transition"
            >
              <CheckCircle2 className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={skip}
              title="跳过当前阶段"
              className="h-[38px] w-[38px] rounded-full border border-transparent flex items-center justify-center text-white/82 hover:text-white hover:bg-white/[0.16] hover:border-white/[0.22] transition"
            >
              <SkipForward className="w-4 h-4" />
            </button>
          )}

          <div className="w-px h-[22px] bg-white/[0.18] mx-0.5" />

          <button
            type="button"
            onClick={() => openFocusScreen()}
            title="纯净全屏"
            className="h-[38px] px-3 rounded-full border border-transparent flex items-center gap-1.5 text-xs font-medium text-white/90 hover:text-white hover:bg-white/[0.16] hover:border-white/[0.22] transition"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">纯净全屏</span>
          </button>

          <button
            type="button"
            onClick={() => toggleFloatingTimer()}
            title={floatingTimerOpen ? '隐藏置顶小窗' : '置顶小窗'}
            className={`h-[38px] w-[38px] rounded-full border flex items-center justify-center transition ${
              floatingTimerOpen
                ? 'bg-white/[0.22] border-white/30 text-white'
                : 'border-transparent text-white/82 hover:text-white hover:bg-white/[0.16] hover:border-white/[0.22]'
            }`}
          >
            <PictureInPicture2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setScenePickerOpen(true)}
            title="窗景场景与外观设置"
            className="h-[38px] w-[38px] rounded-full border border-transparent flex items-center justify-center text-white/82 hover:text-white hover:bg-white/[0.16] hover:border-white/[0.22] transition"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Right Collapsible Liquid-Glass Dual Drawer (Music Player / Todos & Stats) */}
      <aside
        className={`fixed top-14 right-4 bottom-4 z-30 w-[352px] rounded-[26px] wb-glass-panel flex flex-col overflow-hidden transition-all duration-[360ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
          drawerOpen && !isImmersive
            ? 'translate-x-0 opacity-100 pointer-events-auto'
            : 'translate-x-[384px] opacity-0 pointer-events-none'
        }`}
      >
        <div className="shrink-0 px-4 py-3.5 border-b border-white/[0.12] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[14px] font-semibold text-white truncate">
              {drawerTab === 'music' ? '专注音乐台' : '待办与专注统计'}
            </span>
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-sky-300/[0.18] border border-sky-300/[0.34] text-sky-200 shrink-0">
              {drawerTab === 'music'
                ? `${BUILTIN_FOCUS_MUSIC.length} 首精选`
                : `今日 ${stats?.todayMinutes ?? 0} 分钟`}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {drawerTab === 'stats' && (
              <button
                type="button"
                onClick={() => setShowDurationSettings((v) => !v)}
                title="时长设置"
                className={`p-1.5 rounded-[10px] transition ${
                  showDurationSettings
                    ? 'bg-white/20 text-white'
                    : 'text-white/65 hover:text-white hover:bg-white/[0.14]'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              title="收起侧边栏"
              className="p-1.5 rounded-[10px] text-white/68 hover:text-white hover:bg-white/[0.14] transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {drawerOpen && (
          drawerTab === 'music' ? (
            <Suspense fallback={<div className="p-6 text-xs text-white/55">加载音乐台…</div>}>
              <FocusMusicDrawer />
            </Suspense>
          ) : (
        <div className="flex-1 overflow-y-auto wb-glass-scrollbar p-4 space-y-4 text-xs">
          {/* Duration Settings */}
          {showDurationSettings && config && (
            <div className="wb-glass-card p-3 rounded-2xl grid grid-cols-3 gap-2">
              <div>
                <label className="text-[10px] text-white/60 block mb-1">专注分钟</label>
                <input
                  type="number"
                  min={1}
                  max={180}
                  value={focusMinDraft}
                  onChange={(e) => setFocusMinDraft(e.target.value)}
                  onBlur={(e) => handleDurationChange('focusMinutes', e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                  }}
                  className="w-full rounded-lg bg-black/30 border border-white/15 px-2 py-1 text-xs text-white focus:outline-none focus:border-white/40"
                />
              </div>
              <div>
                <label className="text-[10px] text-white/60 block mb-1">短休分钟</label>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={shortBreakDraft}
                  onChange={(e) => setShortBreakDraft(e.target.value)}
                  onBlur={(e) => handleDurationChange('shortBreakMinutes', e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                  }}
                  className="w-full rounded-lg bg-black/30 border border-white/15 px-2 py-1 text-xs text-white focus:outline-none focus:border-white/40"
                />
              </div>
              <div>
                <label className="text-[10px] text-white/60 block mb-1">长休分钟</label>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={longBreakDraft}
                  onChange={(e) => setLongBreakDraft(e.target.value)}
                  onBlur={(e) => handleDurationChange('longBreakMinutes', e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                  }}
                  className="w-full rounded-lg bg-black/30 border border-white/15 px-2 py-1 text-xs text-white focus:outline-none focus:border-white/40"
                />
              </div>
            </div>
          )}

          {/* Bind Todo */}
          <div className="space-y-1.5">
            <div className="text-white/75 font-medium">绑定待办任务</div>
            <WbSelect
              variant="glass"
              value={boundTodoId !== null ? String(boundTodoId) : ''}
              onChange={(val) => {
                const id = val ? Number(val) : null;
                const found = todos.find((t) => t.id === id);
                bindTodo(id, found?.title || '');
              }}
              options={[
                { value: '', label: '自由专注' },
                ...todos.map((t) => ({
                  value: String(t.id),
                  label: t.title,
                  hint: `${t.actual_pomodoros}/${t.estimated_pomodoros}🍅`,
                })),
              ]}
              className="w-full"
              buttonClassName="py-2 h-9"
              minPanelWidth={240}
            />
          </div>

          {/* KPI cards */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="wb-glass-card p-3 rounded-2xl">
              <div className="text-white/60 text-[11px]">今日专注</div>
              <div className="text-xl font-semibold text-white mt-0.5 tabular-nums">
                {stats?.todayMinutes ?? 0}{' '}
                <span className="text-[11px] font-normal text-white/60">分钟</span>
              </div>
              <div className="text-[10px] text-white/50 mt-0.5">共 {stats?.todayCount ?? 0} 次</div>
            </div>
            <div className="wb-glass-card p-3 rounded-2xl">
              <div className="text-white/60 text-[11px]">近 7 天累计</div>
              <div className="text-xl font-semibold text-sky-300 mt-0.5 tabular-nums">
                {stats?.weekMinutes ?? 0}{' '}
                <span className="text-[11px] font-normal text-white/60">分钟</span>
              </div>
              <div className="text-[10px] text-white/50 mt-0.5">总计 {stats?.totalMinutes ?? 0} 分钟</div>
            </div>
          </div>

          {/* 7-day trend chart */}
          <div className="wb-glass-card p-3 rounded-2xl">
            <div className="text-white/85 font-medium mb-2">近 7 天专注趋势</div>
            <div className="h-[140px]">
              <Suspense fallback={null}>
                <PomodoroTrendChart data={stats?.dailyChart || []} />
              </Suspense>
            </div>
          </div>

          {/* Today focus logs */}
          <div className="space-y-2">
            <div className="text-white/85 font-medium">今日专注流水</div>
            {!stats || stats.sessionsToday.length === 0 ? (
              <div className="text-white/45 text-center py-5 rounded-2xl border border-dashed border-white/[0.14]">
                今天还没有专注记录
              </div>
            ) : (
              <div className="space-y-1.5">
                {stats.sessionsToday.map((s) => (
                  <div
                    key={s.id}
                    className="wb-glass-card flex items-center justify-between gap-2 p-2.5 rounded-2xl"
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
                        {Math.max(1, Math.round(s.duration_seconds / 60))} 分钟
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setDeleteSessionTarget({
                            id: s.id,
                            label: s.todo_title || s.topic || '自由专注',
                          })
                        }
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
          )
        )}
      </aside>

      {/* Subtle Bottom Exit Hint (only in immersive) */}
      {isImmersive && (
        <div
          className={`fixed bottom-4 right-6 px-2.5 py-1 rounded-full bg-black/35 backdrop-blur-sm text-[11px] tracking-wider text-white/95 pointer-events-none transition-opacity duration-1000 ${
            hintFaded ? 'opacity-45' : 'opacity-90'
          }`}
        >
          {fsCfg?.exitMode === 'click'
            ? '点击鼠标左键或按 Esc 退出纯净全屏'
            : '滑动鼠标或按 Esc 退出纯净全屏'}
        </div>
      )}

      {/* Scene & Appearance Picker Glass Modal */}
      {scenePickerOpen && (
        <Suspense fallback={null}>
          <FocusScenePicker open={scenePickerOpen} onClose={() => setScenePickerOpen(false)} />
        </Suspense>
      )}

      <Modal
        open={Boolean(deleteSessionTarget)}
        title="删除专注记录"
        maxWidthClass="max-w-sm"
        onClose={() => setDeleteSessionTarget(null)}
      >
        <div className="space-y-4">
          <div className="text-xs text-txt-secondary leading-relaxed">
            确认删除「{deleteSessionTarget?.label}」的这条专注记录吗？关联待办与今日统计将同步回退。
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeleteSessionTarget(null)}
              className="wb-btn-outline text-xs"
            >
              取消
            </button>
            <button
              type="button"
              onClick={async () => {
                if (!deleteSessionTarget) return;
                const targetId = deleteSessionTarget.id;
                setDeleteSessionTarget(null);
                await window.workbenchAPI.pomodoro.deleteSession(targetId);
                bumpPomodoro();
                bumpTodos();
                bumpCheckin();
                pushToast('已删除专注记录', 'info');
              }}
              className="wb-btn-danger text-xs"
            >
              确认删除
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
