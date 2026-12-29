import fs from 'node:fs';
import path from 'node:path';
import { dialog, ipcMain } from 'electron';
import type { CustomAudioItem, CustomWallpaper } from '../../src/types/workbench';
import { resolveSafeSubPath, sanitizeFileName } from '../workspace';
import type { SystemIpcContext } from './system.ipc';

const VIDEO_EXTS = new Set(['.mp4', '.webm']);
const IMAGE_EXTS = new Set(['.gif', '.png', '.jpg', '.jpeg', '.webp']);
const AUDIO_EXTS = new Set(['.mp3', '.wav', '.ogg', '.flac', '.m4a']);

function getWallpapersDir(workspacePath: string): string {
  const dir = path.join(workspacePath, 'wallpapers');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getSoundsDir(workspacePath: string): string {
  const dir = path.join(workspacePath, 'sounds');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function buildWallpaperItem(dir: string, filename: string): CustomWallpaper | null {
  const ext = path.extname(filename).toLowerCase();
  const isVideo = VIDEO_EXTS.has(ext);
  const isImage = IMAGE_EXTS.has(ext);
  if (!isVideo && !isImage) return null;

  const fullPath = path.join(dir, filename);
  if (!fs.existsSync(fullPath)) return null;
  const stat = fs.statSync(fullPath);
  return {
    id: `custom:${filename}`,
    name: path.basename(filename, ext),
    filename,
    kind: isVideo ? 'video' : 'image',
    url: `workbench-asset://wallpapers/${encodeURIComponent(filename)}`,
    sizeBytes: stat.size,
  };
}

function buildAudioItem(dir: string, filename: string): CustomAudioItem | null {
  const ext = path.extname(filename).toLowerCase();
  if (!AUDIO_EXTS.has(ext)) return null;

  const fullPath = path.join(dir, filename);
  if (!fs.existsSync(fullPath)) return null;
  const stat = fs.statSync(fullPath);
  return {
    id: `custom:${filename}`,
    name: path.basename(filename, ext),
    filename,
    url: `workbench-asset://sounds/${encodeURIComponent(filename)}`,
    sizeBytes: stat.size,
  };
}

function detectWallpaperEngineDir(): string | undefined {
  const candidates = [
    'C:\\Program Files (x86)\\Steam\\steamapps\\workshop\\content\\431960',
    'D:\\Steam\\steamapps\\workshop\\content\\431960',
    'E:\\Steam\\steamapps\\workshop\\content\\431960',
    'F:\\Steam\\steamapps\\workshop\\content\\431960',
    'D:\\SteamLibrary\\steamapps\\workshop\\content\\431960',
    'E:\\SteamLibrary\\steamapps\\workshop\\content\\431960',
    'F:\\SteamLibrary\\steamapps\\workshop\\content\\431960',
  ];
  return candidates.find((p) => fs.existsSync(p));
}

async function importWallpaperFromSource(workspacePath: string, srcPath: string) {
  const ext = path.extname(srcPath).toLowerCase();
  if (!VIDEO_EXTS.has(ext) && !IMAGE_EXTS.has(ext)) {
    return { error: '仅支持 mp4 / webm / gif / png / jpg / webp 格式' };
  }
  const dir = getWallpapersDir(workspacePath);
  const baseName = sanitizeFileName(path.basename(srcPath, ext));
  let targetName = `${baseName}${ext}`;
  if (fs.existsSync(path.join(dir, targetName))) {
    targetName = `${baseName}-${Date.now().toString(36)}${ext}`;
  }
  const dest = resolveSafeSubPath(dir, targetName, { requireChild: true });
  try {
    await fs.promises.copyFile(srcPath, dest);
  } catch (err) {
    try {
      if (fs.existsSync(dest)) fs.unlinkSync(dest);
    } catch {
      // ignore cleanup
    }
    return { error: err instanceof Error ? err.message : '导入壁纸失败' };
  }
  const wallpaper = buildWallpaperItem(dir, targetName);
  return wallpaper ? { wallpaper } : { error: '导入壁纸失败' };
}

export function registerWallpapersIpc(ctx: SystemIpcContext): void {
  ipcMain.handle('wallpapers:list', () => {
    const dir = getWallpapersDir(ctx.getWorkspacePath());
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    const out: CustomWallpaper[] = [];
    for (const e of entries) {
      if (!e.isFile() || e.name.startsWith('.')) continue;
      const item = buildWallpaperItem(dir, e.name);
      if (item) out.push(item);
    }
    return out.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
  });

  ipcMain.handle('wallpapers:importFile', async () => {
    const res = await dialog.showOpenDialog({
      title: '导入自定义专注壁纸 / 动态视频',
      properties: ['openFile'],
      filters: [
        { name: '壁纸与动态视频', extensions: ['mp4', 'webm', 'gif', 'png', 'jpg', 'jpeg', 'webp'] },
      ],
    });
    if (res.canceled || !res.filePaths.length) return { canceled: true };
    return importWallpaperFromSource(ctx.getWorkspacePath(), res.filePaths[0]);
  });

  ipcMain.handle('wallpapers:importFromWallpaperEngine', async () => {
    const defaultPath = detectWallpaperEngineDir();
    const res = await dialog.showOpenDialog({
      title: '选择 Wallpaper Engine 中的动态视频文件 (.mp4 / .webm)',
      defaultPath,
      properties: ['openFile'],
      filters: [
        { name: 'Wallpaper Engine 视频壁纸', extensions: ['mp4', 'webm'] },
      ],
    });
    if (res.canceled || !res.filePaths.length) return { canceled: true };
    return importWallpaperFromSource(ctx.getWorkspacePath(), res.filePaths[0]);
  });

  ipcMain.handle('wallpapers:remove', (_e, filename: string) => {
    const dir = getWallpapersDir(ctx.getWorkspacePath());
    const target = resolveSafeSubPath(dir, filename, { requireChild: true });
    if (fs.existsSync(target)) {
      fs.unlinkSync(target);
    }
  });

  ipcMain.handle('wallpapers:listSounds', () => {
    const dir = getSoundsDir(ctx.getWorkspacePath());
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    const out: CustomAudioItem[] = [];
    for (const e of entries) {
      if (!e.isFile() || e.name.startsWith('.')) continue;
      const item = buildAudioItem(dir, e.name);
      if (item) out.push(item);
    }
    return out.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
  });

  ipcMain.handle('wallpapers:importSound', async () => {
    const res = await dialog.showOpenDialog({
      title: '导入自定义环境白噪音 / 轻音乐',
      properties: ['openFile'],
      filters: [
        { name: '音频文件', extensions: ['mp3', 'wav', 'ogg', 'flac', 'm4a'] },
      ],
    });
    if (res.canceled || !res.filePaths.length) return { canceled: true };

    const srcPath = res.filePaths[0];
    const ext = path.extname(srcPath).toLowerCase();
    if (!AUDIO_EXTS.has(ext)) {
      return { error: '仅支持 mp3 / wav / ogg / flac / m4a 格式' };
    }
    const dir = getSoundsDir(ctx.getWorkspacePath());
    const baseName = sanitizeFileName(path.basename(srcPath, ext));
    let targetName = `${baseName}${ext}`;
    if (fs.existsSync(path.join(dir, targetName))) {
      targetName = `${baseName}-${Date.now().toString(36)}${ext}`;
    }
    const dest = resolveSafeSubPath(dir, targetName, { requireChild: true });
    try {
      await fs.promises.copyFile(srcPath, dest);
    } catch (err) {
      try {
        if (fs.existsSync(dest)) fs.unlinkSync(dest);
      } catch {
        // ignore cleanup
      }
      return { error: err instanceof Error ? err.message : '导入音频失败' };
    }
    const sound = buildAudioItem(dir, targetName);
    return sound ? { sound } : { error: '导入音频失败' };
  });

  ipcMain.handle('wallpapers:importSounds', async () => {
    const res = await dialog.showOpenDialog({
      title: '导入本地专注音乐 / 环境白噪音（可多选）',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: '音频文件', extensions: ['mp3', 'wav', 'ogg', 'flac', 'm4a'] },
      ],
    });
    if (res.canceled || !res.filePaths.length) return { canceled: true };

    const dir = getSoundsDir(ctx.getWorkspacePath());
    const sounds: CustomAudioItem[] = [];
    for (const srcPath of res.filePaths) {
      const ext = path.extname(srcPath).toLowerCase();
      if (!AUDIO_EXTS.has(ext)) continue;
      const baseName = sanitizeFileName(path.basename(srcPath, ext));
      let targetName = `${baseName}${ext}`;
      if (fs.existsSync(path.join(dir, targetName))) {
        targetName = `${baseName}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}${ext}`;
      }
      const dest = resolveSafeSubPath(dir, targetName, { requireChild: true });
      try {
        await fs.promises.copyFile(srcPath, dest);
      } catch {
        try {
          if (fs.existsSync(dest)) fs.unlinkSync(dest);
        } catch {
          // ignore
        }
        continue;
      }
      const item = buildAudioItem(dir, targetName);
      if (item) sounds.push(item);
    }
    if (sounds.length === 0) {
      return { error: '仅支持 mp3 / wav / ogg / flac / m4a 格式' };
    }
    return { sounds };
  });

  ipcMain.handle('wallpapers:removeSound', (_e, filename: string) => {
    const dir = getSoundsDir(ctx.getWorkspacePath());
    const target = resolveSafeSubPath(dir, filename, { requireChild: true });
    if (fs.existsSync(target)) {
      fs.unlinkSync(target);
    }
  });
}
