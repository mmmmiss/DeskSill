import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Music2,
  Pause,
  Play,
  Plus,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Modal } from '../../components/common/Modal';
import { useAppStore } from '../../store/useAppStore';
import { useFocusMusicStore } from '../../store/useFocusMusicStore';
import {
  BUILTIN_FOCUS_MUSIC,
  buildLocalMusicTracks,
  findFocusMusicTrack,
  formatTrackDuration,
  getPlayModeLabel,
} from '../../windows/focusMusic';
import {
  BUILTIN_AMBIENT_SOUNDS,
  resolveEffectiveAmbientDescriptor,
} from '../../windows/focusScenes';

const SHORT_AMBIENT_LABELS: Record<string, string> = {
  ocean: '海浪',
  rain: '细雨',
  stream: '清泉',
  forest: '林风',
  campfire: '篝火',
  night: '虫鸣',
};

export const FocusMusicDrawer: React.FC = () => {
  const config = useAppStore((s) => s.config);
  const updateConfig = useAppStore((s) => s.updateConfig);
  const customSounds = useAppStore((s) => s.customSounds);
  const refreshMediaAssets = useAppStore((s) => s.refreshMediaAssets);
  const ambientPreviewPlaying = useAppStore((s) => s.ambientPreviewPlaying);
  const setAmbientPreviewPlaying = useAppStore((s) => s.setAmbientPreviewPlaying);
  const pushToast = useAppStore((s) => s.pushToast);

  const currentTrackId = useFocusMusicStore((s) => s.currentTrackId);
  const playing = useFocusMusicStore((s) => s.playing);
  const currentTime = useFocusMusicStore((s) => s.currentTime);
  const duration = useFocusMusicStore((s) => s.duration);
  const volume = useFocusMusicStore((s) => s.volume);
  const playMode = useFocusMusicStore((s) => s.playMode);
  const selectTrack = useFocusMusicStore((s) => s.selectTrack);
  const togglePlay = useFocusMusicStore((s) => s.togglePlay);
  const nextTrack = useFocusMusicStore((s) => s.nextTrack);
  const prevTrack = useFocusMusicStore((s) => s.prevTrack);
  const seek = useFocusMusicStore((s) => s.seek);
  const setVolume = useFocusMusicStore((s) => s.setVolume);
  const cyclePlayMode = useFocusMusicStore((s) => s.cyclePlayMode);
  const handleLocalTrackRemoved = useFocusMusicStore((s) => s.handleLocalTrackRemoved);

  const [playlistTab, setPlaylistTab] = useState<'builtin' | 'local'>('builtin');
  const [importing, setImporting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{
    trackId: string;
    filename: string;
    title: string;
  } | null>(null);
  const ambVolTimerRef = useRef<number | null>(null);
  const pendingAmbVolRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (ambVolTimerRef.current !== null) {
        window.clearTimeout(ambVolTimerRef.current);
        ambVolTimerRef.current = null;
        if (pendingAmbVolRef.current !== null) {
          const vol = pendingAmbVolRef.current;
          pendingAmbVolRef.current = null;
          const latest = useAppStore.getState().config?.focusScreen;
          if (latest) {
            useAppStore
              .getState()
              .updateConfig({ focusScreen: { ...latest, ambientVolume: vol } })
              .catch(() => {});
          }
        }
      }
    };
  }, []);

  const fsCfg = config?.focusScreen ?? null;
  const ambientSoundId = fsCfg?.ambientSound || 'auto';
  const ambientVolume = fsCfg?.ambientVolume ?? 0.45;
  const activeAmbientDescriptor = useMemo(
    () =>
      ambientPreviewPlaying
        ? resolveEffectiveAmbientDescriptor(ambientSoundId, fsCfg?.sceneId, customSounds)
        : null,
    [ambientPreviewPlaying, ambientSoundId, fsCfg?.sceneId, customSounds]
  );
  const activeAmbientId = activeAmbientDescriptor?.id ?? null;

  const localTracks = useMemo(() => buildLocalMusicTracks(customSounds), [customSounds]);
  const activeTrack = useMemo(
    () => findFocusMusicTrack(currentTrackId, customSounds),
    [currentTrackId, customSounds]
  );

  const visibleTracks = playlistTab === 'builtin' ? BUILTIN_FOCUS_MUSIC : localTracks;
  const effectiveDuration = duration > 0 ? duration : activeTrack.durationSec;

  const activeAmbientLabel = activeAmbientDescriptor ? activeAmbientDescriptor.label : '未开启';

  const handleToggleAmbientChip = async (soundId: string) => {
    const latestFocus = useAppStore.getState().config?.focusScreen;
    if (!latestFocus) return;
    if (activeAmbientId === soundId) {
      setAmbientPreviewPlaying(false);
      await updateConfig({ focusScreen: { ...latestFocus, ambientSound: 'none' } });
      return;
    }
    await updateConfig({ focusScreen: { ...latestFocus, ambientSound: soundId } });
    setAmbientPreviewPlaying(true);
  };

  const handleAmbientVolumeChange = (nextVol: number) => {
    const curCfg = useAppStore.getState().config;
    if (!curCfg) return;
    pendingAmbVolRef.current = nextVol;
    useAppStore.setState({
      config: {
        ...curCfg,
        focusScreen: { ...curCfg.focusScreen, ambientVolume: nextVol },
      },
    });
    if (ambVolTimerRef.current !== null) {
      window.clearTimeout(ambVolTimerRef.current);
    }
    ambVolTimerRef.current = window.setTimeout(() => {
      ambVolTimerRef.current = null;
      const volToSave = pendingAmbVolRef.current ?? nextVol;
      pendingAmbVolRef.current = null;
      const latest = useAppStore.getState().config?.focusScreen;
      if (!latest) return;
      useAppStore
        .getState()
        .updateConfig({ focusScreen: { ...latest, ambientVolume: volToSave } })
        .catch(() => {});
    }, 180);
  };

  const handleImportMusic = async () => {
    setImporting(true);
    try {
      const api = window.workbenchAPI.wallpapers;
      if (api.importSounds) {
        const res = await api.importSounds();
        if (res.error) {
          pushToast(res.error, 'error');
          return;
        }
        if (!res.canceled && res.sounds && res.sounds.length > 0) {
          await refreshMediaAssets();
          setPlaylistTab('local');
          pushToast(`已导入 ${res.sounds.length} 首本地音频`, 'success');
        }
        return;
      }
      const res = await api.importSound();
      if (res.error) {
        pushToast(res.error, 'error');
        return;
      }
      if (!res.canceled && res.sound) {
        await refreshMediaAssets();
        setPlaylistTab('local');
        pushToast(`已导入：${res.sound.name}`, 'success');
      }
    } finally {
      setImporting(false);
    }
  };

  const handleDeleteLocalTrack = (
    trackId: string,
    filename: string | undefined,
    title: string,
    e: React.MouseEvent
  ) => {
    e.stopPropagation();
    if (!filename) return;
    setDeleteTarget({ trackId, filename, title });
  };

  const confirmDeleteLocalTrack = async () => {
    if (!deleteTarget) return;
    const { trackId, filename } = deleteTarget;
    setDeleteTarget(null);
    handleLocalTrackRemoved(trackId);
    await window.workbenchAPI.wallpapers.removeSound(filename);
    await refreshMediaAssets();
    const latestFocus = useAppStore.getState().config?.focusScreen;
    if (latestFocus && latestFocus.ambientSound === trackId) {
      await updateConfig({ focusScreen: { ...latestFocus, ambientSound: 'none' } });
      setAmbientPreviewPlaying(false);
    }
    pushToast('已移除本地音频', 'info');
  };

  const PlayModeIcon =
    playMode === 'single' ? Repeat1 : playMode === 'shuffle' ? Shuffle : Repeat;

  return (
    <div className="flex-1 overflow-y-auto wb-glass-scrollbar p-3.5 flex flex-col gap-3">
      {/* Now Playing Hero Glass Card */}
      <div className="rounded-[20px] p-3.5 bg-[linear-gradient(155deg,rgba(255,255,255,0.16)_0%,rgba(15,23,42,0.34)_100%)] border border-white/20 shadow-[0_12px_28px_rgba(0,0,0,0.24),inset_0_1px_0_rgba(255,255,255,0.36)] flex flex-col gap-2.5">
        <div className="flex items-center gap-3">
          <div
            className={`w-[52px] h-[52px] shrink-0 wb-vinyl-orb grid place-items-center relative overflow-hidden transition-all duration-300 ${
              playing ? 'wb-vinyl-spin' : 'rounded-2xl'
            }`}
          >
            <div className="w-3.5 h-3.5 rounded-full bg-slate-900/55 border-2 border-white/65" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[14.5px] font-semibold text-white truncate">
              {activeTrack.title}
            </div>
            <div className="text-[11.5px] text-white/65 mt-0.5 truncate">
              {activeTrack.artist}
            </div>
            <span className="inline-block mt-1 text-[10px] px-2 py-0.5 rounded-full bg-white/[0.12] border border-white/[0.18] text-white/85">
              {activeTrack.genre}
            </span>
          </div>
          <div className={`wb-eq-bars inline-flex items-end gap-[2px] h-3.5 shrink-0 ${playing ? 'active' : ''}`}>
            <span />
            <span />
            <span />
          </div>
        </div>

        {/* Scrubbable Progress Bar */}
        <div className="flex flex-col gap-1">
          <input
            type="range"
            min={0}
            max={effectiveDuration > 0 ? effectiveDuration : 100}
            step={0.1}
            value={Math.min(currentTime, effectiveDuration > 0 ? effectiveDuration : 100)}
            onChange={(e) => seek(Number(e.target.value))}
            className="wb-glass-range"
            aria-label="播放进度"
          />
          <div className="flex justify-between text-[10.5px] text-white/55 tabular-nums">
            <span>{formatTrackDuration(currentTime)}</span>
            <span>{formatTrackDuration(effectiveDuration)}</span>
          </div>
        </div>

        {/* Transport Controls + Volume */}
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={cyclePlayMode}
            title={`播放模式：${getPlayModeLabel(playMode)}`}
            className="w-[30px] h-[30px] rounded-full grid place-items-center text-sky-300 bg-sky-300/[0.16] border border-sky-300/[0.34] hover:bg-sky-300/25 transition"
          >
            <PlayModeIcon className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={prevTrack}
            title="上一首"
            className="w-[30px] h-[30px] rounded-full grid place-items-center text-white/80 hover:text-white hover:bg-white/[0.14] transition"
          >
            <SkipBack className="w-4 h-4 fill-current" />
          </button>

          <button
            type="button"
            onClick={togglePlay}
            title={playing ? '暂停' : '播放'}
            className="w-10 h-10 rounded-full bg-white text-slate-900 border border-white/85 grid place-items-center shadow-[0_8px_20px_rgba(0,0,0,0.28)] hover:scale-[1.07] active:scale-95 transition"
          >
            {playing ? (
              <Pause className="w-4 h-4 fill-current" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => nextTrack(false)}
            title="下一首"
            className="w-[30px] h-[30px] rounded-full grid place-items-center text-white/80 hover:text-white hover:bg-white/[0.14] transition"
          >
            <SkipForward className="w-4 h-4 fill-current" />
          </button>

          <div className="flex items-center gap-1.5 w-[88px]" title={`音乐音量 ${Math.round(volume * 100)}%`}>
            <button
              type="button"
              onClick={() => setVolume(volume > 0 ? 0 : 0.72)}
              className="text-white/70 hover:text-white transition shrink-0"
              title={volume > 0 ? '静音音乐' : '恢复音乐音量'}
            >
              {volume <= 0.01 ? (
                <VolumeX className="w-3.5 h-3.5" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={volume}
              onChange={(e) => setVolume(Number(e.target.value))}
              className="wb-glass-range"
              aria-label="音乐音量"
            />
          </div>
        </div>
      </div>

      {/* Dual-Track Ambient White Noise Mixer */}
      <div className="wb-glass-card rounded-[18px] p-3 flex flex-col gap-2.5">
        <div className="flex items-center justify-between text-[11.5px]">
          <span className="font-semibold text-white/90">🌿 自然白噪音叠加</span>
          <span
            className={`text-[10.5px] tabular-nums ${
              activeAmbientId ? 'text-emerald-300 font-medium' : 'text-white/55'
            }`}
          >
            {activeAmbientLabel}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {BUILTIN_AMBIENT_SOUNDS.map((sound) => {
            const active = activeAmbientId === sound.id;
            return (
              <button
                key={sound.id}
                type="button"
                onClick={() => handleToggleAmbientChip(sound.id)}
                title={sound.subtitle}
                className={`rounded-[11px] py-1.5 px-1 text-[11px] border flex items-center justify-center gap-1 transition whitespace-nowrap ${
                  active
                    ? 'bg-[linear-gradient(145deg,rgba(110,231,183,0.34),rgba(16,185,129,0.24))] border-emerald-300/60 text-emerald-50 font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.36)]'
                    : 'bg-white/[0.07] border-white/[0.14] text-white/80 hover:bg-white/[0.14] hover:border-white/30 hover:text-white'
                }`}
              >
                <span>{sound.emoji}</span>
                <span>{SHORT_AMBIENT_LABELS[sound.id] || sound.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 text-[10.5px] text-white/65">
          <span className="shrink-0">白噪音音量</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.02}
            value={ambientVolume}
            onChange={(e) => handleAmbientVolumeChange(Number(e.target.value))}
            className="wb-glass-range flex-1"
            aria-label="白噪音音量"
          />
          <span className="w-8 text-right tabular-nums">{Math.round(ambientVolume * 100)}%</span>
        </div>
      </div>

      {/* Playlist Tabs & Multi-File Local Import */}
      <div className="flex items-center justify-between gap-2 pt-0.5">
        <div className="flex items-center gap-0.5 p-[3px] rounded-full bg-black/[0.22] border border-white/[0.12]">
          <button
            type="button"
            onClick={() => setPlaylistTab('builtin')}
            className={`px-2.5 py-1 rounded-full text-[11px] transition whitespace-nowrap ${
              playlistTab === 'builtin'
                ? 'bg-white/[0.22] text-white font-semibold'
                : 'text-white/70 hover:text-white'
            }`}
          >
            内置精选 ({BUILTIN_FOCUS_MUSIC.length})
          </button>
          <button
            type="button"
            onClick={() => setPlaylistTab('local')}
            className={`px-2.5 py-1 rounded-full text-[11px] transition whitespace-nowrap ${
              playlistTab === 'local'
                ? 'bg-white/[0.22] text-white font-semibold'
                : 'text-white/70 hover:text-white'
            }`}
          >
            本地导入 ({localTracks.length})
          </button>
        </div>

        <button
          type="button"
          disabled={importing}
          onClick={handleImportMusic}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-white/[0.22] bg-white/10 hover:bg-white/[0.22] hover:border-white/40 text-[11px] font-medium text-white/95 transition whitespace-nowrap shrink-0 disabled:opacity-50"
        >
          <Plus className="w-3 h-3" />
          <span>{importing ? '导入中…' : '导入音乐'}</span>
        </button>
      </div>

      {/* Track List */}
      <div className="flex flex-col gap-1.5 pb-1">
        {visibleTracks.length === 0 ? (
          <div className="rounded-[14px] border border-dashed border-white/[0.18] py-5 px-3 text-center text-[11.5px] text-white/55 leading-relaxed">
            暂无本地导入音乐
          </div>
        ) : (
          visibleTracks.map((track) => {
            const active = track.id === activeTrack.id;
            return (
              <div
                key={track.id}
                role="button"
                tabIndex={0}
                onClick={() => (active ? togglePlay() : selectTrack(track.id, true))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (active) togglePlay();
                    else selectTrack(track.id, true);
                  }
                }}
                className={`group flex items-center gap-2.5 px-2.5 py-2 rounded-[14px] border cursor-pointer transition ${
                  active
                    ? 'bg-[linear-gradient(145deg,rgba(125,211,252,0.22),rgba(56,189,248,0.10))] border-sky-300/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.34)]'
                    : 'bg-white/[0.06] border-white/[0.08] hover:bg-white/[0.12] hover:border-white/[0.18]'
                }`}
              >
                <div
                  className={`w-6 h-6 rounded-lg shrink-0 grid place-items-center ${
                    active ? 'bg-sky-300/30 text-sky-100' : 'bg-white/10 text-white/70'
                  }`}
                >
                  {active && playing ? (
                    <div className="wb-eq-bars active inline-flex items-end gap-[1.5px] h-3">
                      <span />
                      <span />
                      <span />
                    </div>
                  ) : active ? (
                    <Play className="w-3 h-3 fill-current ml-0.5" />
                  ) : (
                    <Music2 className="w-3 h-3" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[12px] font-semibold text-white truncate">
                    {track.title}
                  </div>
                  <div className="text-[10.5px] text-white/55 truncate mt-0.5">
                    {track.artist}
                  </div>
                </div>
                {track.isLocal ? (
                  <button
                    type="button"
                    onClick={(e) => handleDeleteLocalTrack(track.id, track.filename, track.title, e)}
                    title="移除本地音乐"
                    className="p-1 rounded-md text-white/45 hover:text-red-300 hover:bg-red-500/15 transition shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <span className="text-[10.5px] text-white/50 tabular-nums shrink-0">
                    {formatTrackDuration(track.durationSec)}
                  </span>
                )}
              </div>
            );
          })
        )}
      </div>

      <Modal
        open={Boolean(deleteTarget)}
        title="移除本地音频"
        maxWidthClass="max-w-sm"
        onClose={() => setDeleteTarget(null)}
      >
        <div className="space-y-4">
          <div className="text-xs text-txt-secondary leading-relaxed">
            确认从工作区移除本地音频「{deleteTarget?.title}」吗？
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              className="wb-btn-outline text-xs"
            >
              取消
            </button>
            <button
              type="button"
              onClick={confirmDeleteLocalTrack}
              className="wb-btn-danger text-xs"
            >
              确认移除
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
