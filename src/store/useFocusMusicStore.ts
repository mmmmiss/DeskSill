import { create } from 'zustand';
import type { FocusMusicPlayMode, FocusScreenSettings } from '../types/workbench';
import {
  cycleMusicPlayMode,
  DEFAULT_FOCUS_MUSIC_ID,
  findFocusMusicTrack,
  getAllFocusMusicTracks,
  isCustomFocusMusicId,
  resolveNextTrackId,
} from '../windows/focusMusic';
import { useAppStore } from './useAppStore';

interface FocusMusicState {
  currentTrackId: string;
  playing: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  playMode: FocusMusicPlayMode;
  error: string | null;

  hydrateFromConfig: (cfg?: FocusScreenSettings | null) => void;
  rehydrateCustomTrackFromConfig: (cfg?: FocusScreenSettings | null) => void;
  selectTrack: (trackId: string, autoPlay?: boolean) => void;
  togglePlay: () => void;
  pause: () => void;
  nextTrack: (fromEnded?: boolean) => void;
  prevTrack: () => void;
  seek: (timeSec: number) => void;
  setVolume: (volume: number) => void;
  cyclePlayMode: () => void;
  handleLocalTrackRemoved: (trackId: string) => void;
  resetForTests: () => void;
}

let audioEl: HTMLAudioElement | null = null;
let loadedUrl: string | null = null;
let persistVolTimer: number | null = null;
let playSeq = 0;
let pendingSeekSec: number | null = null;
let userInteracted = false;

function persistFocusPatch(patch: Partial<FocusScreenSettings>): void {
  const appState = useAppStore.getState();
  const curFocus = appState.config?.focusScreen;
  if (!curFocus) return;
  appState.updateConfig({ focusScreen: { ...curFocus, ...patch } }).catch(() => {});
}

function getOrCreateAudio(): HTMLAudioElement | null {
  if (typeof Audio === 'undefined') return null;
  if (audioEl) return audioEl;

  const el = new Audio();
  el.preload = 'metadata';

  el.addEventListener('timeupdate', () => {
    useFocusMusicStore.setState({ currentTime: el.currentTime || 0 });
  });
  el.addEventListener('loadedmetadata', () => {
    if (Number.isFinite(el.duration) && el.duration > 0) {
      if (pendingSeekSec !== null) {
        const clamped = Math.min(Math.max(0, pendingSeekSec), el.duration);
        el.currentTime = clamped;
        pendingSeekSec = null;
        useFocusMusicStore.setState({ duration: el.duration, currentTime: clamped });
        return;
      }
      useFocusMusicStore.setState({ duration: el.duration });
    }
  });
  el.addEventListener('durationchange', () => {
    if (Number.isFinite(el.duration) && el.duration > 0) {
      useFocusMusicStore.setState({ duration: el.duration });
    }
  });
  el.addEventListener('play', () => {
    useFocusMusicStore.setState({ playing: true, error: null });
  });
  el.addEventListener('pause', () => {
    useFocusMusicStore.setState({ playing: false });
  });
  el.addEventListener('ended', () => {
    useFocusMusicStore.getState().nextTrack(true);
  });
  el.addEventListener('error', () => {
    const msg = el.error?.message || '音频解码失败';
    useFocusMusicStore.setState({ playing: false, error: msg });
    useAppStore.getState().pushToast(`音乐播放失败：${msg}`, 'error');
  });

  audioEl = el;
  return el;
}

function loadAndMaybePlay(
  url: string,
  volume: number,
  shouldPlay: boolean,
  restart = false
): void {
  const el = getOrCreateAudio();
  if (!el) return;
  const seq = ++playSeq;
  const clampedVol = Math.max(0, Math.min(1, volume));
  el.volume = clampedVol;
  if (loadedUrl !== url) {
    el.src = url;
    loadedUrl = url;
  } else if (restart) {
    el.currentTime = 0;
  }
  if (!shouldPlay) {
    if (!el.paused) {
      el.pause();
    }
    return;
  }
  if (pendingSeekSec !== null && Number.isFinite(el.duration) && el.duration > 0) {
    const clamped = Math.min(Math.max(0, pendingSeekSec), el.duration);
    el.currentTime = clamped;
    pendingSeekSec = null;
  }
  el.play().catch((err) => {
    if (seq !== playSeq) return;
    if ((err as { name?: string } | null)?.name === 'AbortError') return;
    const msg = err instanceof Error ? err.message : '无法播放当前音频';
    useFocusMusicStore.setState({ playing: false, error: msg });
  });
}

export const useFocusMusicStore = create<FocusMusicState>((set, get) => ({
  currentTrackId: DEFAULT_FOCUS_MUSIC_ID,
  playing: false,
  currentTime: 0,
  duration: 114,
  volume: 0.72,
  playMode: 'list',
  error: null,

  hydrateFromConfig: (cfg) => {
    if (!cfg) return;
    const customSounds = useAppStore.getState().customSounds;
    const track = findFocusMusicTrack(cfg.musicTrackId, customSounds);
    const volume =
      typeof cfg.musicVolume === 'number' && Number.isFinite(cfg.musicVolume)
        ? Math.max(0, Math.min(1, cfg.musicVolume))
        : 0.72;
    const playMode: FocusMusicPlayMode =
      cfg.musicPlayMode === 'single' || cfg.musicPlayMode === 'shuffle'
        ? cfg.musicPlayMode
        : 'list';

    if (audioEl) {
      audioEl.volume = volume;
    }
    set({
      currentTrackId: track.id,
      volume,
      playMode,
      duration: track.durationSec > 0 ? track.durationSec : get().duration,
    });
  },

  rehydrateCustomTrackFromConfig: (cfg) => {
    if (userInteracted || get().playing || !cfg?.musicTrackId || !isCustomFocusMusicId(cfg.musicTrackId)) {
      return;
    }
    const customSounds = useAppStore.getState().customSounds;
    const track = findFocusMusicTrack(cfg.musicTrackId, customSounds);
    if (track.id === cfg.musicTrackId && get().currentTrackId !== track.id) {
      set({
        currentTrackId: track.id,
        duration: track.durationSec > 0 ? track.durationSec : get().duration,
      });
    }
  },

  selectTrack: (trackId, autoPlay = true) => {
    userInteracted = true;
    const customSounds = useAppStore.getState().customSounds;
    const track = findFocusMusicTrack(trackId, customSounds);
    const isSameTrack = get().currentTrackId === track.id;
    pendingSeekSec = null;
    set({
      currentTrackId: track.id,
      currentTime: 0,
      duration: track.durationSec > 0 ? track.durationSec : 0,
      error: null,
      playing: autoPlay,
    });
    loadAndMaybePlay(track.url, get().volume, autoPlay, isSameTrack && autoPlay);
    persistFocusPatch({ musicTrackId: track.id });
  },

  togglePlay: () => {
    userInteracted = true;
    const state = get();
    const customSounds = useAppStore.getState().customSounds;
    const track = findFocusMusicTrack(state.currentTrackId, customSounds);
    const el = getOrCreateAudio();
    if (!el) return;

    if (state.playing && !el.paused) {
      el.pause();
      set({ playing: false });
      return;
    }
    set({ playing: true, error: null });
    loadAndMaybePlay(track.url, state.volume, true);
  },

  pause: () => {
    if (audioEl && !audioEl.paused) {
      audioEl.pause();
    }
    set({ playing: false });
  },

  nextTrack: (fromEnded = false) => {
    userInteracted = true;
    const state = get();
    if (fromEnded && state.playMode === 'single') {
      const el = getOrCreateAudio();
      if (el) {
        el.currentTime = 0;
        el.play().catch(() => {});
      }
      set({ currentTime: 0, playing: true });
      return;
    }
    const customSounds = useAppStore.getState().customSounds;
    const tracks = getAllFocusMusicTracks(customSounds);
    const nextId = resolveNextTrackId(tracks, state.currentTrackId, state.playMode, 1);
    get().selectTrack(nextId, fromEnded ? true : state.playing);
  },

  prevTrack: () => {
    userInteracted = true;
    const state = get();
    const customSounds = useAppStore.getState().customSounds;
    const tracks = getAllFocusMusicTracks(customSounds);
    const prevId = resolveNextTrackId(tracks, state.currentTrackId, state.playMode, -1);
    get().selectTrack(prevId, state.playing);
  },

  seek: (timeSec) => {
    const safe = Math.max(0, Number(timeSec) || 0);
    if (audioEl && Number.isFinite(audioEl.duration) && audioEl.duration > 0) {
      audioEl.currentTime = Math.min(safe, audioEl.duration);
      pendingSeekSec = null;
      set({ currentTime: audioEl.currentTime });
      return;
    }
    pendingSeekSec = safe;
    set({ currentTime: safe });
  },

  setVolume: (volume) => {
    const clamped = Math.max(0, Math.min(1, Number(volume) || 0));
    if (audioEl) {
      audioEl.volume = clamped;
    }
    set({ volume: clamped });
    if (persistVolTimer !== null) {
      window.clearTimeout(persistVolTimer);
    }
    persistVolTimer = window.setTimeout(() => {
      persistVolTimer = null;
      persistFocusPatch({ musicVolume: clamped });
    }, 180);
  },

  cyclePlayMode: () => {
    const next = cycleMusicPlayMode(get().playMode);
    set({ playMode: next });
    persistFocusPatch({ musicPlayMode: next });
  },

  handleLocalTrackRemoved: (trackId) => {
    userInteracted = true;
    if (get().currentTrackId !== trackId) return;
    const wasPlaying = get().playing;
    if (audioEl && !audioEl.paused) {
      audioEl.pause();
    }
    loadedUrl = null;
    get().selectTrack(DEFAULT_FOCUS_MUSIC_ID, wasPlaying);
  },

  resetForTests: () => {
    if (audioEl) {
      try {
        audioEl.pause();
      } catch {
        // ignore
      }
      audioEl = null;
    }
    loadedUrl = null;
    playSeq = 0;
    pendingSeekSec = null;
    userInteracted = false;
    if (persistVolTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(persistVolTimer);
      persistVolTimer = null;
    }
    set({
      currentTrackId: DEFAULT_FOCUS_MUSIC_ID,
      playing: false,
      currentTime: 0,
      duration: 114,
      volume: 0.72,
      playMode: 'list',
      error: null,
    });
  },
}));
