import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BUILTIN_FOCUS_MUSIC,
  buildLocalMusicTracks,
  cycleMusicPlayMode,
  findFocusMusicTrack,
  formatTrackDuration,
  getAllFocusMusicTracks,
  isCustomFocusMusicId,
  resolveNextTrackId,
  shortTrackTitle,
} from '../src/windows/focusMusic';
import { useFocusMusicStore } from '../src/store/useFocusMusicStore';
import { useAppStore } from '../src/store/useAppStore';

describe('focusMusic catalog & helpers', () => {
  it('bundles the exact 7 user-selected built-in tracks with valid workbench-media://music URLs', () => {
    expect(BUILTIN_FOCUS_MUSIC).toHaveLength(7);
    expect(BUILTIN_FOCUS_MUSIC.map((t) => t.code)).toEqual([
      'A2',
      'B3',
      'C1',
      'C2',
      'D1',
      'D2',
      'D3',
    ]);
    expect(BUILTIN_FOCUS_MUSIC.map((t) => t.id)).toEqual([
      'serene-view',
      'possible-dreams',
      'forest-mist',
      'valley-sunset',
      'beautiful-dream',
      'moonlight-lounge',
      'chillax',
    ]);
    for (const track of BUILTIN_FOCUS_MUSIC) {
      expect(track.url).toBe(`workbench-media://music/${track.id}.mp3`);
      expect(track.isLocal).toBe(false);
      expect(track.durationSec).toBeGreaterThan(60);
    }
  });

  it('converts local custom audio items and resolves tracks safely', () => {
    const custom = [
      {
        id: 'custom:rainy-piano.mp3',
        name: 'rainy-piano',
        filename: 'rainy-piano.mp3',
        url: 'workbench-asset://sounds/rainy-piano.mp3',
        sizeBytes: 123456,
      },
    ];
    const localTracks = buildLocalMusicTracks(custom);
    expect(localTracks).toHaveLength(1);
    expect(localTracks[0].isLocal).toBe(true);
    expect(localTracks[0].url).toBe('workbench-asset://sounds/rainy-piano.mp3');

    const all = getAllFocusMusicTracks(custom);
    expect(all).toHaveLength(8);

    expect(findFocusMusicTrack('possible-dreams', custom).code).toBe('B3');
    expect(findFocusMusicTrack('custom:rainy-piano.mp3', custom).title).toBe('rainy-piano');
    expect(findFocusMusicTrack('custom:missing.mp3', custom).id).toBe('serene-view');
    expect(findFocusMusicTrack(undefined, custom).id).toBe('serene-view');
    expect(isCustomFocusMusicId('custom:rainy-piano.mp3')).toBe(true);
    expect(isCustomFocusMusicId('local:rainy-piano.mp3')).toBe(false);
    expect(isCustomFocusMusicId('serene-view')).toBe(false);
    expect(isCustomFocusMusicId(undefined)).toBe(false);
  });

  it('cycles play modes and resolves list / single / shuffle track navigation', () => {
    expect(cycleMusicPlayMode('list')).toBe('single');
    expect(cycleMusicPlayMode('single')).toBe('shuffle');
    expect(cycleMusicPlayMode('shuffle')).toBe('list');

    expect(resolveNextTrackId(BUILTIN_FOCUS_MUSIC, 'chillax', 'list', 1)).toBe('serene-view');
    expect(resolveNextTrackId(BUILTIN_FOCUS_MUSIC, 'serene-view', 'list', -1)).toBe('chillax');
    expect(resolveNextTrackId(BUILTIN_FOCUS_MUSIC, 'serene-view', 'single', 1)).toBe(
      'possible-dreams'
    );

    // Shuffle never repeats current track when multiple tracks exist
    const picked = resolveNextTrackId(BUILTIN_FOCUS_MUSIC, 'serene-view', 'shuffle', 1, () => 0);
    expect(picked).toBe('possible-dreams');
  });

  it('formats durations and short titles cleanly', () => {
    expect(formatTrackDuration(114)).toBe('1:54');
    expect(formatTrackDuration(0)).toBe('--:--');
    expect(formatTrackDuration(Number.NaN)).toBe('--:--');
    expect(shortTrackTitle('宁静远景 · 清透低拍')).toBe('宁静远景');
    expect(shortTrackTitle('LocalTrack')).toBe('LocalTrack');
  });
});

class MockMusicAudio {
  public src = '';
  public preload = 'none';
  public volume = 1;
  public paused = true;
  public currentTime = 0;
  public duration = 120;
  public error: { message?: string } | null = null;
  private listeners = new Map<string, Set<() => void>>();

  public addEventListener(type: string, cb: () => void): void {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(cb);
  }
  public play(): Promise<void> {
    this.paused = false;
    this.listeners.get('play')?.forEach((fn) => fn());
    return Promise.resolve();
  }
  public pause(): void {
    this.paused = true;
    this.listeners.get('pause')?.forEach((fn) => fn());
  }
  public emitEnded(): void {
    this.listeners.get('ended')?.forEach((fn) => fn());
  }
  public emitLoadedMetadata(): void {
    this.listeners.get('loadedmetadata')?.forEach((fn) => fn());
  }
  public static instances: MockMusicAudio[] = [];
  constructor() {
    MockMusicAudio.instances.push(this);
  }
}

describe('useFocusMusicStore', () => {
  beforeEach(() => {
    MockMusicAudio.instances = [];
    vi.stubGlobal('Audio', MockMusicAudio as unknown as typeof Audio);
    useFocusMusicStore.getState().resetForTests();
    useAppStore.setState({
      customSounds: [
        {
          id: 'custom:my-track.mp3',
          name: 'my-track',
          filename: 'my-track.mp3',
          url: 'workbench-asset://sounds/my-track.mp3',
          sizeBytes: 2048,
        },
      ],
    });
  });

  afterEach(() => {
    useFocusMusicStore.getState().resetForTests();
    vi.unstubAllGlobals();
  });

  it('falls back safely to the first built-in track when the playing local track is removed', () => {
    const store = useFocusMusicStore.getState();
    store.selectTrack('custom:my-track.mp3', true);
    expect(useFocusMusicStore.getState().currentTrackId).toBe('custom:my-track.mp3');
    expect(useFocusMusicStore.getState().playing).toBe(true);

    store.handleLocalTrackRemoved('custom:my-track.mp3');
    expect(useFocusMusicStore.getState().currentTrackId).toBe('serene-view');
    expect(useFocusMusicStore.getState().playing).toBe(true);
  });

  it('ignores AbortError from a superseded rapid selectTrack call', async () => {
    let rejectFirst!: (err: Error) => void;
    const origPlay = MockMusicAudio.prototype.play;
    let callIdx = 0;
    MockMusicAudio.prototype.play = function (this: MockMusicAudio) {
      callIdx++;
      if (callIdx === 1) {
        return new Promise<void>((_res, rej) => {
          rejectFirst = rej;
        });
      }
      return origPlay.call(this);
    };

    try {
      const store = useFocusMusicStore.getState();
      store.selectTrack('serene-view', true);
      store.selectTrack('possible-dreams', true);

      const abortErr = Object.assign(new Error('Aborted'), { name: 'AbortError' });
      rejectFirst(abortErr);
      await Promise.resolve();
      await Promise.resolve();

      expect(useFocusMusicStore.getState().currentTrackId).toBe('possible-dreams');
      expect(useFocusMusicStore.getState().playing).toBe(true);
      expect(useFocusMusicStore.getState().error).toBeNull();
    } finally {
      MockMusicAudio.prototype.play = origPlay;
    }
  });

  it('applies seek() queued before loadedmetadata once metadata arrives', () => {
    const store = useFocusMusicStore.getState();
    store.seek(45);
    expect(useFocusMusicStore.getState().currentTime).toBe(45);

    store.selectTrack('serene-view', false);
    // Reset queue scenario: seek while duration is NaN on created audio
    const el = MockMusicAudio.instances[0];
    el.duration = Number.NaN;
    store.seek(45);
    el.duration = 114;
    el.emitLoadedMetadata();

    expect(el.currentTime).toBe(45);
    expect(useFocusMusicStore.getState().currentTime).toBe(45);
    expect(useFocusMusicStore.getState().duration).toBe(114);
  });

  it('pauses active audio when selectTrack(sameId, false) is called', () => {
    const store = useFocusMusicStore.getState();
    store.selectTrack('serene-view', true);
    const el = MockMusicAudio.instances[0];
    expect(el.paused).toBe(false);

    store.selectTrack('serene-view', false);
    expect(el.paused).toBe(true);
    expect(useFocusMusicStore.getState().playing).toBe(false);
  });

  it('loops current track on ended in single mode and advances in list mode', () => {
    const store = useFocusMusicStore.getState();
    store.selectTrack('serene-view', true);
    const el = MockMusicAudio.instances[0];

    // Switch list -> single
    store.cyclePlayMode();
    expect(useFocusMusicStore.getState().playMode).toBe('single');
    el.currentTime = 99;
    el.emitEnded();
    expect(useFocusMusicStore.getState().currentTrackId).toBe('serene-view');
    expect(el.currentTime).toBe(0);
    expect(useFocusMusicStore.getState().playing).toBe(true);

    // Switch single -> shuffle -> list
    store.cyclePlayMode();
    store.cyclePlayMode();
    expect(useFocusMusicStore.getState().playMode).toBe('list');
    el.emitEnded();
    expect(useFocusMusicStore.getState().currentTrackId).toBe('possible-dreams');
    expect(useFocusMusicStore.getState().playing).toBe(true);
  });

  it('rehydrates a persisted custom local track once customSounds finishes loading unless user interacted', () => {
    useAppStore.setState({ customSounds: [] });
    const store = useFocusMusicStore.getState();
    const cfg = {
      musicTrackId: 'custom:my-track.mp3',
      musicVolume: 0.5,
      musicPlayMode: 'list' as const,
    } as Parameters<typeof store.hydrateFromConfig>[0];

    // Before customSounds arrives, falls back to default
    store.hydrateFromConfig(cfg);
    expect(useFocusMusicStore.getState().currentTrackId).toBe('serene-view');

    // Once customSounds arrives, restores the persisted custom track
    useAppStore.setState({
      customSounds: [
        {
          id: 'custom:my-track.mp3',
          name: 'my-track',
          filename: 'my-track.mp3',
          url: 'workbench-asset://sounds/my-track.mp3',
          sizeBytes: 2048,
        },
      ],
    });
    store.rehydrateCustomTrackFromConfig(cfg);
    expect(useFocusMusicStore.getState().currentTrackId).toBe('custom:my-track.mp3');

    // Does not override after explicit user selection
    store.selectTrack('possible-dreams', false);
    store.rehydrateCustomTrackFromConfig(cfg);
    expect(useFocusMusicStore.getState().currentTrackId).toBe('possible-dreams');
  });
});
