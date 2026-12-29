import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RealAmbientPlayer, type AmbientAudioDebugState } from '../../core/ambientSound';
import { useAppStore } from '../../store/useAppStore';
import type { WallpaperScope } from '../../types/workbench';
import { getFocusSceneById, resolveEffectiveSoundUrl } from '../../windows/focusScenes';
import { AmbientParticles, type AmbientParticlePreset } from './AmbientParticles';

declare global {
  interface Window {
    __focusAudioDebug?: AmbientAudioDebugState;
    __previewAudioDebug?: AmbientAudioDebugState;
    __studyBackdropDebug?: {
      mode: 'study' | 'hidden';
      sceneId: string;
      kind: 'image' | 'video';
      videoPaused: boolean;
      videoReady: boolean;
      videoError: string | null;
      wallpaperScope: WallpaperScope;
    };
  }
}

const IDLE_AUDIO_DEBUG: AmbientAudioDebugState = {
  url: null,
  paused: true,
  volume: 0,
  targetVolume: 0,
  currentTime: 0,
  duration: 0,
  readyState: 0,
  error: null,
};

/**
 * 持久化全出血自习室背景层 + 单一共享 RealAmbientPlayer。
 * 挂载在 AppShell 顶层，保证「自习室 <-> 原地沉浸全屏」零重载、零黑闪、音轨零中断；
 * 在非展示模块下主动隐藏壁纸并 pause() 视频，实现零 GPU 占用。
 */
export const StudyBackdrop: React.FC = () => {
  const config = useAppStore((s) => s.config);
  const activeModule = useAppStore((s) => s.activeModule);
  const isImmersive = useAppStore((s) => s.isImmersive);
  const customWallpapers = useAppStore((s) => s.customWallpapers);
  const customSounds = useAppStore((s) => s.customSounds);
  const ambientPreviewPlaying = useAppStore((s) => s.ambientPreviewPlaying);
  const setAmbientPreviewPlaying = useAppStore((s) => s.setAmbientPreviewPlaying);
  const pushToast = useAppStore((s) => s.pushToast);

  const fsCfg = config?.focusScreen ?? null;
  const sceneId = fsCfg?.sceneId || 'study-snow';
  const wallpaperScope: WallpaperScope = 'study_only';
  const ambientSound = fsCfg?.ambientSound || 'auto';
  const ambientVolume = fsCfg?.ambientVolume ?? 0.45;
  const useCustomVideoAudio = fsCfg?.useCustomVideoAudio !== false;
  const overlayDim = fsCfg?.overlayDim ?? 0.05;

  const isStudyFull = isImmersive || activeModule === 'pomodoro';
  const backdropMode: 'study' | 'hidden' = isStudyFull ? 'study' : 'hidden';

  const activeCustomWallpaper = useMemo(() => {
    if (!sceneId.startsWith('custom:')) return null;
    return customWallpapers.find((w) => w.id === sceneId) || null;
  }, [sceneId, customWallpapers]);

  const builtinScene = useMemo(() => getFocusSceneById(sceneId), [sceneId]);

  const mediaKind: 'image' | 'video' = activeCustomWallpaper
    ? activeCustomWallpaper.kind
    : builtinScene.kind;

  const activeImageUrl = activeCustomWallpaper
    ? activeCustomWallpaper.kind === 'image'
      ? activeCustomWallpaper.url
      : null
    : builtinScene.kind === 'image'
      ? builtinScene.imageUrl || builtinScene.posterUrl
      : builtinScene.posterUrl;

  const activeVideoUrl = activeCustomWallpaper
    ? activeCustomWallpaper.kind === 'video'
      ? activeCustomWallpaper.url
      : null
    : builtinScene.kind === 'video'
      ? builtinScene.videoUrl || null
      : null;

  const activeParticlePreset: AmbientParticlePreset =
    !activeCustomWallpaper && builtinScene.particlePreset ? builtinScene.particlePreset : 'none';

  const shouldPlayVideo = backdropMode === 'study' && mediaKind === 'video' && Boolean(activeVideoUrl);

  const shouldPlayVideoAudio = Boolean(
    activeCustomWallpaper &&
      activeCustomWallpaper.kind === 'video' &&
      useCustomVideoAudio &&
      (!ambientPreviewPlaying || ambientSound === 'auto' || ambientSound === 'none' || !ambientSound)
  );

  const effectiveSoundUrl = useMemo(
    () => resolveEffectiveSoundUrl(ambientSound, sceneId, customSounds).url,
    [ambientSound, sceneId, customSounds]
  );

  const [videoReady, setVideoReady] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<RealAmbientPlayer | null>(null);
  const volumeRef = useRef<number>(ambientVolume);
  const stateSnapshotRef = useRef({
    mode: backdropMode,
    sceneId,
    kind: mediaKind,
    videoReady: false,
    videoError: null as string | null,
    wallpaperScope,
  });

  useEffect(() => {
    volumeRef.current = ambientVolume;
  }, [ambientVolume]);

  useEffect(() => {
    stateSnapshotRef.current = {
      mode: backdropMode,
      sceneId,
      kind: mediaKind,
      videoReady,
      videoError,
      wallpaperScope,
    };
  }, [backdropMode, sceneId, mediaKind, videoReady, videoError, wallpaperScope]);

  // Initialize single shared RealAmbientPlayer and expose live read-only debug getters
  useEffect(() => {
    const onError = (msg: string) => {
      pushToast(`环境音播放失败：${msg}`, 'error');
      setAmbientPreviewPlaying(false);
    };
    if (!audioRef.current) {
      audioRef.current = new RealAmbientPlayer({ onError });
    } else {
      audioRef.current.setOnError(onError);
    }

    const debugDescriptor: PropertyDescriptor = {
      configurable: true,
      enumerable: true,
      get: () => audioRef.current?.getDebugState() ?? IDLE_AUDIO_DEBUG,
    };
    Object.defineProperty(window, '__focusAudioDebug', debugDescriptor);
    Object.defineProperty(window, '__previewAudioDebug', debugDescriptor);
    Object.defineProperty(window, '__studyBackdropDebug', {
      configurable: true,
      enumerable: true,
      get: () => ({
        ...stateSnapshotRef.current,
        videoPaused: videoRef.current ? videoRef.current.paused : true,
      }),
    });

    return () => {
      delete window.__focusAudioDebug;
      delete window.__previewAudioDebug;
      delete window.__studyBackdropDebug;
      audioRef.current?.stopImmediate();
    };
  }, [pushToast, setAmbientPreviewPlaying]);

  // Reset video fade/error when source changes
  useEffect(() => {
    setVideoReady(false);
    setVideoError(null);
  }, [activeVideoUrl]);

  // Sync video playback state, playbackRate, and pause on non-study modules to save GPU
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !activeVideoUrl) return;

    if (builtinScene.playbackRate && !activeCustomWallpaper) {
      v.playbackRate = builtinScene.playbackRate;
    } else {
      v.playbackRate = 1;
    }

    if (shouldPlayVideo) {
      if (shouldPlayVideoAudio && isImmersive) {
        v.muted = false;
        v.volume = Math.max(0, Math.min(1, ambientVolume));
      } else {
        v.muted = true;
      }
      if (v.paused) {
        v.play().catch(() => {
          // Retry happens on canPlay/loadedData
        });
      }
    } else {
      v.muted = true;
      if (!v.paused) {
        v.pause();
      }
    }
  }, [
    activeVideoUrl,
    shouldPlayVideo,
    shouldPlayVideoAudio,
    isImmersive,
    ambientVolume,
    builtinScene.playbackRate,
    activeCustomWallpaper,
  ]);

  // Shared ambient audio playback: only plays when explicitly toggled ON in Music Drawer,
  // and keeps playing seamlessly across study preview & immersive fullscreen
  const hasConfig = Boolean(config);
  const shouldPlayAmbient = !shouldPlayVideoAudio && ambientPreviewPlaying;

  useEffect(() => {
    if (!hasConfig || !audioRef.current) return;
    const player = audioRef.current;
    if (!shouldPlayAmbient) {
      player.stop(220);
      return;
    }
    if (!effectiveSoundUrl) {
      player.stop(180);
      return;
    }
    player.play(effectiveSoundUrl, volumeRef.current);
  }, [hasConfig, shouldPlayAmbient, effectiveSoundUrl]);

  // Independent smooth volume control without restarting track
  useEffect(() => {
    if (!shouldPlayAmbient || !audioRef.current) return;
    audioRef.current.setVolume(ambientVolume);
  }, [shouldPlayAmbient, ambientVolume]);

  const handleVideoReady = useCallback(
    (e: React.SyntheticEvent<HTMLVideoElement>) => {
      setVideoReady(true);
      setVideoError(null);
      const v = e.currentTarget;
      if (builtinScene.playbackRate && !activeCustomWallpaper) {
        v.playbackRate = builtinScene.playbackRate;
      }
      if (shouldPlayVideo && v.paused) {
        v.play().catch(() => {});
      } else if (!shouldPlayVideo && !v.paused) {
        v.pause();
      }
    },
    [shouldPlayVideo, builtinScene.playbackRate, activeCustomWallpaper]
  );

  const handleVideoError = useCallback(() => {
    setVideoReady(false);
    const msg = activeCustomWallpaper
      ? '自定义视频无法解码，请转为 H.264 编码的 MP4 或 WebM'
      : '动态壁纸视频加载失败，已保留静态封面';
    setVideoError(msg);
    pushToast(msg, 'error');
  }, [activeCustomWallpaper, pushToast]);

  const isVisible = backdropMode !== 'hidden';
  const clampedDim = Math.max(0, Math.min(0.45, overlayDim));
  const [hasEnteredStudy, setHasEnteredStudy] = useState(isVisible);

  useEffect(() => {
    if (isVisible) setHasEnteredStudy(true);
  }, [isVisible]);

  // Idle pre-decode active backdrop image after startup so first Focus Mode entry paints in 0ms
  useEffect(() => {
    if (!hasConfig || !activeImageUrl) return;
    let cancelled = false;
    const warm = () => {
      if (cancelled) return;
      const img = new Image();
      img.decoding = 'async';
      img.src = activeImageUrl;
      img.decode?.().catch(() => {});
    };
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === 'function') {
      const id = w.requestIdleCallback(warm, { timeout: 2000 });
      return () => {
        cancelled = true;
        w.cancelIdleCallback?.(id);
      };
    }
    const timer = window.setTimeout(warm, 1200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [hasConfig, activeImageUrl]);

  return (
    <div
      aria-hidden="true"
      className={`fixed inset-0 z-0 overflow-hidden pointer-events-none select-none transition-opacity duration-500 ${
        isVisible ? 'opacity-100' : 'opacity-0'
      }`}
    >
      {/* Wallpaper media layer (mounted on first study entry to avoid startup decode cost) */}
      {(hasEnteredStudy || isVisible) && (
        <div className="absolute inset-0 transition-all duration-500">
          {activeImageUrl && (
            <img
              src={activeImageUrl}
              alt=""
              decoding="async"
              className="absolute inset-0 w-full h-full object-cover"
            />
          )}

          {mediaKind === 'video' && activeVideoUrl && (
            <video
              key={activeVideoUrl}
              ref={videoRef}
              src={activeVideoUrl}
              poster={activeImageUrl || undefined}
              autoPlay={shouldPlayVideo}
              loop
              muted={!(shouldPlayVideoAudio && isImmersive)}
              playsInline
              preload={isVisible ? 'metadata' : 'none'}
              onLoadedData={handleVideoReady}
              onCanPlay={handleVideoReady}
              onPlaying={() => setVideoReady(true)}
              onError={handleVideoError}
              className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-500 ${
                videoReady && backdropMode === 'study' ? 'opacity-100' : 'opacity-0'
              }`}
            />
          )}

          <AmbientParticles preset={activeParticlePreset} active={backdropMode === 'study'} />
        </div>
      )}

      {/* Mode-specific subtle overlay (minimal dim so 4K artwork stays luminous & crisp) */}
      {backdropMode === 'study' && (
        <div
          className="absolute inset-0 transition-opacity duration-300"
          style={{
            background: `radial-gradient(ellipse at center, rgba(6, 10, 18, ${
              clampedDim * 0.25
            }) 0%, rgba(6, 10, 18, ${Math.min(0.55, clampedDim + 0.08)}) 100%)`,
          }}
        />
      )}
    </div>
  );
};
