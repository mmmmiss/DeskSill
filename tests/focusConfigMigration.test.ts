import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let mockUserDataDir = '';
let mockAppDataDir = '';

vi.mock('electron', () => ({
  app: {
    getPath: (name: string) => {
      if (name === 'userData') return mockUserDataDir;
      if (name === 'appData') return mockAppDataDir;
      return path.join(mockUserDataDir, name);
    },
  },
}));

import {
  DEFAULT_STUDY_SCENE_ID,
  FOCUS_UI_VERSION,
  getDefaultConfig,
  loadConfig,
  migrateFocusScreenSettings,
} from '../electron/config';

describe('focusScreen v2 config migration', () => {
  beforeEach(() => {
    mockAppDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'desksill-appdata-test-'));
    mockUserDataDir = path.join(mockAppDataDir, 'DeskSill');
    fs.mkdirSync(mockUserDataDir, { recursive: true });
  });

  afterEach(() => {
    fs.rmSync(mockAppDataDir, { recursive: true, force: true });
  });

  it('defaults accentColor to sky (海屿晴蓝)', () => {
    expect(getDefaultConfig().accentColor).toBe('sky');
  });

  it('migrates v1 builtin scene config to v2 defaults while preserving audio & exit prefs', () => {
    const defaults = getDefaultConfig().focusScreen;
    const { focusScreen, migrated } = migrateFocusScreenSettings(
      {
        autoEnterOnFocus: false,
        sceneId: 'sakura',
        showClock: true,
        showCountdown: true,
        showTopic: false,
        ambientSound: 'rain',
        ambientVolume: 0.72,
        useCustomVideoAudio: false,
        mouseExitSensitivity: 'low',
        overlayDim: 0.24,
      },
      defaults
    );

    expect(migrated).toBe(true);
    expect(focusScreen.focusUiVersion).toBe(FOCUS_UI_VERSION);
    expect(focusScreen.sceneId).toBe(DEFAULT_STUDY_SCENE_ID);
    expect(focusScreen.showClock).toBe(false);
    expect(focusScreen.overlayDim).toBe(0.05);
    expect(focusScreen.wallpaperScope).toBe('study_only');
    expect(focusScreen.hudPosition).toBe('bottom-left');
    // Populated music & DND defaults on v1 -> v2 migration
    expect(focusScreen.dndAutoOnFocus).toBe(false);
    expect(focusScreen.musicTrackId).toBe('serene-view');
    expect(focusScreen.musicVolume).toBe(0.72);
    expect(focusScreen.musicPlayMode).toBe('list');
    // Preserved user preferences
    expect(focusScreen.autoEnterOnFocus).toBe(false);
    expect(focusScreen.showTopic).toBe(false);
    expect(focusScreen.ambientSound).toBe('rain');
    expect(focusScreen.ambientVolume).toBe(0.72);
    expect(focusScreen.useCustomVideoAudio).toBe(false);
    expect(focusScreen.exitMode).toBe('move');
    expect(focusScreen.mouseExitSensitivity).toBe('low');
  });

  it('preserves click exitMode in v2 config', () => {
    const defaults = getDefaultConfig().focusScreen;
    const { focusScreen } = migrateFocusScreenSettings(
      {
        focusUiVersion: 2,
        exitMode: 'click',
      },
      defaults
    );
    expect(focusScreen.exitMode).toBe('click');
  });

  it('preserves custom: wallpaper sceneId during v1 -> v2 migration', () => {
    const defaults = getDefaultConfig().focusScreen;
    const { focusScreen, migrated } = migrateFocusScreenSettings(
      {
        sceneId: 'custom:my-study-room.mp4',
        showClock: true,
        overlayDim: 0.35,
      },
      defaults
    );

    expect(migrated).toBe(true);
    expect(focusScreen.sceneId).toBe('custom:my-study-room.mp4');
    expect(focusScreen.showClock).toBe(false);
    expect(focusScreen.overlayDim).toBe(0.05);
    expect(focusScreen.focusUiVersion).toBe(2);
  });

  it('does not overwrite already-migrated v2 settings except forcing study_only scope', () => {
    const defaults = getDefaultConfig().focusScreen;
    const { focusScreen, migrated } = migrateFocusScreenSettings(
      {
        focusUiVersion: 2,
        sceneId: 'live-ocean',
        wallpaperScope: 'study_only',
        showClock: true,
        hudPosition: 'top-left',
        overlayDim: 0.18,
      },
      defaults
    );

    expect(migrated).toBe(false);
    expect(focusScreen.sceneId).toBe('live-ocean');
    expect(focusScreen.wallpaperScope).toBe('study_only');
    expect(focusScreen.showClock).toBe(true);
    expect(focusScreen.hudPosition).toBe('top-left');
    expect(focusScreen.overlayDim).toBe(0.18);

    const legacyScope = migrateFocusScreenSettings(
      {
        focusUiVersion: 2,
        sceneId: 'live-ocean',
        wallpaperScope: 'global_frosted' as never,
      },
      defaults
    );
    expect(legacyScope.migrated).toBe(true);
    expect(legacyScope.focusScreen.wallpaperScope).toBe('study_only');

    const homeScope = migrateFocusScreenSettings(
      {
        focusUiVersion: 2,
        sceneId: 'study-snow',
        wallpaperScope: 'home_and_study' as never,
      },
      defaults
    );
    expect(homeScope.migrated).toBe(true);
    expect(homeScope.focusScreen.wallpaperScope).toBe('study_only');
  });

  it('loadConfig() persists migrated v2 config to disk once', () => {
    const cfgPath = path.join(mockUserDataDir, 'config.json');
    fs.writeFileSync(
      cfgPath,
      JSON.stringify(
        {
          workspacePath: path.join(mockUserDataDir, 'ws'),
          theme: 'dark',
          focusScreen: {
            sceneId: 'ocean',
            showClock: true,
            overlayDim: 0.28,
            ambientSound: 'campfire',
            ambientVolume: 0.6,
          },
        },
        null,
        2
      ),
      'utf-8'
    );

    const loaded = loadConfig();
    expect(loaded.focusScreen.focusUiVersion).toBe(2);
    expect(loaded.focusScreen.sceneId).toBe('study-snow');
    expect(loaded.focusScreen.showClock).toBe(false);
    expect(loaded.focusScreen.overlayDim).toBe(0.05);
    expect(loaded.focusScreen.ambientSound).toBe('campfire');
    expect(loaded.focusScreen.ambientVolume).toBe(0.6);

    const persisted = JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
    expect(persisted.focusScreen.focusUiVersion).toBe(2);
    expect(persisted.focusScreen.sceneId).toBe('study-snow');
  });

  it('auto-migrates legacy userData config.json when renaming to DeskSill', () => {
    const legacyDir = path.join(mockAppDataDir, '知行工作台');
    fs.mkdirSync(legacyDir, { recursive: true });
    const legacyWorkspace = path.join(mockAppDataDir, 'MyExistingNotes');
    fs.writeFileSync(
      path.join(legacyDir, 'config.json'),
      JSON.stringify(
        {
          workspacePath: legacyWorkspace,
          theme: 'dark',
          accentColor: 'emerald',
          focusScreen: {
            focusUiVersion: 2,
            sceneId: 'live-fuji',
            wallpaperScope: 'study_only',
            ambientSound: 'ocean',
          },
        },
        null,
        2
      ),
      'utf-8'
    );

    const loaded = loadConfig();
    expect(loaded.workspacePath).toBe(legacyWorkspace);
    expect(loaded.theme).toBe('dark');
    expect(loaded.accentColor).toBe('emerald');
    expect(loaded.focusScreen.sceneId).toBe('live-fuji');
    expect(fs.existsSync(path.join(mockUserDataDir, 'config.json'))).toBe(true);
  });
});
