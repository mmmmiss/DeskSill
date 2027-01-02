import fs from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, dialog, Menu, nativeImage, nativeTheme, net, protocol, screen, shell, Tray } from 'electron';
import { pathToFileURL } from 'node:url';
import { loadConfig, type AccentPreset, type FocusScreenSettings } from './config';
import { closeDatabase, getDb, initDatabase } from './db/database';
import { registerAllIpc } from './ipc';
import { seedExamplePluginsIfNeeded } from './plugins/builtinExamples';
import {
  buildPluginCsp,
  hasSensitiveReadPermission,
  isPluginActiveDocPath,
  isPluginHtmlEntryPath,
} from './plugins/pluginCsp';
import {
  getPluginSdkScript,
  injectPluginHtmlHead,
  isPluginAccentPreset,
} from './plugins/sdkRuntime';
import { DndManager } from './services/dndManager';
import { UpdaterService } from './services/updaterService';
import { initializeWorkspaceData, resolveSafeSubPath } from './workspace';

// Allow autoplay of ambient audio and live wallpaper videos without requiring a user gesture
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

// Register custom asset & plugin schemes before app ready
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'workbench-asset',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
  {
    scheme: 'workbench-plugin',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
  {
    scheme: 'workbench-media',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

let mainWindow: BrowserWindow | null = null;
let floatingWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let currentWindowIsDark = false;
let dndQuitCleaned = false;
let dndManager: DndManager | null = null;
let updaterService: UpdaterService | null = null;
let isAppReady = false;
let pendingFocusOnReady = false;
let isImmersive = false;
let immersiveTransitionGuardUntil = 0;
let preImmersiveState: { wasMaximized: boolean; bounds: Electron.Rectangle } | null = null;
let mainFrontTimer: NodeJS.Timeout | null = null;
let mainShowFallbackTimer: NodeJS.Timeout | null = null;
let focusKioskCheckTimer: NodeJS.Timeout | null = null;
let currentWorkspacePath = '';
let lastPomodoroState: {
  mode?: string;
  status?: string;
  remainingSeconds?: number;
  elapsedSeconds?: number;
  topic?: string;
} | null = null;

function resolveIconPath(): string {
  const candidates =
    process.platform === 'darwin'
      ? [
          path.join(__dirname, '..', 'build', 'icon.png'),
          path.join(process.cwd(), 'build', 'icon.png'),
        ]
      : [
          path.join(__dirname, '..', 'build', 'icon.ico'),
          path.join(__dirname, '..', 'build', 'icon.png'),
          path.join(process.cwd(), 'build', 'icon.png'),
        ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return '';
}

function setupMacApplicationMenu(): void {
  if (process.platform !== 'darwin') return;
  const template: Electron.MenuItemConstructorOptions[] = [
    {
      label: app.name || 'DeskSill',
      submenu: [
        { role: 'about', label: '关于 DeskSill' },
        { type: 'separator' },
        { role: 'services', label: '服务' },
        { type: 'separator' },
        { role: 'hide', label: '隐藏 DeskSill' },
        { role: 'hideOthers', label: '隐藏其他' },
        { role: 'unhide', label: '全部显示' },
        { type: 'separator' },
        {
          label: '退出 DeskSill',
          accelerator: 'Command+Q',
          click: () => {
            isQuitting = true;
            app.quit();
          },
        },
      ],
    },
    {
      label: '编辑',
      submenu: [
        { role: 'undo', label: '撤销' },
        { role: 'redo', label: '重做' },
        { type: 'separator' },
        { role: 'cut', label: '剪切' },
        { role: 'copy', label: '拷贝' },
        { role: 'paste', label: '粘贴' },
        { role: 'selectAll', label: '全选' },
      ],
    },
    {
      label: '窗口',
      submenu: [
        { role: 'minimize', label: '最小化' },
        { role: 'zoom', label: '缩放' },
        { type: 'separator' },
        { role: 'front', label: '前置全部窗口' },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function getAppUrl(hash = ''): string {
  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    return hash ? `${devUrl}/#${hash}` : devUrl;
  }
  const indexHtml = path.join(__dirname, '..', 'dist', 'index.html');
  const fileUrl = pathToFileURL(indexHtml).toString();
  return hash ? `${fileUrl}#${hash}` : fileUrl;
}

function formatTrayTime(sec = 0): string {
  const m = Math.floor(Math.max(0, sec) / 60);
  const s = Math.floor(Math.max(0, sec) % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

let lastTrayMenuKey = '';

function refreshTrayTooltipAndMenu(): void {
  if (!tray) return;
  const status = lastPomodoroState?.status || 'idle';
  const mode = lastPomodoroState?.mode || 'focus';
  const sec =
    mode === 'stopwatch'
      ? lastPomodoroState?.elapsedSeconds || 0
      : lastPomodoroState?.remainingSeconds || 0;

  let tip = 'DeskSill';
  if (status === 'running') {
    const label = mode === 'focus' ? '专注中' : mode === 'stopwatch' ? '正计时' : '休息中';
    tip = `DeskSill · ${label} ${formatTrayTime(sec)}`;
  } else if (status === 'paused') {
    tip = `DeskSill · 已暂停 ${formatTrayTime(sec)}`;
  }
  tray.setToolTip(tip);

  const isFloatOpen = Boolean(floatingWindow && !floatingWindow.isDestroyed() && floatingWindow.isVisible());
  const isFocusOpen = Boolean(isImmersive && mainWindow && !mainWindow.isDestroyed());
  const menuKey = `${status}:${isFocusOpen ? 1 : 0}:${isFloatOpen ? 1 : 0}`;
  if (menuKey === lastTrayMenuKey) return;
  lastTrayMenuKey = menuKey;

  const menu = Menu.buildFromTemplate([
    {
      label: '打开 DeskSill',
      click: () => focusMainWindow(),
    },
    { type: 'separator' },
    {
      label: '今日快速签到',
      click: () => {
        focusMainWindow();
        if (mainWindow && !mainWindow.isDestroyed()) {
          const win = mainWindow;
          sendWhenReady(win, () => win.webContents.send('tray:action', 'checkin'));
        }
      },
    },
    {
      label:
        status === 'running'
          ? '暂停番茄钟'
          : status === 'paused'
            ? '继续番茄钟'
            : '开始番茄钟',
      click: () => {
        mainWindow?.webContents.send('pomodoro:command', { action: 'toggle' });
      },
    },
    {
      label: isFocusOpen ? '退出全屏沉浸专注' : '进入全屏沉浸专注',
      click: () => {
        if (isFocusOpen) closeFocusScreen();
        else openFocusScreen();
      },
    },
    {
      label: isFloatOpen ? '隐藏置顶番茄小窗' : '打开置顶番茄小窗',
      click: () => toggleFloatingTimer(),
    },
    { type: 'separator' },
    {
      label: '完全退出',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
}

function sendWhenReady(win: BrowserWindow, fn: () => void): void {
  if (win.isDestroyed()) return;
  if (!win.webContents.isLoadingMainFrame()) {
    fn();
    return;
  }
  win.webContents.once('did-finish-load', () => {
    if (!win.isDestroyed()) fn();
  });
}

function attachWindowNavigationGuards(win: BrowserWindow, allowPluginSubframes = false): void {
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  const distIndexUrl = pathToFileURL(path.join(__dirname, '..', 'dist', 'index.html')).toString();

  win.webContents.on('will-navigate', (event, navUrl) => {
    try {
      if (devUrl) {
        const expectedOrigin = new URL(devUrl).origin;
        if (new URL(navUrl).origin === expectedOrigin) return;
      } else {
        const parsed = new URL(navUrl);
        const parsedDist = new URL(distIndexUrl);
        if (parsed.protocol === 'file:' && parsed.pathname === parsedDist.pathname) return;
      }
    } catch {
      // block invalid URLs
    }
    event.preventDefault();
  });

  if (allowPluginSubframes) {
    win.webContents.on('will-frame-navigate', (event) => {
      try {
        const target = new URL(event.url);
        if (target.protocol === 'workbench-plugin:') return;
        if (devUrl && target.origin === new URL(devUrl).origin) return;
        if (!devUrl && target.protocol === 'file:') {
          const parsedDist = new URL(distIndexUrl);
          if (target.pathname === parsedDist.pathname) return;
        }
      } catch {
        // block invalid URLs
      }
      event.preventDefault();
    });
  }
}

function createTray(): void {
  if (tray) return;
  const iconPath = resolveIconPath();
  const img = iconPath ? nativeImage.createFromPath(iconPath) : nativeImage.createEmpty();
  tray = new Tray(img.resize({ width: 16, height: 16 }));
  tray.on('click', () => focusMainWindow());
  tray.on('double-click', () => focusMainWindow());
  refreshTrayTooltipAndMenu();
}

function bringWindowToFront(win: BrowserWindow): void {
  if (win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  if (mainFrontTimer) {
    clearTimeout(mainFrontTimer);
    mainFrontTimer = null;
  }
  const keepScreenSaverTop = win === mainWindow && isImmersive;
  win.setAlwaysOnTop(true, keepScreenSaverTop ? 'screen-saver' : 'pop-up-menu', keepScreenSaverTop ? 1 : 0);
  win.show();
  win.moveTop();
  win.focus();
  win.webContents.focus();
  if (!keepScreenSaverTop) {
    mainFrontTimer = setTimeout(() => {
      mainFrontTimer = null;
      if (!win.isDestroyed() && !(win === mainWindow && isImmersive)) {
        win.setAlwaysOnTop(false);
        win.focus();
      }
    }, 150);
  }
}

function createMainWindow(): BrowserWindow {
  const config = loadConfig();
  const isDark =
    config.theme === 'dark' || (config.theme === 'system' && nativeTheme.shouldUseDarkColors);
  const iconPath = resolveIconPath();

  const win = new BrowserWindow({
    width: 1320,
    height: 840,
    minWidth: 980,
    minHeight: 640,
    center: true,
    title: 'DeskSill',
    icon: iconPath || undefined,
    backgroundColor: isDark ? '#0F1117' : '#F7F8FA',
    show: false,
    frame: false,
    fullscreenable: true,
    resizable: true,
    minimizable: true,
    maximizable: true,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  win.loadURL(getAppUrl());
  attachWindowNavigationGuards(win, true);

  win.webContents.on('did-fail-load', (_e, code, desc, url) => {
    console.error('[main] did-fail-load:', code, desc, url);
  });
  win.webContents.on('render-process-gone', (_e, details) => {
    console.error('[main] render-process-gone:', details);
  });
  win.webContents.on('console-message', (_e, level, message, line, sourceId) => {
    if (level >= 2) {
      console.error('[renderer]', message, sourceId ? `(${sourceId}:${line})` : '');
    }
  });

  let shown = false;
  const showOnce = () => {
    if (shown || win.isDestroyed()) return;
    shown = true;
    if (mainShowFallbackTimer) {
      clearTimeout(mainShowFallbackTimer);
      mainShowFallbackTimer = null;
    }
    bringWindowToFront(win);
  };

  win.once('ready-to-show', showOnce);
  win.webContents.once('did-finish-load', showOnce);
  mainShowFallbackTimer = setTimeout(showOnce, 1500);

  win.on('maximize', () => {
    if (!win.isDestroyed()) win.webContents.send('window:maximized-changed', true);
  });

  win.on('unmaximize', () => {
    if (!win.isDestroyed()) win.webContents.send('window:maximized-changed', false);
  });

  win.on('leave-full-screen', () => {
    if (!isImmersive || Date.now() < immersiveTransitionGuardUntil) return;
    if (!win.isDestroyed() && win.isKiosk()) return;
    clearFocusTimers();
    isImmersive = false;
    if (!win.isDestroyed()) {
      win.setAlwaysOnTop(false);
      restorePreImmersiveWindowState(win);
      win.webContents.send('focus:immersive-changed', false);
      win.webContents.send('focus:closed');
    }
    refreshTrayTooltipAndMenu();
  });

  win.on('close', (event) => {
    const cfg = loadConfig();
    if (!isQuitting && cfg.closeToTray) {
      event.preventDefault();
      if (isImmersive) {
        closeFocusScreen();
      }
      win.hide();
      return;
    }
    if (!isQuitting && !cfg.closeToTray && process.platform !== 'darwin') {
      isQuitting = true;
      if (floatingWindow && !floatingWindow.isDestroyed()) {
        floatingWindow.destroy();
        floatingWindow = null;
      }
      app.quit();
    }
  });

  win.on('closed', () => {
    clearFocusTimers();
    isImmersive = false;
    preImmersiveState = null;
    if (mainShowFallbackTimer) {
      clearTimeout(mainShowFallbackTimer);
      mainShowFallbackTimer = null;
    }
    if (mainFrontTimer) {
      clearTimeout(mainFrontTimer);
      mainFrontTimer = null;
    }
    mainWindow = null;
  });

  return win;
}

function focusMainWindow(): void {
  if (!isAppReady) {
    pendingFocusOnReady = true;
    return;
  }
  if (!mainWindow || mainWindow.isDestroyed()) {
    mainWindow = createMainWindow();
  }
  bringWindowToFront(mainWindow);
}

function createFloatingWindow(): BrowserWindow {
  const display = screen.getPrimaryDisplay();
  const { x: waX, y: waY, width, height } = display.workArea;
  const winW = 286;
  const winH = 114;

  const win = new BrowserWindow({
    width: winW,
    height: winH,
    x: Math.round(waX + width - winW - 28),
    y: Math.round(waY + height - winH - 28),
    frame: false,
    resizable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    backgroundColor: '#141720',
    title: '番茄钟悬浮窗',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  win.setAlwaysOnTop(true, 'floating');
  win.loadURL(getAppUrl('/floating-timer'));
  attachWindowNavigationGuards(win, false);
  win.webContents.once('did-finish-load', () => {
    if (lastPomodoroState) {
      win.webContents.send('pomodoro:state-sync', lastPomodoroState);
    }
  });

  win.on('show', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('floating-timer:changed', true);
    }
    refreshTrayTooltipAndMenu();
  });

  win.on('hide', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('floating-timer:changed', false);
    }
    refreshTrayTooltipAndMenu();
  });

  win.on('closed', () => {
    floatingWindow = null;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('floating-timer:changed', false);
    }
    refreshTrayTooltipAndMenu();
  });

  return win;
}

function toggleFloatingTimer(show?: boolean): boolean {
  const isVisible = Boolean(
    floatingWindow && !floatingWindow.isDestroyed() && floatingWindow.isVisible()
  );
  const target = show === undefined ? !isVisible : show;

  if (target) {
    if (!floatingWindow || floatingWindow.isDestroyed()) {
      floatingWindow = createFloatingWindow();
    } else {
      floatingWindow.show();
    }
    floatingWindow.setAlwaysOnTop(true, 'floating');
    if (lastPomodoroState) {
      floatingWindow.webContents.send('pomodoro:state-sync', lastPomodoroState);
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('floating-timer:changed', true);
    }
    refreshTrayTooltipAndMenu();
    return true;
  } else {
    if (floatingWindow && !floatingWindow.isDestroyed()) {
      floatingWindow.hide();
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('floating-timer:changed', false);
    }
    refreshTrayTooltipAndMenu();
    return false;
  }
}

function clearFocusTimers(): void {
  if (focusKioskCheckTimer) {
    clearTimeout(focusKioskCheckTimer);
    focusKioskCheckTimer = null;
  }
}

function restorePreImmersiveWindowState(win: BrowserWindow): void {
  const saved = preImmersiveState;
  preImmersiveState = null;
  if (!saved || win.isDestroyed()) return;
  if (saved.wasMaximized) {
    win.maximize();
  } else if (saved.bounds) {
    win.setBounds(saved.bounds);
  }
}

function applyImmersiveFullscreen(win: BrowserWindow, display: Electron.Display): void {
  if (win.isDestroyed()) return;
  if (mainFrontTimer) {
    clearTimeout(mainFrontTimer);
    mainFrontTimer = null;
  }
  win.show();

  if (process.platform === 'darwin') {
    // macOS simple fullscreen avoids slow Spaces transition and keeps instant mouse-move exit crisp
    win.setSimpleFullScreen(true);
    win.setAlwaysOnTop(true, 'screen-saver', 1);
    win.focus();
    win.webContents.focus();
    clearFocusTimers();
    return;
  }

  win.setMenuBarVisibility(false);
  win.setFullScreen(true);
  win.setAlwaysOnTop(true, 'screen-saver', 1);
  win.setBounds(display.bounds);
  win.moveTop();
  win.focus();
  win.webContents.focus();

  clearFocusTimers();
  focusKioskCheckTimer = setTimeout(() => {
    focusKioskCheckTimer = null;
    if (!isImmersive || win.isDestroyed()) return;
    const b = win.getBounds();
    if (!win.isFullScreen() || b.height < display.bounds.height || b.width < display.bounds.width) {
      win.setKiosk(true);
      win.setBounds(display.bounds);
      win.setAlwaysOnTop(true, 'screen-saver', 1);
      win.moveTop();
      win.focus();
    }
  }, 120);
}

function openFocusScreen(): boolean {
  if (!isAppReady) {
    pendingFocusOnReady = true;
    return false;
  }
  if (!mainWindow || mainWindow.isDestroyed()) {
    mainWindow = createMainWindow();
  }
  const win = mainWindow;
  if (win.isMinimized()) win.restore();

  const display = screen.getDisplayMatching(win.getBounds());
  const cfg = loadConfig();

  if (!isImmersive) {
    preImmersiveState = {
      wasMaximized: win.isMaximized(),
      bounds: win.getNormalBounds(),
    };
  }

  isImmersive = true;
  immersiveTransitionGuardUntil = Date.now() + 300;

  sendWhenReady(win, () => {
    if (lastPomodoroState) {
      win.webContents.send('pomodoro:state-sync', lastPomodoroState);
    }
    win.webContents.send('focus:config-sync', cfg.focusScreen);
    win.webContents.send('focus:immersive-changed', true);
  });

  applyImmersiveFullscreen(win, display);
  refreshTrayTooltipAndMenu();
  return true;
}

function closeFocusScreen(): void {
  clearFocusTimers();
  const wasImmersive = isImmersive;
  isImmersive = false;
  if (mainWindow && !mainWindow.isDestroyed()) {
    const win = mainWindow;
    if (process.platform === 'darwin') {
      if (win.isSimpleFullScreen()) win.setSimpleFullScreen(false);
      win.setAlwaysOnTop(false);
      if (win.isFullScreen()) win.setFullScreen(false);
    } else {
      if (win.isKiosk()) win.setKiosk(false);
      win.setAlwaysOnTop(false);
      if (win.isFullScreen()) win.setFullScreen(false);
    }
    restorePreImmersiveWindowState(win);
    win.focus();
    if (wasImmersive) {
      win.webContents.send('focus:immersive-changed', false);
      win.webContents.send('focus:closed');
    }
  } else {
    preImmersiveState = null;
  }
  refreshTrayTooltipAndMenu();
}

const MEDIA_MIME_MAP: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.flac': 'audio/flac',
  '.m4a': 'audio/mp4',
  '.gif': 'image/gif',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp',
};

function createSafeFileReadableStream(
  fullPath: string,
  options?: { start: number; end: number }
): ReadableStream<Uint8Array> {
  const nodeStream = fs.createReadStream(fullPath, options);
  let closed = false;
  let pausedForBackpressure = false;

  const destroyNodeStream = () => {
    nodeStream.removeAllListeners('data');
    nodeStream.removeAllListeners('end');
    nodeStream.removeAllListeners('error');
    if (!nodeStream.destroyed) {
      nodeStream.destroy();
    }
  };

  return new ReadableStream<Uint8Array>({
    start(controller) {
      nodeStream.on('data', (chunk: string | Buffer) => {
        if (closed) return;
        try {
          const bytes =
            typeof chunk === 'string'
              ? new TextEncoder().encode(chunk)
              : new Uint8Array(chunk);
          controller.enqueue(bytes);
          if ((controller.desiredSize ?? 1) <= 0 && !nodeStream.destroyed) {
            pausedForBackpressure = true;
            nodeStream.pause();
          }
        } catch {
          closed = true;
          destroyNodeStream();
        }
      });

      nodeStream.on('end', () => {
        if (!closed) {
          closed = true;
          try {
            controller.close();
          } catch {
            // Stream already closed or cancelled
          }
        }
        destroyNodeStream();
      });

      nodeStream.on('error', (err) => {
        if (!closed) {
          closed = true;
          try {
            controller.error(err);
          } catch {
            // Stream already closed or cancelled
          }
        }
        destroyNodeStream();
      });
    },
    pull() {
      if (!closed && pausedForBackpressure && !nodeStream.destroyed) {
        pausedForBackpressure = false;
        nodeStream.resume();
      }
    },
    cancel() {
      if (closed) return;
      closed = true;
      destroyNodeStream();
    },
  });
}

function serveMediaFile(fullPath: string, req: Request): Response {
  const stat = fs.statSync(fullPath);
  const total = stat.size;
  const ext = path.extname(fullPath).toLowerCase();
  const contentType = MEDIA_MIME_MAP[ext] || 'application/octet-stream';
  const isHead = (req.method || 'GET').toUpperCase() === 'HEAD';
  const rangeHeader = req.headers.get('range');

  if (rangeHeader) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
    if (match && (match[1] !== '' || match[2] !== '')) {
      if (total === 0) {
        return new Response(null, {
          status: 416,
          headers: {
            'Accept-Ranges': 'bytes',
            'Content-Range': 'bytes */0',
          },
        });
      }

      let start: number;
      let end: number;
      if (match[1] === '' && match[2] !== '') {
        // Suffix byte range: bytes=-N
        const suffixLength = Number(match[2]);
        if (Number.isNaN(suffixLength) || suffixLength <= 0) {
          return new Response(null, {
            status: 416,
            headers: {
              'Accept-Ranges': 'bytes',
              'Content-Range': `bytes */${total}`,
            },
          });
        }
        start = Math.max(0, total - suffixLength);
        end = total - 1;
      } else {
        start = match[1] !== '' ? Number(match[1]) : 0;
        end = match[2] !== '' ? Math.min(Number(match[2]), total - 1) : total - 1;
      }

      if (Number.isNaN(start) || Number.isNaN(end) || start < 0 || start > end || start >= total) {
        return new Response(null, {
          status: 416,
          headers: {
            'Accept-Ranges': 'bytes',
            'Content-Range': `bytes */${total}`,
          },
        });
      }

      const chunkSize = end - start + 1;
      const headers = {
        'Content-Type': contentType,
        'Accept-Ranges': 'bytes',
        'Content-Range': `bytes ${start}-${end}/${total}`,
        'Content-Length': String(chunkSize),
        'Cache-Control': 'public, max-age=86400',
      };
      return new Response(isHead ? null : createSafeFileReadableStream(fullPath, { start, end }), {
        status: 206,
        headers,
      });
    }
  }

  const headers = {
    'Content-Type': contentType,
    'Accept-Ranges': 'bytes',
    'Content-Length': String(total),
    'Cache-Control': 'public, max-age=86400',
  };
  return new Response(isHead ? null : createSafeFileReadableStream(fullPath), {
    status: 200,
    headers,
  });
}

function getBuiltinMediaRoot(): string {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'media');
  }
  return path.join(__dirname, '..', 'resources', 'media');
}

function setupAssetProtocol(): void {
  protocol.handle('workbench-asset', (req) => {
    try {
      const url = new URL(req.url);
      // workbench-asset://assets/<file>, wallpapers/<file>, or sounds/<file>
      const filePart = decodeURIComponent(url.pathname.replace(/^\/+/, ''));
      const baseFolder =
        url.hostname === 'wallpapers'
          ? 'wallpapers'
          : url.hostname === 'sounds'
            ? 'sounds'
            : 'assets';
      const targetDir = path.join(currentWorkspacePath, baseFolder);
      const fullPath = resolveSafeSubPath(targetDir, filePart, { requireChild: true });
      if (!fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) {
        return new Response('Not found', { status: 404 });
      }
      return serveMediaFile(fullPath, req);
    } catch {
      return new Response('Bad request', { status: 400 });
    }
  });
}

function setupMediaProtocol(): void {
  protocol.handle('workbench-media', (req) => {
    try {
      const url = new URL(req.url);
      const category =
        url.hostname === 'sounds'
          ? 'sounds'
          : url.hostname === 'music'
            ? 'music'
            : 'wallpapers';
      const filePart = decodeURIComponent(url.pathname.replace(/^\/+/, ''));
      const baseDir = path.join(getBuiltinMediaRoot(), category);
      const fullPath = resolveSafeSubPath(baseDir, filePart, { requireChild: true });
      if (!fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) {
        return new Response('Media not found', { status: 404 });
      }
      return serveMediaFile(fullPath, req);
    } catch {
      return new Response('Bad media request', { status: 400 });
    }
  });
}

function setupPluginProtocol(): void {
  const PLUGIN_ID_RE = /^[a-z0-9][a-z0-9-_]{1,48}$/;
  protocol.handle('workbench-plugin', async (req) => {
    try {
      const url = new URL(req.url);
      if ((url.hostname === 'desksill-sdk' || url.hostname === '__sdk') && url.pathname === '/sdk.js') {
        return new Response(getPluginSdkScript(), {
          status: 200,
          headers: {
            'Content-Type': 'application/javascript; charset=utf-8',
            'Cache-Control': 'no-store',
          },
        });
      }

      const pluginId = url.hostname;
      if (!PLUGIN_ID_RE.test(pluginId)) {
        return new Response('Invalid plugin id', { status: 400 });
      }
      let relPath = decodeURIComponent(url.pathname.replace(/^\/+/, ''));
      if (!relPath) relPath = 'index.html';

      const cfg = loadConfig();
      if ((cfg.disabledPlugins || []).includes(pluginId)) {
        return new Response('Plugin is disabled', { status: 403 });
      }

      const pluginDir = resolveSafeSubPath(path.join(currentWorkspacePath, 'plugins'), pluginId, {
        requireChild: true,
      });
      const fullPath = resolveSafeSubPath(pluginDir, relPath, { requireChild: true });
      if (!fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) {
        return new Response('Plugin file not found', { status: 404 });
      }

      let hasSensitiveRead = false;
      try {
        const manifestPath = path.join(pluginDir, 'manifest.json');
        if (fs.existsSync(manifestPath)) {
          const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8')) as {
            permissions?: unknown;
          };
          hasSensitiveRead = hasSensitiveReadPermission(manifest.permissions);
        }
      } catch {
        hasSensitiveRead = true;
      }
      const csp = buildPluginCsp(pluginId, hasSensitiveRead);

      if (isPluginHtmlEntryPath(fullPath)) {
        let html = fs.readFileSync(fullPath, 'utf-8');
        const themeParam = url.searchParams.get('_t');
        const isDark =
          themeParam === 'dark' ? true : themeParam === 'light' ? false : currentWindowIsDark;
        const accentParam = url.searchParams.get('_a');
        const isWidget = url.searchParams.get('_m') === 'widget';
        const validAccent: AccentPreset = isPluginAccentPreset(accentParam)
          ? accentParam
          : cfg.accentColor || 'sky';
        html = injectPluginHtmlHead(html, isDark, validAccent, isWidget);

        return new Response(html, {
          status: 200,
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store',
            'Content-Security-Policy': csp,
            'X-Content-Type-Options': 'nosniff',
          },
        });
      }

      const upstream = await net.fetch(pathToFileURL(fullPath).toString());
      const headers = new Headers(upstream.headers);
      headers.set('Content-Security-Policy', csp);
      headers.set('X-Content-Type-Options', 'nosniff');
      if (isPluginActiveDocPath(fullPath)) {
        headers.set('Cache-Control', 'no-store');
      }
      return new Response(upstream.body, {
        status: upstream.status,
        statusText: upstream.statusText,
        headers,
      });
    } catch {
      return new Response('Bad plugin request', { status: 400 });
    }
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    focusMainWindow();
  });

  app.whenReady().then(async () => {
    if (process.platform === 'win32') {
      app.setAppUserModelId('com.desksill.app');
    }
    setupMacApplicationMenu();
    const config = loadConfig();
    currentWorkspacePath = config.workspacePath;
    currentWindowIsDark =
      config.theme === 'dark' || (config.theme === 'system' && nativeTheme.shouldUseDarkColors);

    await initDatabase(currentWorkspacePath);
    initializeWorkspaceData(currentWorkspacePath);
    seedExamplePluginsIfNeeded(currentWorkspacePath);
    setupAssetProtocol();
    setupMediaProtocol();
    setupPluginProtocol();

    dndManager = new DndManager({
      recoveryFilePath: path.join(app.getPath('userData'), 'dnd-recovery.json'),
      getExcludePids: () => {
        const pids = [process.pid];
        try {
          for (const metric of app.getAppMetrics()) {
            if (metric.pid) pids.push(metric.pid);
          }
        } catch {
          // ignore
        }
        return pids;
      },
      onStatusChanged: (status) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('system:dnd-changed', status);
        }
      },
    });
    dndManager.recoverStaleSessions().catch(() => {});

    updaterService = new UpdaterService({
      onStateChanged: (state) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('updater:state-changed', state);
        }
      },
      prepareBeforeInstallQuit: async () => {
        try {
          getDb().persistNow();
        } catch {
          // ignore if db not ready
        }
        isQuitting = true;
        if (dndManager && dndManager.isActive() && !dndQuitCleaned) {
          dndQuitCleaned = true;
          await Promise.race([
            dndManager.dispose().catch(() => {}),
            new Promise<void>((resolve) => setTimeout(resolve, 1500)),
          ]);
        }
        closeDatabase();
      },
    });

    registerAllIpc({
      getWorkspacePath: () => currentWorkspacePath,
      setWorkspacePath: (nextPath) => {
        currentWorkspacePath = nextPath;
      },
      toggleFloatingTimer,
      isFloatingTimerOpen: () =>
        Boolean(floatingWindow && !floatingWindow.isDestroyed() && floatingWindow.isVisible()),
      openFocusScreen,
      closeFocusScreen,
      isFocusScreenOpen: () =>
        Boolean(isImmersive && mainWindow && !mainWindow.isDestroyed()),
      getDndStatus: () =>
        dndManager
          ? dndManager.getStatus()
          : {
              enabled: false,
              supported: process.platform === 'win32',
              platform: process.platform,
              mutedApps: [],
            },
      setDndEnabled: async (enabled: boolean) => {
        if (!dndManager) {
          return {
            enabled: false,
            supported: process.platform === 'win32',
            platform: process.platform,
            mutedApps: [],
          };
        }
        return dndManager.setEnabled(enabled);
      },
      notifyFocusConfigChanged: (cfg: FocusScreenSettings) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('focus:config-sync', cfg);
        }
      },
      syncPomodoroState: (state) => {
        lastPomodoroState = state as typeof lastPomodoroState;
        if (floatingWindow && !floatingWindow.isDestroyed()) {
          floatingWindow.webContents.send('pomodoro:state-sync', state);
        }
        refreshTrayTooltipAndMenu();
      },
      sendPomodoroCommand: (cmd) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('pomodoro:command', cmd);
        }
      },
      updateWindowTheme: (isDark) => {
        currentWindowIsDark = Boolean(isDark);
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.setBackgroundColor(isDark ? '#0F1117' : '#F7F8FA');
        }
      },
      focusMainWindow,
      windowMinimize: () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.minimize();
        }
      },
      windowToggleMaximize: () => {
        if (!mainWindow || mainWindow.isDestroyed()) return false;
        if (mainWindow.isMaximized()) {
          mainWindow.unmaximize();
          return false;
        }
        mainWindow.maximize();
        return true;
      },
      windowClose: () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.close();
        }
      },
      windowIsMaximized: () =>
        Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isMaximized()),
    }, updaterService);

    isAppReady = true;
    mainWindow = createMainWindow();
    createTray();
    updaterService.startAutoSchedule();
    if (pendingFocusOnReady) {
      pendingFocusOnReady = false;
      focusMainWindow();
    }
  }).catch((err) => {
    console.error('[DeskSill] fatal startup error:', err);
    try {
      dialog.showErrorBox(
        'DeskSill 启动失败',
        err instanceof Error ? err.message : String(err)
      );
    } catch {
      // ignore
    }
    app.exit(1);
  });

  app.on('activate', () => {
    focusMainWindow();
  });

  app.on('before-quit', (event) => {
    isQuitting = true;
    updaterService?.dispose();
    if (floatingWindow && !floatingWindow.isDestroyed()) {
      floatingWindow.destroy();
      floatingWindow = null;
    }
    if (dndManager && !dndQuitCleaned) {
      event.preventDefault();
      dndQuitCleaned = true;
      const cleanup = dndManager.dispose().catch(() => {});
      const guard = new Promise<void>((resolve) => setTimeout(resolve, 2600));
      Promise.race([cleanup, guard]).finally(() => {
        app.quit();
      });
      return;
    }
  });

  app.on('will-quit', () => {
    closeDatabase();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin' && isQuitting) {
      app.quit();
    }
  });
}
