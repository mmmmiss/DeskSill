import type { AmbientParticlePreset } from '../components/layout/AmbientParticles';
import type { CustomAudioItem } from '../types/workbench';

export type FocusSceneKind = 'image' | 'video';

export interface FocusSceneDescriptor {
  id: string;
  name: string;
  subtitle: string;
  tag: string;
  kind: FocusSceneKind;
  imageUrl?: string;
  videoUrl?: string;
  posterUrl: string;
  defaultSoundId: string;
  particlePreset?: AmbientParticlePreset;
  playbackRate?: number;
}

export interface AmbientSoundDescriptor {
  id: string;
  label: string;
  subtitle: string;
  emoji: string;
  audioUrl: string;
}

/**
 * A 组：6 款 4K（3840×2160）高审美静谧书房第一人称窗景壁纸 + 轻柔实时氛围微粒。
 */
export const STATIC_STUDY_SCENES: FocusSceneDescriptor[] = [
  {
    id: 'study-snow',
    name: '雪山书房',
    subtitle: '雪峰湖光与木屋暖茶 · 雪雾漂浮',
    tag: '雪山',
    kind: 'image',
    imageUrl: 'workbench-media://wallpapers/study-snow.jpg',
    posterUrl: 'workbench-media://wallpapers/study-snow.jpg',
    defaultSoundId: 'forest',
    particlePreset: 'snow',
  },
  {
    id: 'study-sakura',
    name: '京都樱庭',
    subtitle: '春日樱林与池庭抹茶 · 樱瓣轻落',
    tag: '樱庭',
    kind: 'image',
    imageUrl: 'workbench-media://wallpapers/study-sakura.jpg',
    posterUrl: 'workbench-media://wallpapers/study-sakura.jpg',
    defaultSoundId: 'stream',
    particlePreset: 'sakura',
  },
  {
    id: 'study-rain',
    name: '雨山暖灯',
    subtitle: '山谷烟雨与黄铜台灯 · 细雨轻飘',
    tag: '雨景',
    kind: 'image',
    imageUrl: 'workbench-media://wallpapers/study-rain.jpg',
    posterUrl: 'workbench-media://wallpapers/study-rain.jpg',
    defaultSoundId: 'rain',
    particlePreset: 'rain',
  },
  {
    id: 'study-forest',
    name: '晨雾林屋',
    subtitle: '杉林晨光与木桌手冲 · 光尘浮游',
    tag: '森系',
    kind: 'image',
    imageUrl: 'workbench-media://wallpapers/study-forest.jpg',
    posterUrl: 'workbench-media://wallpapers/study-forest.jpg',
    defaultSoundId: 'forest',
    particlePreset: 'sunmotes',
  },
  {
    id: 'study-anime-summer',
    name: '晴夏海窗',
    subtitle: '海滨电车与盛夏流云 · 日光微粒',
    tag: '动漫',
    kind: 'image',
    imageUrl: 'workbench-media://wallpapers/study-anime-summer.jpg',
    posterUrl: 'workbench-media://wallpapers/study-anime-summer.jpg',
    defaultSoundId: 'ocean',
    particlePreset: 'sunmotes',
  },
  {
    id: 'study-anime-night',
    name: '星夜阁楼',
    subtitle: '暮蓝海港与窗台暖猫 · 星芒微闪',
    tag: '夜景',
    kind: 'image',
    imageUrl: 'workbench-media://wallpapers/study-anime-night.jpg',
    posterUrl: 'workbench-media://wallpapers/study-anime-night.jpg',
    defaultSoundId: 'night',
    particlePreset: 'stars',
  },
];

/**
 * B 组：4 款真 4K 30fps（3840×2160）真实摄影 / 超清写实无缝循环动态壁纸。
 */
export const LIVE_AMBIENT_SCENES: FocusSceneDescriptor[] = [
  {
    id: 'live-ocean',
    name: '蓝天碧海',
    subtitle: '广阔碧海与晴空白云 · 真 4K 30fps',
    tag: '碧海',
    kind: 'video',
    videoUrl: 'workbench-media://wallpapers/live-ocean.mp4',
    posterUrl: 'workbench-media://wallpapers/live-ocean.jpg',
    defaultSoundId: 'ocean',
  },
  {
    id: 'live-fuji',
    name: '樱花富士',
    subtitle: '春日樱枝与雪顶富士山 · 真 4K 30fps',
    tag: '富士',
    kind: 'video',
    videoUrl: 'workbench-media://wallpapers/live-fuji.mp4',
    posterUrl: 'workbench-media://wallpapers/live-fuji.jpg',
    defaultSoundId: 'stream',
  },
  {
    id: 'live-meadow',
    name: '晴空草坡',
    subtitle: '蓝天白云与微风绿草坡 · 真 4K 30fps',
    tag: '草坡',
    kind: 'video',
    videoUrl: 'workbench-media://wallpapers/live-meadow.mp4',
    posterUrl: 'workbench-media://wallpapers/live-meadow.jpg',
    defaultSoundId: 'forest',
  },
  {
    id: 'live-autumn',
    name: '金秋静湖',
    subtitle: '金黄秋林与平静湖影 · 真 4K 30fps',
    tag: '秋湖',
    kind: 'video',
    videoUrl: 'workbench-media://wallpapers/live-autumn.mp4',
    posterUrl: 'workbench-media://wallpapers/live-autumn.jpg',
    defaultSoundId: 'stream',
  },
];

/**
 * 全部内置专注场景（6 款 4K 静态书房 + 4 款真 4K 30fps 实拍动态 = 10 款）。
 */
export const BUILTIN_FOCUS_SCENES: FocusSceneDescriptor[] = [
  ...STATIC_STUDY_SCENES,
  ...LIVE_AMBIENT_SCENES,
];

/**
 * 6 款真实自然环境循环录音（离线打包于 resources/media/sounds）。
 */
export const BUILTIN_AMBIENT_SOUNDS: AmbientSoundDescriptor[] = [
  {
    id: 'ocean',
    label: '海浪拍岸',
    subtitle: '真实海边浪涌循环录音',
    emoji: '🌊',
    audioUrl: 'workbench-media://sounds/ocean.mp3',
  },
  {
    id: 'rain',
    label: '窗外细雨',
    subtitle: '温和柔和的真实雨声',
    emoji: '🌧️',
    audioUrl: 'workbench-media://sounds/rain.mp3',
  },
  {
    id: 'stream',
    label: '山涧清泉',
    subtitle: '潺潺溪水自然白噪音',
    emoji: '🏞️',
    audioUrl: 'workbench-media://sounds/stream.mp3',
  },
  {
    id: 'forest',
    label: '林间微风',
    subtitle: '风拂松林的宁静底噪',
    emoji: '🌲',
    audioUrl: 'workbench-media://sounds/forest.mp3',
  },
  {
    id: 'campfire',
    label: '篝火噼啪',
    subtitle: '真实柴火燃烧温暖声',
    emoji: '🔥',
    audioUrl: 'workbench-media://sounds/campfire.mp3',
  },
  {
    id: 'night',
    label: '夏夜虫鸣',
    subtitle: '安静夜晚的田野蛙鸣',
    emoji: '🌙',
    audioUrl: 'workbench-media://sounds/night.mp3',
  },
];

export const LEGACY_SCENE_MAP: Record<string, string> = {
  ocean: 'live-ocean',
  lake: 'live-autumn',
  forest: 'live-meadow',
  alpine: 'study-snow',
  rain: 'study-rain',
  sakura: 'live-fuji',
  starry: 'study-anime-night',
  campfire: 'study-anime-night',
  sunset: 'live-ocean',
  zen: 'study-sakura',
  'study-sunset': 'study-anime-night',
  'study-ocean': 'study-anime-summer',
  'study-autumn': 'study-forest',
  'live-stream': 'live-autumn',
  'live-goldwave': 'live-ocean',
  'live-leaves': 'live-meadow',
  'live-sakura': 'live-fuji',
  'live-rain': 'study-rain',
  'live-starry': 'study-anime-night',
  'live-fire': 'study-anime-night',
};

export function getFocusSceneById(id?: string): FocusSceneDescriptor {
  const mapped = id && LEGACY_SCENE_MAP[id] ? LEGACY_SCENE_MAP[id] : id;
  return BUILTIN_FOCUS_SCENES.find((s) => s.id === mapped) || BUILTIN_FOCUS_SCENES[0];
}

export function getBuiltinSoundById(id?: string): AmbientSoundDescriptor | undefined {
  return BUILTIN_AMBIENT_SOUNDS.find((s) => s.id === id);
}

/**
 * 解析当前设置对应的真实音频 URL（支持 auto 自动匹配、builtin 6 款、custom 用户导入音频、none 静音）。
 */
export function resolveEffectiveSoundUrl(
  ambientSound: string | undefined,
  sceneId: string | undefined,
  customSounds: CustomAudioItem[]
): { url: string | null; label: string } {
  const soundSetting = ambientSound || 'auto';
  if (soundSetting === 'none') {
    return { url: null, label: '静音' };
  }
  if (soundSetting === 'auto' || soundSetting === 'white') {
    if (sceneId?.startsWith('custom:')) {
      return { url: null, label: '视频原声 / 静音' };
    }
    const scene = getFocusSceneById(sceneId);
    const matched = getBuiltinSoundById(scene.defaultSoundId) || BUILTIN_AMBIENT_SOUNDS[0];
    return { url: matched.audioUrl, label: matched.label };
  }
  if (soundSetting.startsWith('custom:')) {
    const found = customSounds.find((s) => s.id === soundSetting);
    if (found) return { url: found.url, label: found.name };
    return { url: null, label: '音频文件缺失' };
  }
  const builtin = getBuiltinSoundById(soundSetting);
  if (builtin) return { url: builtin.audioUrl, label: builtin.label };
  return { url: null, label: '静音' };
}

export interface EffectiveAmbientDescriptor {
  id: string;
  label: string;
  emoji: string;
}

/**
 * 解析当前环境音设置对应的展示信息（支持 auto/white 自动匹配、builtin 6 款、custom 用户音频）。
 */
export function resolveEffectiveAmbientDescriptor(
  ambientSound: string | undefined,
  sceneId: string | undefined,
  customSounds: CustomAudioItem[]
): EffectiveAmbientDescriptor | null {
  const resolved = resolveEffectiveSoundUrl(ambientSound, sceneId, customSounds);
  if (!resolved.url) return null;
  const soundSetting = ambientSound || 'auto';
  if (soundSetting === 'auto' || soundSetting === 'white') {
    if (sceneId?.startsWith('custom:')) return null;
    const scene = getFocusSceneById(sceneId);
    const matched = getBuiltinSoundById(scene.defaultSoundId) || BUILTIN_AMBIENT_SOUNDS[0];
    return { id: matched.id, label: matched.label, emoji: matched.emoji };
  }
  if (soundSetting.startsWith('custom:')) {
    return { id: soundSetting, label: resolved.label, emoji: '🎵' };
  }
  const builtin = getBuiltinSoundById(soundSetting);
  if (builtin) {
    return { id: builtin.id, label: builtin.label, emoji: builtin.emoji };
  }
  return null;
}
