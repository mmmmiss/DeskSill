import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FolderDown,
  Image as ImageIcon,
  Maximize2,
  Music,
  Play,
  Plus,
  Sparkles,
  Square,
  Trash2,
  Video,
  Volume2,
  X,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import type {
  CustomWallpaper,
  FocusHudPosition,
  FocusScreenSettings,
} from '../../types/workbench';
import {
  BUILTIN_AMBIENT_SOUNDS,
  getFocusSceneById,
  LIVE_AMBIENT_SCENES,
  resolveEffectiveSoundUrl,
  STATIC_STUDY_SCENES,
} from '../../windows/focusScenes';

interface HoverVideoPreviewProps {
  src: string;
  poster?: string;
  playbackRate?: number;
  onError?: () => void;
}

const HoverVideoPreview: React.FC<HoverVideoPreviewProps> = ({
  src,
  poster,
  playbackRate,
  onError,
}) => {
  const ref = useRef<HTMLVideoElement | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setReady(false);
    const v = ref.current;
    if (v) {
      if (playbackRate) v.playbackRate = playbackRate;
      v.play().catch(() => {});
    }
  }, [src, playbackRate]);

  const handleReady = () => {
    setReady(true);
    const v = ref.current;
    if (v) {
      if (playbackRate) v.playbackRate = playbackRate;
      if (v.paused) v.play().catch(() => {});
    }
  };

  return (
    <video
      ref={ref}
      src={src}
      poster={poster}
      autoPlay
      loop
      muted
      playsInline
      onLoadedData={handleReady}
      onCanPlay={handleReady}
      onPlaying={() => setReady(true)}
      onError={() => onError?.()}
      className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-300 ${
        ready ? 'opacity-100' : 'opacity-0'
      }`}
    />
  );
};

interface FocusScenePickerProps {
  open: boolean;
  onClose: () => void;
}

const HUD_POSITIONS: Array<{ id: FocusHudPosition; label: string }> = [
  { id: 'bottom-left', label: '左下角' },
  { id: 'top-left', label: '左上角' },
  { id: 'bottom-center', label: '底部居中' },
];

export const FocusScenePicker: React.FC<FocusScenePickerProps> = ({ open, onClose }) => {
  const config = useAppStore((s) => s.config);
  const updateConfig = useAppStore((s) => s.updateConfig);
  const openFocusScreen = useAppStore((s) => s.openFocusScreen);
  const pushToast = useAppStore((s) => s.pushToast);
  const wallpapers = useAppStore((s) => s.customWallpapers);
  const customSounds = useAppStore((s) => s.customSounds);
  const refreshMediaAssets = useAppStore((s) => s.refreshMediaAssets);
  const ambientPreviewPlaying = useAppStore((s) => s.ambientPreviewPlaying);
  const setAmbientPreviewPlaying = useAppStore((s) => s.setAmbientPreviewPlaying);

  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [importingAudio, setImportingAudio] = useState(false);

  const fsCfg = config?.focusScreen ?? null;

  useEffect(() => {
    if (open) {
      refreshMediaAssets();
    }
  }, [open, refreshMediaAssets]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onClose]);

  const effectiveSoundInfo = useMemo(
    () => resolveEffectiveSoundUrl(fsCfg?.ambientSound, fsCfg?.sceneId, customSounds),
    [fsCfg?.ambientSound, fsCfg?.sceneId, customSounds]
  );

  const handleCustomVideoError = useCallback(
    (name: string) => {
      pushToast(
        `壁纸「${name}」无法预览解码（如为 H.265/HEVC 视频，请转为 H.264 MP4/WebM）`,
        'error'
      );
    },
    [pushToast]
  );

  if (!open || !config || !fsCfg) return null;

  const resolvedBuiltinId = fsCfg.sceneId?.startsWith('custom:')
    ? null
    : getFocusSceneById(fsCfg.sceneId).id;

  const patchFocus = async (patch: Partial<FocusScreenSettings>) => {
    await updateConfig({ focusScreen: { ...fsCfg, ...patch } });
  };

  const toggleSoundPreview = () => {
    if (ambientPreviewPlaying) {
      setAmbientPreviewPlaying(false);
      return;
    }
    if (!effectiveSoundInfo.url) {
      pushToast(`当前设置为「${effectiveSoundInfo.label}」，请先选择一个音效`, 'info');
      return;
    }
    setAmbientPreviewPlaying(true);
  };

  const handleImportWallpaper = async (fromWE = false) => {
    setImporting(true);
    try {
      const res = fromWE
        ? await window.workbenchAPI.wallpapers.importFromWallpaperEngine()
        : await window.workbenchAPI.wallpapers.importFile();
      if (res.error) {
        pushToast(res.error, 'error');
        return;
      }
      if (!res.canceled && res.wallpaper) {
        await refreshMediaAssets();
        await patchFocus({ sceneId: res.wallpaper.id });
        pushToast(`已导入并设为当前壁纸：${res.wallpaper.name}`, 'success');
      }
    } finally {
      setImporting(false);
    }
  };

  const handleDeleteWallpaper = async (wp: CustomWallpaper, e: React.MouseEvent) => {
    e.stopPropagation();
    await window.workbenchAPI.wallpapers.remove(wp.filename);
    await refreshMediaAssets();
    if (fsCfg.sceneId === wp.id) {
      await patchFocus({ sceneId: 'study-snow' });
    }
    pushToast('已移除自定义壁纸', 'info');
  };

  const handleImportSound = async () => {
    setImportingAudio(true);
    try {
      const res = await window.workbenchAPI.wallpapers.importSound();
      if (res.error) {
        pushToast(res.error, 'error');
        return;
      }
      if (!res.canceled && res.sound) {
        await refreshMediaAssets();
        await patchFocus({ ambientSound: res.sound.id });
        pushToast(`已导入环境音频：${res.sound.name}`, 'success');
      }
    } finally {
      setImportingAudio(false);
    }
  };

  const handleDeleteSound = async (filename: string, id: string) => {
    await window.workbenchAPI.wallpapers.removeSound(filename);
    await refreshMediaAssets();
    if (fsCfg.ambientSound === id) {
      await patchFocus({ ambientSound: 'auto' });
    }
    pushToast('已移除自定义音频', 'info');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/45 backdrop-blur-sm animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-3xl bg-[#10131b]/[0.88] backdrop-blur-2xl border border-white/15 text-white shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 px-6 py-4 border-b border-white/10 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold flex items-center gap-2 text-white">
              <Sparkles className="w-4 h-4 text-sky-300" /> 窗景场景与外观设置
            </h3>
            <p className="text-xs text-white/60 mt-0.5">
              6 款 4K 静谧书房（含氛围微粒）+ 4 款真 4K 30fps 实拍动态壁纸 · 与全屏纯净专注零重载无缝切换
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                openFocusScreen();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white text-slate-900 hover:bg-white/90 text-xs font-semibold transition shadow"
            >
              <Maximize2 className="w-3.5 h-3.5" /> 进入纯净全屏
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭"
              className="p-1.5 rounded-full text-white/65 hover:text-white hover:bg-white/10 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* Group A: 6 Static 4K Study Room Scenes */}
          <section>
            <div className="flex items-center gap-1.5 text-xs font-medium text-white/80 mb-2.5">
              <ImageIcon className="w-3.5 h-3.5 text-sky-300" /> 静谧书房（6 款 4K 超清窗景 · 含氛围微粒）
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {STATIC_STUDY_SCENES.map((scene) => {
                const active = resolvedBuiltinId === scene.id;
                return (
                  <button
                    key={scene.id}
                    type="button"
                    onClick={() => patchFocus({ sceneId: scene.id })}
                    className={`group relative rounded-xl overflow-hidden text-left border-2 transition-all bg-black/50 aspect-video ${
                      active
                        ? 'border-white shadow-lg ring-2 ring-white/30'
                        : 'border-white/[0.12] hover:border-white/50'
                    }`}
                  >
                    <img
                      src={scene.posterUrl}
                      alt={scene.name}
                      className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-transparent p-2 flex flex-col justify-between">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-black/45 backdrop-blur-sm text-white/90">
                          {scene.tag}
                        </span>
                        {active && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-white text-slate-900 font-semibold">
                            当前
                          </span>
                        )}
                      </div>
                      <div>
                        <div className="text-xs font-semibold leading-tight text-white drop-shadow">
                          {scene.name}
                        </div>
                        <div className="text-[10px] text-white/70 truncate">{scene.subtitle}</div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Group B: 4 Live Ambient 4K 30fps Seamless Videos */}
          <section>
            <div className="flex items-center gap-1.5 text-xs font-medium text-white/80 mb-2.5">
              <Video className="w-3.5 h-3.5 text-emerald-300" /> 实拍动态（4 款真 4K 30fps 无缝循环 · 悬停预览）
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {LIVE_AMBIENT_SCENES.map((scene) => {
                const active = resolvedBuiltinId === scene.id;
                const hovering = hoveredId === scene.id;
                return (
                  <button
                    key={scene.id}
                    type="button"
                    onClick={() => patchFocus({ sceneId: scene.id })}
                    onMouseEnter={() => setHoveredId(scene.id)}
                    onMouseLeave={() => setHoveredId((cur) => (cur === scene.id ? null : cur))}
                    className={`group relative rounded-xl overflow-hidden text-left border-2 transition-all bg-black/50 aspect-video ${
                      active
                        ? 'border-white shadow-lg ring-2 ring-white/30'
                        : 'border-white/[0.12] hover:border-white/50'
                    }`}
                  >
                    <img
                      src={scene.posterUrl}
                      alt={scene.name}
                      className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                    {hovering && scene.videoUrl && (
                      <HoverVideoPreview
                        src={scene.videoUrl}
                        poster={scene.posterUrl}
                        playbackRate={scene.playbackRate}
                      />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-transparent p-2.5 flex flex-col justify-between">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/35 border border-emerald-300/30 backdrop-blur-sm text-emerald-100">
                          动态 · {scene.tag}
                        </span>
                        {active && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-white text-slate-900 font-semibold">
                            当前
                          </span>
                        )}
                      </div>
                      <div>
                        <div className="text-xs font-semibold leading-tight text-white drop-shadow">
                          {scene.name}
                        </div>
                        <div className="text-[10px] text-white/70 truncate">{scene.subtitle}</div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Group C: Custom Import */}
          <section className="pt-4 border-t border-white/10">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <span className="text-xs font-medium text-white/80">
                自定义导入（支持 Wallpaper Engine / 本地 MP4·WebM·GIF·高清图）
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-1.5 text-[11px] text-white/70 cursor-pointer mr-1">
                  <input
                    type="checkbox"
                    checked={fsCfg.useCustomVideoAudio !== false}
                    onChange={(e) => patchFocus({ useCustomVideoAudio: e.target.checked })}
                    className="accent-sky-400"
                  />
                  视频优先自带原声
                </label>
                <button
                  type="button"
                  disabled={importing}
                  onClick={() => handleImportWallpaper(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-white/15 bg-white/[0.08] hover:bg-white/[0.16] text-[11px] text-white/90 transition"
                >
                  <FolderDown className="w-3.5 h-3.5 text-sky-300" /> 从 Wallpaper Engine 导入
                </button>
                <button
                  type="button"
                  disabled={importing}
                  onClick={() => handleImportWallpaper(false)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-white/15 bg-white/[0.08] hover:bg-white/[0.16] text-[11px] text-white/90 transition"
                >
                  <Plus className="w-3.5 h-3.5" /> {importing ? '导入中…' : '导入本地视频/图片'}
                </button>
              </div>
            </div>

            {wallpapers.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/[0.18] py-4 px-3 text-center text-xs text-white/50">
                暂无自定义壁纸 — 可导入 Wallpaper Engine 创意工坊视频或个人收藏高清风景图
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {wallpapers.map((wp) => {
                  const active = fsCfg.sceneId === wp.id;
                  const hovering = hoveredId === wp.id;
                  return (
                    <div
                      key={wp.id}
                      onClick={() => patchFocus({ sceneId: wp.id })}
                      onMouseEnter={() => setHoveredId(wp.id)}
                      onMouseLeave={() => setHoveredId((cur) => (cur === wp.id ? null : cur))}
                      className={`group relative aspect-video rounded-xl overflow-hidden cursor-pointer border-2 transition bg-black/50 ${
                        active
                          ? 'border-white ring-2 ring-white/30'
                          : 'border-white/[0.12] hover:border-white/45'
                      }`}
                    >
                      {wp.kind === 'video' ? (
                        hovering ? (
                          <HoverVideoPreview
                            src={wp.url}
                            onError={() => handleCustomVideoError(wp.name)}
                          />
                        ) : (
                          <video
                            src={wp.url}
                            muted
                            loop
                            playsInline
                            preload="metadata"
                            onError={() => handleCustomVideoError(wp.name)}
                            className="w-full h-full object-cover"
                          />
                        )
                      ) : (
                        <img src={wp.url} alt={wp.name} className="w-full h-full object-cover" />
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-transparent p-2 flex flex-col justify-between">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-black/55 text-white/90">
                            {wp.kind === 'video' ? '视频' : '图片'}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => handleDeleteWallpaper(wp, e)}
                            className="opacity-0 group-hover:opacity-100 p-1 rounded bg-black/60 text-white/80 hover:text-red-300 transition"
                            title="删除壁纸"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                        <div className="text-[11px] font-medium text-white truncate">{wp.name}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Audio + Appearance controls */}
          <section className="pt-4 border-t border-white/10 grid grid-cols-1 md:grid-cols-12 gap-5 text-xs">
            {/* Ambient Sound */}
            <div className="md:col-span-5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-medium text-white/85 flex items-center gap-1.5">
                  <Volume2 className="w-3.5 h-3.5 text-sky-300" /> 环境白噪音与音量
                </span>
                <button
                  type="button"
                  onClick={toggleSoundPreview}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-medium transition ${
                    ambientPreviewPlaying
                      ? 'bg-white text-slate-900 border-white'
                      : 'bg-white/[0.08] border-white/15 text-white/85 hover:bg-white/[0.16]'
                  }`}
                >
                  {ambientPreviewPlaying ? <Square className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                  {ambientPreviewPlaying ? '停止' : '试听'}
                </button>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={fsCfg.ambientSound}
                  onChange={(e) => patchFocus({ ambientSound: e.target.value })}
                  className="flex-1 rounded-lg bg-white/[0.08] border border-white/15 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-white/40"
                >
                  <option value="auto" className="bg-slate-900 text-white">
                    自动匹配当前场景（{effectiveSoundInfo.label}）
                  </option>
                  <option value="none" className="bg-slate-900 text-white">
                    静音
                  </option>
                  <optgroup label="内置自然录音（6 款）" className="bg-slate-900 text-white">
                    {BUILTIN_AMBIENT_SOUNDS.map((s) => (
                      <option key={s.id} value={s.id} className="bg-slate-900 text-white">
                        {s.emoji} {s.label} — {s.subtitle}
                      </option>
                    ))}
                  </optgroup>
                  {customSounds.length > 0 && (
                    <optgroup label="我导入的音频" className="bg-slate-900 text-white">
                      {customSounds.map((s) => (
                        <option key={s.id} value={s.id} className="bg-slate-900 text-white">
                          {s.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
                <button
                  type="button"
                  disabled={importingAudio}
                  onClick={handleImportSound}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-white/15 bg-white/[0.08] hover:bg-white/[0.16] text-white/85 shrink-0 transition"
                >
                  <Music className="w-3.5 h-3.5" /> 导入
                </button>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-white/60 shrink-0">音量</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={fsCfg.ambientVolume}
                  onChange={(e) => patchFocus({ ambientVolume: Number(e.target.value) })}
                  className="flex-1 accent-white"
                />
                <span className="w-8 text-right tabular-nums text-white/70">
                  {Math.round((fsCfg.ambientVolume ?? 0.45) * 100)}%
                </span>
              </div>
              {customSounds.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {customSounds.map((snd) => (
                    <span
                      key={snd.id}
                      className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-white/10 border border-white/15 text-white/80"
                    >
                      {snd.name}
                      <button
                        type="button"
                        onClick={() => handleDeleteSound(snd.filename, snd.id)}
                        className="hover:text-red-300 ml-0.5"
                        title="移除音频"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* HUD Position & Dim */}
            <div className="md:col-span-4 space-y-3">
              <div>
                <div className="font-medium text-white/85 mb-1.5">计时器位置</div>
                <div className="grid grid-cols-3 gap-1">
                  {HUD_POSITIONS.map((pos) => (
                    <button
                      key={pos.id}
                      type="button"
                      onClick={() => patchFocus({ hudPosition: pos.id })}
                      className={`py-1.5 rounded-lg border text-[11px] font-medium transition ${
                        (fsCfg.hudPosition || 'bottom-left') === pos.id
                          ? 'bg-white text-slate-900 border-white'
                          : 'bg-white/[0.06] border-white/[0.12] text-white/75 hover:bg-white/[0.14]'
                      }`}
                    >
                      {pos.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-white/60 shrink-0">画面压暗</span>
                <input
                  type="range"
                  min={0}
                  max={0.45}
                  step={0.01}
                  value={Math.min(0.45, fsCfg.overlayDim ?? 0.05)}
                  onChange={(e) => patchFocus({ overlayDim: Number(e.target.value) })}
                  className="flex-1 accent-white"
                />
                <span className="w-8 text-right tabular-nums text-white/70">
                  {Math.round(Math.min(0.45, fsCfg.overlayDim ?? 0.05) * 100)}%
                </span>
              </div>
            </div>

            {/* Toggles & Sensitivity */}
            <div className="md:col-span-3 space-y-2">
              <div className="font-medium text-white/85 mb-1">全屏显示与退出</div>
              <label className="flex items-center gap-2 text-white/75 cursor-pointer">
                <input
                  type="checkbox"
                  checked={fsCfg.autoEnterOnFocus}
                  onChange={(e) => patchFocus({ autoEnterOnFocus: e.target.checked })}
                  className="accent-sky-400"
                />
                开始专注自动全屏
              </label>
              <label className="flex items-center gap-2 text-white/75 cursor-pointer">
                <input
                  type="checkbox"
                  checked={fsCfg.showClock}
                  onChange={(e) => patchFocus({ showClock: e.target.checked })}
                  className="accent-sky-400"
                />
                显示可选系统时间
              </label>
              <label className="flex items-center gap-2 text-white/75 cursor-pointer">
                <input
                  type="checkbox"
                  checked={fsCfg.showCountdown}
                  onChange={(e) => patchFocus({ showCountdown: e.target.checked })}
                  className="accent-sky-400"
                />
                显示倒计时与进度条
              </label>
              <label className="flex items-center gap-2 text-white/75 cursor-pointer">
                <input
                  type="checkbox"
                  checked={fsCfg.showTopic}
                  onChange={(e) => patchFocus({ showTopic: e.target.checked })}
                  className="accent-sky-400"
                />
                显示专注主题
              </label>

              <div className="pt-1.5">
                <div className="text-[11px] text-white/60 mb-1">滑鼠退出灵敏度</div>
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      { id: 'high', label: '高' },
                      { id: 'medium', label: '中' },
                      { id: 'low', label: '低' },
                    ] as const
                  ).map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => patchFocus({ mouseExitSensitivity: s.id })}
                      className={`py-1 rounded-lg border text-[11px] font-medium transition ${
                        fsCfg.mouseExitSensitivity === s.id
                          ? 'bg-white text-slate-900 border-white'
                          : 'bg-white/[0.06] border-white/[0.12] text-white/75 hover:bg-white/[0.14]'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
