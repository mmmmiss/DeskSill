import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  FolderDown,
  Image as ImageIcon,
  Maximize2,
  Plus,
  Sparkles,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import { Modal } from '../../components/common/Modal';
import { WbSwitch } from '../../components/common/WbSwitch';
import { useAppStore } from '../../store/useAppStore';
import type {
  CustomWallpaper,
  FocusHudPosition,
  FocusScreenSettings,
} from '../../types/workbench';
import {
  getFocusSceneById,
  LIVE_AMBIENT_SCENES,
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
  const refreshMediaAssets = useAppStore((s) => s.refreshMediaAssets);

  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<CustomWallpaper | null>(null);
  const dimTimerRef = useRef<number | null>(null);
  const pendingDimRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (dimTimerRef.current !== null) {
        window.clearTimeout(dimTimerRef.current);
        dimTimerRef.current = null;
        if (pendingDimRef.current !== null) {
          const val = pendingDimRef.current;
          pendingDimRef.current = null;
          const latest = useAppStore.getState().config?.focusScreen;
          if (latest) {
            useAppStore
              .getState()
              .updateConfig({ focusScreen: { ...latest, overlayDim: val } })
              .catch(() => {});
          }
        }
      }
    };
  }, []);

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
        if (deleteTarget || document.querySelector('[role="dialog"]')) return;
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onClose, deleteTarget]);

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
    const latestFocus = useAppStore.getState().config?.focusScreen ?? fsCfg;
    await updateConfig({ focusScreen: { ...latestFocus, ...patch } });
  };

  const handleOverlayDimChange = (nextDim: number) => {
    const curCfg = useAppStore.getState().config;
    if (!curCfg) return;
    pendingDimRef.current = nextDim;
    useAppStore.setState({
      config: {
        ...curCfg,
        focusScreen: { ...curCfg.focusScreen, overlayDim: nextDim },
      },
    });
    if (dimTimerRef.current !== null) {
      window.clearTimeout(dimTimerRef.current);
    }
    dimTimerRef.current = window.setTimeout(() => {
      dimTimerRef.current = null;
      const val = pendingDimRef.current ?? nextDim;
      pendingDimRef.current = null;
      const latest = useAppStore.getState().config?.focusScreen;
      if (!latest) return;
      useAppStore
        .getState()
        .updateConfig({ focusScreen: { ...latest, overlayDim: val } })
        .catch(() => {});
    }, 180);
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

  const handleDeleteWallpaper = (wp: CustomWallpaper, e: React.MouseEvent) => {
    e.stopPropagation();
    setDeleteTarget(wp);
  };

  const confirmDeleteWallpaper = async () => {
    if (!deleteTarget) return;
    const wp = deleteTarget;
    setDeleteTarget(null);
    await window.workbenchAPI.wallpapers.remove(wp.filename);
    await refreshMediaAssets();
    if (fsCfg.sceneId === wp.id) {
      await patchFocus({ sceneId: 'study-snow' });
    }
    pushToast('已移除自定义壁纸', 'info');
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/45 backdrop-blur-sm"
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
              <ImageIcon className="w-3.5 h-3.5 text-sky-300" /> 静谧书房 · 4K 窗景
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
                      loading="lazy"
                      decoding="async"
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
              <Video className="w-3.5 h-3.5 text-emerald-300" /> 实拍动态 · 4K 循环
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
                      loading="lazy"
                      decoding="async"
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
                自定义导入 · MP4 / WebM / GIF / 高清图
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-2 text-[11px] text-white/75 mr-1">
                  <span>视频优先自带原声</span>
                  <WbSwitch
                    variant="glass"
                    size="sm"
                    checked={fsCfg.useCustomVideoAudio !== false}
                    onChange={(checked) => patchFocus({ useCustomVideoAudio: checked })}
                    ariaLabel="视频优先自带原声"
                  />
                </div>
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
                暂无自定义壁纸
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
                        <img
                          src={wp.url}
                          alt={wp.name}
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full object-cover"
                        />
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

          {/* Appearance controls (white noise moved to right-side Music Drawer) */}
          <section className="pt-4 border-t border-white/10 grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
            {/* HUD Position & Dim */}
            <div className="space-y-3">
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
                  onChange={(e) => handleOverlayDimChange(Number(e.target.value))}
                  className="flex-1 accent-white"
                />
                <span className="w-8 text-right tabular-nums text-white/70">
                  {Math.round(Math.min(0.45, fsCfg.overlayDim ?? 0.05) * 100)}%
                </span>
              </div>
            </div>

            {/* Toggles & Sensitivity */}
            <div className="space-y-2">
              <div className="font-medium text-white/85 mb-1">全屏显示与退出</div>
              <div className="grid grid-cols-2 gap-2">
                <div className="flex items-center justify-between gap-2 text-white/75">
                  <span>开始专注自动全屏</span>
                  <WbSwitch
                    variant="glass"
                    size="sm"
                    checked={fsCfg.autoEnterOnFocus}
                    onChange={(checked) => patchFocus({ autoEnterOnFocus: checked })}
                    ariaLabel="开始专注自动全屏"
                  />
                </div>
                <div className="flex items-center justify-between gap-2 text-white/75">
                  <span>显示可选系统时间</span>
                  <WbSwitch
                    variant="glass"
                    size="sm"
                    checked={fsCfg.showClock}
                    onChange={(checked) => patchFocus({ showClock: checked })}
                    ariaLabel="显示可选系统时间"
                  />
                </div>
                <div className="flex items-center justify-between gap-2 text-white/75">
                  <span>显示倒计时与进度条</span>
                  <WbSwitch
                    variant="glass"
                    size="sm"
                    checked={fsCfg.showCountdown}
                    onChange={(checked) => patchFocus({ showCountdown: checked })}
                    ariaLabel="显示倒计时与进度条"
                  />
                </div>
                <div className="flex items-center justify-between gap-2 text-white/75">
                  <span>显示专注主题</span>
                  <WbSwitch
                    variant="glass"
                    size="sm"
                    checked={fsCfg.showTopic}
                    onChange={(checked) => patchFocus({ showTopic: checked })}
                    ariaLabel="显示专注主题"
                  />
                </div>
              </div>

              <div className="pt-1.5 space-y-2">
                <div>
                  <div className="text-[11px] text-white/60 mb-1">全屏退出方式</div>
                  <div className="grid grid-cols-2 gap-1">
                    {(
                      [
                        { id: 'move', label: '滑动鼠标' },
                        { id: 'click', label: '左键点击' },
                      ] as const
                    ).map((item) => {
                      const active = (fsCfg.exitMode || 'move') === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => patchFocus({ exitMode: item.id })}
                          className={`py-1 rounded-lg border text-[11px] font-medium transition ${
                            active
                              ? 'bg-white text-slate-900 border-white'
                              : 'bg-white/[0.06] border-white/[0.12] text-white/75 hover:bg-white/[0.14]'
                          }`}
                        >
                          {item.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {(fsCfg.exitMode || 'move') === 'move' && (
                  <div>
                    <div className="text-[11px] text-white/60 mb-1">滑动灵敏度</div>
                    <div className="grid grid-cols-2 gap-1">
                      {(
                        [
                          { id: 'low', label: '低' },
                          { id: 'high', label: '高' },
                        ] as const
                      ).map((s) => {
                        const activeSens =
                          fsCfg.mouseExitSensitivity === 'high' ? 'high' : 'low';
                        return (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => patchFocus({ mouseExitSensitivity: s.id })}
                            className={`py-1 rounded-lg border text-[11px] font-medium transition ${
                              activeSens === s.id
                                ? 'bg-white text-slate-900 border-white'
                                : 'bg-white/[0.06] border-white/[0.12] text-white/75 hover:bg-white/[0.14]'
                            }`}
                          >
                            {s.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </section>
        </div>
      </div>

      <Modal
        open={Boolean(deleteTarget)}
        title="删除自定义壁纸"
        maxWidthClass="max-w-sm"
        onClose={() => setDeleteTarget(null)}
      >
        <div className="space-y-4">
          <div className="text-xs text-txt-secondary leading-relaxed">
            确认从工作区删除自定义壁纸「{deleteTarget?.name}」吗？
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
              onClick={confirmDeleteWallpaper}
              className="wb-btn-danger text-xs"
            >
              确认删除
            </button>
          </div>
        </div>
      </Modal>
    </div>,
    document.body
  );
};
