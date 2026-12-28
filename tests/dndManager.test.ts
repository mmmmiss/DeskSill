import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DndManager,
  mapProcessToFriendlyName,
  normalizeExcludePids,
  parseRecoveryFile,
  readRecoveryFile,
  removeRecoveryFile,
  writeRecoveryFile,
} from '../electron/services/dndManager';
import { useAppStore } from '../src/store/useAppStore';
import { usePomodoroStore } from '../src/store/usePomodoroStore';

describe('dndManager helpers & cross-platform fallback', () => {
  let tmpDir = '';

  afterEach(() => {
    if (tmpDir) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      tmpDir = '';
    }
  });

  it('maps common Windows process names to friendly Chinese labels', () => {
    expect(mapProcessToFriendlyName('WeChat.exe')).toBe('微信');
    expect(mapProcessToFriendlyName('Weixin')).toBe('微信');
    expect(mapProcessToFriendlyName('QQ')).toBe('QQ');
    expect(mapProcessToFriendlyName('Feishu')).toBe('飞书');
    expect(mapProcessToFriendlyName('DingTalk.exe')).toBe('钉钉');
    expect(mapProcessToFriendlyName('msedge')).toBe('Edge');
    expect(mapProcessToFriendlyName('chrome.exe')).toBe('Chrome');
    expect(mapProcessToFriendlyName('Anything', true)).toBe('系统提示音');
    expect(mapProcessToFriendlyName('CustomApp.exe')).toBe('CustomApp');
  });

  it('normalizes excluded PIDs and strips invalid/duplicate entries', () => {
    expect(normalizeExcludePids([123, 0, -5, 123, 456, Number.NaN, 12.5])).toEqual([123, 456]);
  });

  it('round-trips and safely parses recovery JSON files', () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'desksill-dnd-test-'));
    const file = path.join(tmpDir, 'dnd-recovery.json');

    expect(parseRecoveryFile('not json')).toEqual([]);
    expect(parseRecoveryFile('{"sessionIds":[1,"ok",""]}')).toEqual(['ok']);

    writeRecoveryFile(file, ['session-a', 'session-b']);
    expect(readRecoveryFile(file)).toEqual(['session-a', 'session-b']);

    writeRecoveryFile(file, []);
    expect(fs.existsSync(file)).toBe(false);

    writeRecoveryFile(file, ['session-c']);
    removeRecoveryFile(file);
    expect(fs.existsSync(file)).toBe(false);
  });

  it('degrades gracefully on macOS without throwing or faking muted state', async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'desksill-dnd-mac-'));
    const mgr = new DndManager({
      recoveryFilePath: path.join(tmpDir, 'dnd-recovery.json'),
      getExcludePids: () => [process.pid],
      platform: 'darwin',
    });

    expect(mgr.isSupported()).toBe(false);
    expect(mgr.getStatus().supported).toBe(false);
    expect(mgr.getStatus().enabled).toBe(false);

    const status = await mgr.setEnabled(true);
    expect(status.enabled).toBe(false);
    expect(status.supported).toBe(false);
    expect(status.mutedApps).toEqual([]);
    expect(status.error).toContain('macOS');

    await mgr.dispose();
  });

  it('writes recovery file cleanly without leaving .tmp files behind', () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'desksill-dnd-tmp-'));
    const file = path.join(tmpDir, 'dnd-recovery.json');
    writeRecoveryFile(file, ['s1', 's2']);
    expect(readRecoveryFile(file)).toEqual(['s1', 's2']);
    const leftovers = fs.readdirSync(tmpDir).filter((f) => f.endsWith('.tmp'));
    expect(leftovers).toEqual([]);
  });

  it('keeps recovery file on disk when setEnabled(true) rollback restore fails', async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'desksill-dnd-rollback-'));
    const file = path.join(tmpDir, 'dnd-recovery.json');
    const mgr = new DndManager({
      recoveryFilePath: file,
      getExcludePids: () => [process.pid],
      platform: 'win32',
    });

    // Simulate partially muted sessions saved before a later failure
    const internal = mgr as unknown as {
      trackedSessionIds: string[];
      applyMuteSweep: () => Promise<void>;
      sendCommand: (payload: Record<string, unknown>, timeoutMs?: number) => Promise<unknown>;
    };
    internal.applyMuteSweep = async () => {
      internal.trackedSessionIds = ['sess-keep-1'];
      writeRecoveryFile(file, ['sess-keep-1']);
      throw new Error('sweep failed');
    };
    internal.sendCommand = async () => {
      throw new Error('restore failed');
    };

    const status = await mgr.setEnabled(true);
    expect(status.enabled).toBe(false);
    expect(status.error).toContain('sweep failed');
    expect(fs.existsSync(file)).toBe(true);
    expect(readRecoveryFile(file)).toEqual(['sess-keep-1']);
    expect(internal.trackedSessionIds).toEqual(['sess-keep-1']);
  });
});

describe('usePomodoroStore auto-DND lifecycle', () => {
  afterEach(() => {
    usePomodoroStore.getState().reset();
    vi.unstubAllGlobals();
  });

  it('activates auto DND on focus start and releases on reset/skip without overriding manual DND', async () => {
    const setDndEnabled = vi.fn(async (enabled: boolean) => ({
      enabled,
      supported: true,
      platform: 'win32',
      mutedApps: enabled ? ['微信'] : [],
    }));
    vi.stubGlobal('window', {
      setInterval: vi.fn(() => 1),
      clearInterval: vi.fn(),
      workbenchAPI: {
        system: {
          syncPomodoroState: vi.fn(),
          setDndEnabled,
        },
      },
    });

    useAppStore.setState({
      config: {
        workspacePath: '/tmp/ws',
        theme: 'light',
        closeToTray: true,
        accentColor: 'sky',
        enabledModules: ['pomodoro'],
        disabledPlugins: [],
        pomodoro: {
          focusMinutes: 25,
          shortBreakMinutes: 5,
          longBreakMinutes: 15,
          longBreakInterval: 4,
          autoStartBreak: false,
          autoStartFocus: false,
          soundEnabled: true,
          notificationEnabled: true,
        },
        focusScreen: {
          autoEnterOnFocus: false,
          sceneId: 'study-snow',
          wallpaperScope: 'study_only',
          showClock: false,
          showCountdown: true,
          showTopic: true,
          hudPosition: 'bottom-left',
          ambientSound: 'none',
          ambientVolume: 0.45,
          useCustomVideoAudio: true,
          mouseExitSensitivity: 'medium',
          overlayDim: 0.05,
          dndAutoOnFocus: true,
        },
        dashboard: { showKpi: true, cards: [] },
        updates: {
          autoCheck: true,
          skippedVersion: null,
          lastCheckedAt: null,
          downloadSource: 'auto',
        },
      },
      dndStatus: { enabled: false, supported: true, platform: 'win32', mutedApps: [] },
      dndAutoActivated: false,
    });

    usePomodoroStore.getState().setMode('focus');
    usePomodoroStore.getState().start();
    await Promise.resolve();
    expect(setDndEnabled).toHaveBeenCalledWith(true);
    expect(useAppStore.getState().dndAutoActivated).toBe(true);
    expect(useAppStore.getState().dndStatus.enabled).toBe(true);

    // reset() releases auto DND
    usePomodoroStore.getState().reset();
    await Promise.resolve();
    expect(setDndEnabled).toHaveBeenCalledWith(false);
    expect(useAppStore.getState().dndStatus.enabled).toBe(false);

    // Start again, then skip() also releases auto DND
    usePomodoroStore.getState().start();
    await Promise.resolve();
    expect(useAppStore.getState().dndStatus.enabled).toBe(true);
    usePomodoroStore.getState().skip();
    await Promise.resolve();
    expect(useAppStore.getState().dndStatus.enabled).toBe(false);

    // Manual DND (dndAutoActivated: false) must NOT be disabled by reset()
    setDndEnabled.mockClear();
    useAppStore.setState({
      dndStatus: { enabled: true, supported: true, platform: 'win32', mutedApps: ['微信'] },
      dndAutoActivated: false,
    });
    usePomodoroStore.getState().setMode('focus');
    usePomodoroStore.getState().start();
    usePomodoroStore.getState().reset();
    await Promise.resolve();
    expect(setDndEnabled).not.toHaveBeenCalled();
    expect(useAppStore.getState().dndStatus.enabled).toBe(true);
  });
});
