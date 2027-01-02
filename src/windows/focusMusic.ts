import type { CustomAudioItem, FocusMusicPlayMode } from '../types/workbench';

export interface FocusMusicTrack {
  id: string;
  code?: string;
  title: string;
  artist: string;
  genre: string;
  durationSec: number;
  url: string;
  isLocal: boolean;
  filename?: string;
}

/**
 * 用户精选的 7 首内置专注纯音乐（Mixkit Stock Music Free License，随 resources/media/music 离线分发）。
 */
export const BUILTIN_FOCUS_MUSIC: FocusMusicTrack[] = [
  {
    id: 'serene-view',
    code: 'A2',
    title: '宁静远景 · 清透低拍',
    artist: 'Serene View · Arulo',
    genre: 'Lo-Fi & Chillout',
    durationSec: 114,
    url: 'workbench-media://music/serene-view.mp3',
    isLocal: false,
  },
  {
    id: 'possible-dreams',
    code: 'B3',
    title: '微光之梦 · 轻柔古典',
    artist: 'Possible Dreams · Eugenio Mininni',
    genre: '静谧纯钢琴',
    durationSec: 159,
    url: 'workbench-media://music/possible-dreams.mp3',
    isLocal: false,
  },
  {
    id: 'forest-mist',
    code: 'C1',
    title: '林雾低语 · 森林空灵',
    artist: 'Forest Mist Whispers · Alejandro Magaña',
    genre: '空灵自然冥想',
    durationSec: 151,
    url: 'workbench-media://music/forest-mist.mp3',
    isLocal: false,
  },
  {
    id: 'valley-sunset',
    code: 'C2',
    title: '山谷落日 · 暮色铺底',
    artist: 'Valley Sunset · Alejandro Magaña',
    genre: '空灵氛围乐',
    durationSec: 134,
    url: 'workbench-media://music/valley-sunset.mp3',
    isLocal: false,
  },
  {
    id: 'beautiful-dream',
    code: 'D1',
    title: '暖梦轻爵 · 钢琴三重奏',
    artist: 'Beautiful Dream · Diego Nava',
    genre: '深夜咖啡馆爵士',
    durationSec: 97,
    url: 'workbench-media://music/beautiful-dream.mp3',
    isLocal: false,
  },
  {
    id: 'moonlight-lounge',
    code: 'D2',
    title: '月下漫想 · 深夜小调',
    artist: 'Lounging By Moonlight · Ahjay Stelino',
    genre: '深夜小调爵士',
    durationSec: 94,
    url: 'workbench-media://music/moonlight-lounge.mp3',
    isLocal: false,
  },
  {
    id: 'chillax',
    code: 'D3',
    title: '松弛时刻 · 新世纪疗愈',
    artist: 'Chillax · Francisco Alvear',
    genre: '新世纪疗愈',
    durationSec: 144,
    url: 'workbench-media://music/chillax.mp3',
    isLocal: false,
  },
];

export const DEFAULT_FOCUS_MUSIC_ID = BUILTIN_FOCUS_MUSIC[0].id;

export function buildLocalMusicTracks(customSounds: CustomAudioItem[]): FocusMusicTrack[] {
  return customSounds.map((item) => ({
    id: item.id,
    title: item.name,
    artist: '本地导入音频',
    genre: '本地歌单',
    durationSec: 0,
    url: item.url,
    isLocal: true,
    filename: item.filename,
  }));
}

export function getAllFocusMusicTracks(customSounds: CustomAudioItem[]): FocusMusicTrack[] {
  return [...BUILTIN_FOCUS_MUSIC, ...buildLocalMusicTracks(customSounds)];
}

export function isCustomFocusMusicId(id: string | undefined | null): boolean {
  return typeof id === 'string' && id.startsWith('custom:');
}

export function findFocusMusicTrack(
  id: string | undefined,
  customSounds: CustomAudioItem[]
): FocusMusicTrack {
  if (id) {
    const builtin = BUILTIN_FOCUS_MUSIC.find((t) => t.id === id);
    if (builtin) return builtin;
    if (isCustomFocusMusicId(id)) {
      const local = customSounds.find((s) => s.id === id);
      if (local) return buildLocalMusicTracks([local])[0];
    }
  }
  return BUILTIN_FOCUS_MUSIC[0];
}

export function formatTrackDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '--:--';
  const s = Math.floor(sec);
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

export function shortTrackTitle(title: string): string {
  const part = title.split('·')[0]?.trim();
  return part || title;
}

export function cycleMusicPlayMode(current: FocusMusicPlayMode): FocusMusicPlayMode {
  if (current === 'list') return 'single';
  if (current === 'single') return 'shuffle';
  return 'list';
}

export function getPlayModeLabel(mode: FocusMusicPlayMode): string {
  if (mode === 'single') return '单曲循环';
  if (mode === 'shuffle') return '随机播放';
  return '列表循环';
}

export function resolveNextTrackId(
  tracks: FocusMusicTrack[],
  currentId: string,
  playMode: FocusMusicPlayMode,
  direction: 1 | -1,
  randomFn: () => number = Math.random
): string {
  if (tracks.length === 0) return DEFAULT_FOCUS_MUSIC_ID;
  if (tracks.length === 1) return tracks[0].id;

  const curIdx = Math.max(
    0,
    tracks.findIndex((t) => t.id === currentId)
  );

  if (playMode === 'shuffle') {
    let nextIdx = Math.floor(randomFn() * tracks.length);
    if (nextIdx >= tracks.length) nextIdx = tracks.length - 1;
    if (nextIdx === curIdx) {
      nextIdx = (curIdx + 1) % tracks.length;
    }
    return tracks[nextIdx].id;
  }

  // list or single manual skip advances sequentially
  const nextIdx = (curIdx + direction + tracks.length) % tracks.length;
  return tracks[nextIdx].id;
}
