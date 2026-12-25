export interface AmbientAudioDebugState {
  url: string | null;
  paused: boolean;
  volume: number;
  targetVolume: number;
  currentTime: number;
  duration: number;
  readyState: number;
  error: string | null;
}

export interface RealAmbientPlayerOptions {
  onError?: (message: string, url: string | null) => void;
}

interface FadingOutEntry {
  audio: HTMLAudioElement;
  timer: ReturnType<typeof setInterval> | null;
}

/**
 * 真实自然环境录音循环播放器（基于 HTMLAudioElement + 定时器平滑淡入淡出）。
 */
export class RealAmbientPlayer {
  private audio: HTMLAudioElement | null = null;
  private currentUrl: string | null = null;
  private targetVolume = 0.55;
  private fadeTimer: ReturnType<typeof setInterval> | null = null;
  private fadingOut = new Set<FadingOutEntry>();
  private playToken = 0;
  private isStarting = false;
  private lastError: string | null = null;
  private errorHandler: ((ev: Event) => void) | null = null;
  private onError?: (message: string, url: string | null) => void;

  constructor(options?: RealAmbientPlayerOptions) {
    this.onError = options?.onError;
  }

  public setOnError(cb?: (message: string, url: string | null) => void): void {
    this.onError = cb;
  }

  private cancelFade(): void {
    if (this.fadeTimer !== null) {
      globalThis.clearInterval(this.fadeTimer);
      this.fadeTimer = null;
    }
  }

  private killAllFadingOut(): void {
    for (const entry of Array.from(this.fadingOut)) {
      if (entry.timer !== null) {
        globalThis.clearInterval(entry.timer);
        entry.timer = null;
      }
      entry.audio.volume = 0;
      entry.audio.pause();
      entry.audio.src = '';
    }
    this.fadingOut.clear();
  }

  private detachErrorHandler(audio: HTMLAudioElement): void {
    if (this.errorHandler) {
      audio.removeEventListener('error', this.errorHandler);
      this.errorHandler = null;
    }
  }

  private fadeTo(
    audio: HTMLAudioElement,
    toVol: number,
    durationMs: number,
    onDone?: () => void
  ): void {
    this.cancelFade();
    const fromVol = audio.volume;
    const clampedTo = Math.max(0, Math.min(1, toVol));
    if (durationMs <= 0 || Math.abs(clampedTo - fromVol) < 0.005) {
      audio.volume = clampedTo;
      onDone?.();
      return;
    }
    const start = Date.now();
    this.fadeTimer = globalThis.setInterval(() => {
      const p = Math.min(1, (Date.now() - start) / durationMs);
      audio.volume = Math.max(0, Math.min(1, fromVol + (clampedTo - fromVol) * p));
      if (p >= 1) {
        this.cancelFade();
        onDone?.();
      }
    }, 25);
  }

  public play(url: string | null, volume = 0.55): void {
    const clampedVol = Math.max(0, Math.min(1, volume));
    this.targetVolume = clampedVol;

    if (!url) {
      this.stop(220);
      return;
    }

    if (this.audio && this.currentUrl === url) {
      if (this.isStarting) {
        // Already loading/starting the same URL; only update target volume
        return;
      }
      if (!this.audio.paused) {
        this.fadeTo(this.audio, clampedVol, 160);
        return;
      }
      const audio = this.audio;
      const token = ++this.playToken;
      this.isStarting = true;
      this.lastError = null;
      audio.volume = 0;
      audio
        .play()
        .then(() => {
          if (this.audio !== audio || this.playToken !== token) {
            audio.pause();
            audio.src = '';
            return;
          }
          this.isStarting = false;
          this.fadeTo(audio, this.targetVolume, 450);
        })
        .catch((err: unknown) => {
          if (this.audio !== audio || this.playToken !== token) return;
          this.isStarting = false;
          const e = err as { name?: string; message?: string } | null;
          if (e?.name === 'AbortError') return;
          const msg = e?.message || '音频无法播放';
          this.lastError = msg;
          this.onError?.(msg, url);
        });
      return;
    }

    this.stopImmediate();

    const token = ++this.playToken;
    const audio = new Audio(url);
    audio.loop = true;
    audio.preload = 'auto';
    audio.volume = 0;

    const onAudioError = () => {
      if (this.audio !== audio || this.playToken !== token) return;
      this.isStarting = false;
      const mediaErr = audio.error;
      const msg = mediaErr?.message || (mediaErr ? `音频解码/加载失败 (code ${mediaErr.code})` : '音频加载失败');
      this.lastError = msg;
      this.onError?.(msg, url);
    };

    this.errorHandler = onAudioError;
    audio.addEventListener('error', onAudioError);

    this.audio = audio;
    this.currentUrl = url;
    this.lastError = null;
    this.isStarting = true;

    audio
      .play()
      .then(() => {
        if (this.audio !== audio || this.playToken !== token) {
          audio.pause();
          audio.src = '';
          return;
        }
        this.isStarting = false;
        this.fadeTo(audio, this.targetVolume, 450);
      })
      .catch((err: unknown) => {
        if (this.audio !== audio || this.playToken !== token) return;
        this.isStarting = false;
        const e = err as { name?: string; message?: string } | null;
        if (e?.name === 'AbortError') return;
        const msg = e?.message || '音频自动播放失败';
        this.lastError = msg;
        this.onError?.(msg, url);
      });
  }

  public setVolume(volume: number): void {
    const clamped = Math.max(0, Math.min(1, volume));
    this.targetVolume = clamped;
    if (this.audio && !this.audio.paused && !this.isStarting) {
      this.fadeTo(this.audio, clamped, 140);
    }
  }

  public stop(fadeMs = 220): void {
    this.playToken++;
    this.isStarting = false;
    const audio = this.audio;
    if (!audio) {
      // Do NOT cancel already-running fade-out cleanup timers; only force-stop when fadeMs <= 0
      if (fadeMs <= 0) {
        this.killAllFadingOut();
      }
      this.currentUrl = null;
      this.lastError = null;
      return;
    }
    this.cancelFade();
    this.detachErrorHandler(audio);
    this.currentUrl = null;
    this.audio = null;
    this.lastError = null;

    const fromVol = audio.volume;
    if (fadeMs <= 0 || fromVol < 0.005) {
      audio.volume = 0;
      audio.pause();
      audio.src = '';
      return;
    }

    const entry: FadingOutEntry = { audio, timer: null };
    this.fadingOut.add(entry);
    const start = Date.now();
    entry.timer = globalThis.setInterval(() => {
      const p = Math.min(1, (Date.now() - start) / fadeMs);
      audio.volume = Math.max(0, Math.min(1, fromVol * (1 - p)));
      if (p >= 1) {
        if (entry.timer !== null) {
          globalThis.clearInterval(entry.timer);
          entry.timer = null;
        }
        this.fadingOut.delete(entry);
        audio.volume = 0;
        audio.pause();
        audio.src = '';
      }
    }, 25);
  }

  public stopImmediate(): void {
    this.playToken++;
    this.isStarting = false;
    this.cancelFade();
    this.killAllFadingOut();
    const audio = this.audio;
    this.audio = null;
    this.currentUrl = null;
    this.lastError = null;
    if (audio) {
      this.detachErrorHandler(audio);
      audio.volume = 0;
      audio.pause();
      audio.src = '';
    }
  }

  public getActiveUrl(): string | null {
    return this.audio && !this.audio.paused ? this.currentUrl : null;
  }

  public getDebugState(): AmbientAudioDebugState {
    const audio = this.audio;
    if (!audio) {
      return {
        url: null,
        paused: true,
        volume: 0,
        targetVolume: this.targetVolume,
        currentTime: 0,
        duration: 0,
        readyState: 0,
        error: this.lastError,
      };
    }
    const mediaErr = audio.error;
    const error =
      this.lastError ??
      (mediaErr ? mediaErr.message || `MEDIA_ERROR_${mediaErr.code}` : null);
    return {
      url: this.currentUrl,
      paused: audio.paused,
      volume: audio.volume,
      targetVolume: this.targetVolume,
      currentTime: Number.isFinite(audio.currentTime) ? audio.currentTime : 0,
      duration: Number.isFinite(audio.duration) ? audio.duration : 0,
      readyState: audio.readyState ?? 0,
      error,
    };
  }
}
