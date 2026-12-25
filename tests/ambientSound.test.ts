import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RealAmbientPlayer } from '../src/core/ambientSound';
import {
  BUILTIN_FOCUS_SCENES,
  getFocusSceneById,
  LEGACY_SCENE_MAP,
  LIVE_AMBIENT_SCENES,
  resolveEffectiveSoundUrl,
  STATIC_STUDY_SCENES,
} from '../src/windows/focusScenes';

class MockAudioElement {
  public src: string;
  public loop = false;
  public preload = 'none';
  public volume = 1;
  public paused = true;
  public currentTime = 0;
  public duration = 120;
  public readyState = 4;
  public error: { code: number; message: string } | null = null;
  public playCalls = 0;
  public pauseCalls = 0;
  private listeners = new Map<string, Set<(ev: unknown) => void>>();
  public playImpl: () => Promise<void> = () => {
    this.paused = false;
    return Promise.resolve();
  };

  constructor(url = '') {
    this.src = url;
    MockAudioElement.instances.push(this);
  }

  public addEventListener(type: string, cb: (ev: unknown) => void): void {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(cb);
  }

  public removeEventListener(type: string, cb: (ev: unknown) => void): void {
    this.listeners.get(type)?.delete(cb);
  }

  public emit(type: string, ev: unknown = {}): void {
    for (const cb of Array.from(this.listeners.get(type) ?? [])) {
      cb(ev);
    }
  }

  public play(): Promise<void> {
    this.playCalls++;
    return this.playImpl();
  }

  public pause(): void {
    this.paused = true;
    this.pauseCalls++;
  }

  public static instances: MockAudioElement[] = [];
}

describe('resolveEffectiveSoundUrl', () => {
  const customSounds = [
    {
      id: 'custom:lofi.mp3',
      name: 'lofi',
      filename: 'lofi.mp3',
      url: 'workbench-asset://sounds/lofi.mp3',
      sizeBytes: 1024,
    },
  ];

  it('resolves auto mode to builtin scene default sound', () => {
    expect(resolveEffectiveSoundUrl('auto', 'study-snow', customSounds)).toEqual({
      url: 'workbench-media://sounds/forest.mp3',
      label: '林间微风',
    });
    expect(resolveEffectiveSoundUrl('auto', 'sakura', customSounds)).toEqual({
      url: 'workbench-media://sounds/stream.mp3',
      label: '山涧清泉',
    });
    expect(resolveEffectiveSoundUrl('auto', 'rain', customSounds)).toEqual({
      url: 'workbench-media://sounds/rain.mp3',
      label: '窗外细雨',
    });
    expect(resolveEffectiveSoundUrl('auto', 'live-fuji', customSounds)).toEqual({
      url: 'workbench-media://sounds/stream.mp3',
      label: '山涧清泉',
    });
    expect(resolveEffectiveSoundUrl('auto', 'live-meadow', customSounds)).toEqual({
      url: 'workbench-media://sounds/forest.mp3',
      label: '林间微风',
    });
    expect(resolveEffectiveSoundUrl('auto', 'live-autumn', customSounds)).toEqual({
      url: 'workbench-media://sounds/stream.mp3',
      label: '山涧清泉',
    });
  });

  it('exposes 6 static 4K study scenes, 4 live 4K60 scenes, and complete legacy mapping', () => {
    expect(STATIC_STUDY_SCENES).toHaveLength(6);
    expect(STATIC_STUDY_SCENES.every((s) => s.kind === 'image' && Boolean(s.imageUrl))).toBe(true);
    expect(LIVE_AMBIENT_SCENES).toHaveLength(4);
    expect(LIVE_AMBIENT_SCENES.every((s) => s.kind === 'video' && Boolean(s.videoUrl))).toBe(true);
    expect(BUILTIN_FOCUS_SCENES).toHaveLength(10);

    expect(LEGACY_SCENE_MAP.ocean).toBe('live-ocean');
    expect(LEGACY_SCENE_MAP.lake).toBe('live-autumn');
    expect(LEGACY_SCENE_MAP.forest).toBe('live-meadow');
    expect(LEGACY_SCENE_MAP.alpine).toBe('study-snow');
    expect(LEGACY_SCENE_MAP.rain).toBe('study-rain');
    expect(LEGACY_SCENE_MAP.sakura).toBe('live-fuji');
    expect(LEGACY_SCENE_MAP.starry).toBe('study-anime-night');
    expect(LEGACY_SCENE_MAP.campfire).toBe('study-anime-night');
    expect(LEGACY_SCENE_MAP.sunset).toBe('live-ocean');
    expect(LEGACY_SCENE_MAP.zen).toBe('study-sakura');
    expect(LEGACY_SCENE_MAP['study-sunset']).toBe('study-anime-night');
    expect(LEGACY_SCENE_MAP['study-ocean']).toBe('study-anime-summer');
    expect(LEGACY_SCENE_MAP['study-autumn']).toBe('study-forest');
    expect(LEGACY_SCENE_MAP['live-stream']).toBe('live-autumn');
    expect(LEGACY_SCENE_MAP['live-goldwave']).toBe('live-ocean');
    expect(LEGACY_SCENE_MAP['live-leaves']).toBe('live-meadow');
    expect(LEGACY_SCENE_MAP['live-sakura']).toBe('live-fuji');
    expect(LEGACY_SCENE_MAP['live-rain']).toBe('study-rain');
    expect(LEGACY_SCENE_MAP['live-starry']).toBe('study-anime-night');
    expect(LEGACY_SCENE_MAP['live-fire']).toBe('study-anime-night');

    expect(getFocusSceneById('ocean').id).toBe('live-ocean');
    expect(getFocusSceneById('live-fuji').id).toBe('live-fuji');
    expect(getFocusSceneById('live-stream').id).toBe('live-autumn');
    expect(getFocusSceneById('sakura').id).toBe('live-fuji');
    expect(getFocusSceneById('unknown-id').id).toBe('study-snow');
  });

  it('handles none, custom video auto, builtin sound, and custom sound', () => {
    expect(resolveEffectiveSoundUrl('none', 'ocean', customSounds).url).toBeNull();
    expect(resolveEffectiveSoundUrl('auto', 'custom:demo.mp4', customSounds).url).toBeNull();
    expect(resolveEffectiveSoundUrl('campfire', 'ocean', customSounds)).toEqual({
      url: 'workbench-media://sounds/campfire.mp3',
      label: '篝火噼啪',
    });
    expect(resolveEffectiveSoundUrl('custom:lofi.mp3', 'ocean', customSounds)).toEqual({
      url: 'workbench-asset://sounds/lofi.mp3',
      label: 'lofi',
    });
    expect(resolveEffectiveSoundUrl('custom:missing.mp3', 'ocean', customSounds)).toEqual({
      url: null,
      label: '音频文件缺失',
    });
  });
});

describe('RealAmbientPlayer', () => {
  beforeEach(() => {
    MockAudioElement.instances = [];
    vi.useFakeTimers();
    vi.stubGlobal('Audio', MockAudioElement as unknown as typeof Audio);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('fades in via interval timer and does not restart play() for same URL', async () => {
    const player = new RealAmbientPlayer();
    player.play('workbench-media://sounds/stream.mp3', 0.6);

    const first = MockAudioElement.instances[0];
    expect(first.loop).toBe(true);
    expect(first.volume).toBe(0);
    expect(first.playCalls).toBe(1);

    // Calling play() again with same URL while starting must not trigger second play()
    player.play('workbench-media://sounds/stream.mp3', 0.8);
    expect(first.playCalls).toBe(1);

    await Promise.resolve();
    vi.advanceTimersByTime(600);

    expect(first.volume).toBeCloseTo(0.8, 2);
    expect(player.getDebugState().paused).toBe(false);
    expect(player.getDebugState().volume).toBeCloseTo(0.8, 2);

    // Calling play() again with same URL while playing adjusts volume without restarting
    player.play('workbench-media://sounds/stream.mp3', 0.4);
    expect(first.playCalls).toBe(1);
    vi.advanceTimersByTime(300);
    expect(first.volume).toBeCloseTo(0.4, 2);
  });

  it('prevents stale play() resolution race via playToken', async () => {
    let resolveFirst!: () => void;
    const player = new RealAmbientPlayer();

    const origPlay = MockAudioElement.prototype.play;
    MockAudioElement.prototype.play = function (this: MockAudioElement) {
      if (MockAudioElement.instances.length === 1) {
        this.playCalls++;
        return new Promise<void>((res) => {
          resolveFirst = () => {
            this.paused = false;
            res();
          };
        });
      }
      return origPlay.call(this);
    };

    try {
      player.play('workbench-media://sounds/ocean.mp3', 0.7);
      const first = MockAudioElement.instances[0];

      // Switch immediately before first play resolves
      player.play('workbench-media://sounds/rain.mp3', 0.5);
      const second = MockAudioElement.instances[1];

      // Late resolution of first audio must be ignored
      resolveFirst();
      await Promise.resolve();
      await Promise.resolve();
      vi.advanceTimersByTime(600);

      expect(first.src).toBe('');
      expect(second.volume).toBeCloseTo(0.5, 2);
      expect(player.getActiveUrl()).toBe('workbench-media://sounds/rain.mp3');
    } finally {
      MockAudioElement.prototype.play = origPlay;
    }
  });

  it('detaches error listener before clearing src on stop/stopImmediate', async () => {
    const onError = vi.fn();
    const player = new RealAmbientPlayer({ onError });

    player.play('workbench-media://sounds/ocean.mp3', 0.5);
    const first = MockAudioElement.instances[0];
    await Promise.resolve();

    player.stop(100);
    vi.advanceTimersByTime(200);
    // Simulate browser firing error after src is cleared
    first.error = { code: 4, message: 'MEDIA_ERR_SRC_NOT_SUPPORTED' };
    first.emit('error');

    expect(onError).not.toHaveBeenCalled();
    expect(player.getDebugState().error).toBeNull();

    // Real error while active should be reported
    player.play('workbench-media://sounds/bad.mp3', 0.5);
    const second = MockAudioElement.instances[1];
    second.error = { code: 4, message: 'Decode error' };
    second.emit('error');

    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith('Decode error', 'workbench-media://sounds/bad.mp3');
    expect(player.getDebugState().error).toBe('Decode error');

    player.stopImmediate();
    second.emit('error');
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it('completes fade-out and pauses audio even when stop() is called repeatedly', async () => {
    const player = new RealAmbientPlayer();
    player.play('workbench-media://sounds/ocean.mp3', 0.7);
    const first = MockAudioElement.instances[0];
    await Promise.resolve();
    vi.advanceTimersByTime(500);
    expect(first.paused).toBe(false);

    // Simulate two back-to-back renders calling stop(220) within 10ms
    player.stop(220);
    vi.advanceTimersByTime(10);
    player.stop(220);
    vi.advanceTimersByTime(300);

    expect(first.paused).toBe(true);
    expect(first.volume).toBe(0);
    expect(first.src).toBe('');
  });

  it('immediately kills fading-out audio when play() or stopImmediate() is called mid-fade', async () => {
    const player = new RealAmbientPlayer();
    player.play('workbench-media://sounds/ocean.mp3', 0.7);
    const first = MockAudioElement.instances[0];
    await Promise.resolve();
    vi.advanceTimersByTime(500);

    player.stop(220);
    vi.advanceTimersByTime(50);
    expect(first.paused).toBe(false);

    player.play('workbench-media://sounds/rain.mp3', 0.5);
    const second = MockAudioElement.instances[1];
    expect(first.paused).toBe(true);
    expect(first.volume).toBe(0);
    expect(first.src).toBe('');

    await Promise.resolve();
    vi.advanceTimersByTime(500);
    expect(second.paused).toBe(false);

    player.stop(220);
    vi.advanceTimersByTime(50);
    player.stopImmediate();
    expect(second.paused).toBe(true);
    expect(second.volume).toBe(0);
    expect(second.src).toBe('');
  });
});
