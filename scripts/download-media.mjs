import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const ROOT = process.cwd();
const WALLPAPERS_DIR = path.join(ROOT, 'resources', 'media', 'wallpapers');
const SOUNDS_DIR = path.join(ROOT, 'resources', 'media', 'sounds');
const MUSIC_DIR = path.join(ROOT, 'resources', 'media', 'music');

fs.mkdirSync(WALLPAPERS_DIR, { recursive: true });
fs.mkdirSync(SOUNDS_DIR, { recursive: true });
fs.mkdirSync(MUSIC_DIR, { recursive: true });

// A 组：6 款 4K（3840×2160）原创静谧书房窗景壁纸随仓库离线提交，不依赖外部图床拉取。
const BUNDLED_STATIC_IDS = [
  'study-snow',
  'study-sakura',
  'study-rain',
  'study-forest',
  'study-anime-summer',
  'study-anime-night',
];

// B 组：4 款原创 4K 30fps 写实自然无缝循环动态壁纸（与 1280×720 封面随本地资源包分发，详见 ASSETS-LICENSE.md）
const BUNDLED_LIVE_IDS = [
  'live-ocean',
  'live-fuji',
  'live-meadow',
  'live-autumn',
];

const SOUNDS = [
  { id: 'ocean', mp3: 'https://assets.mixkit.co/active_storage/sfx/1196/1196-preview.mp3' },
  { id: 'rain', mp3: 'https://assets.mixkit.co/active_storage/sfx/2393/2393-preview.mp3' },
  { id: 'stream', mp3: 'https://assets.mixkit.co/active_storage/sfx/3126/3126-preview.mp3' },
  { id: 'forest', mp3: 'https://assets.mixkit.co/active_storage/sfx/1237/1237-preview.mp3' },
  { id: 'campfire', mp3: 'https://assets.mixkit.co/active_storage/sfx/1330/1330-preview.mp3' },
  { id: 'night', mp3: 'https://assets.mixkit.co/active_storage/sfx/1789/1789-preview.mp3' },
];

// 7 首内置专注纯音乐（Mixkit Stock Music Free License）
const MUSIC_TRACKS = [
  { id: 'serene-view', mp3: 'https://assets.mixkit.co/music/443/443.mp3' },
  { id: 'possible-dreams', mp3: 'https://assets.mixkit.co/music/599/599.mp3' },
  { id: 'forest-mist', mp3: 'https://assets.mixkit.co/music/148/148.mp3' },
  { id: 'valley-sunset', mp3: 'https://assets.mixkit.co/music/127/127.mp3' },
  { id: 'beautiful-dream', mp3: 'https://assets.mixkit.co/music/493/493.mp3' },
  { id: 'moonlight-lounge', mp3: 'https://assets.mixkit.co/music/40/40.mp3' },
  { id: 'chillax', mp3: 'https://assets.mixkit.co/music/655/655.mp3' },
];

async function downloadWithCurl(url, destPath) {
  const tmpPath = `${destPath}.tmp`;
  if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
  const curlBin = process.platform === 'win32' ? 'curl.exe' : 'curl';
  await execFileAsync(curlBin, [
    '-fSL',
    '--retry', '4',
    '--retry-delay', '1',
    '--connect-timeout', '20',
    '--max-time', '180',
    '-A', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36',
    '-o', tmpPath,
    url,
  ]);
  const size = fs.statSync(tmpPath).size;
  if (size < 20 * 1024) {
    fs.unlinkSync(tmpPath);
    throw new Error(`Downloaded file too small (${size} bytes): ${url}`);
  }
  fs.renameSync(tmpPath, destPath);
  return size;
}

async function fetchIfNeeded(url, destPath) {
  if (fs.existsSync(destPath) && fs.statSync(destPath).size > 20 * 1024) {
    return { skipped: true, size: fs.statSync(destPath).size };
  }
  const size = await downloadWithCurl(url, destPath);
  return { skipped: false, size };
}

async function main() {
  for (const id of BUNDLED_STATIC_IDS) {
    const p = path.join(WALLPAPERS_DIR, `${id}.jpg`);
    if (!fs.existsSync(p)) {
      console.warn(`[WARN] Bundled 4K static wallpaper missing: wallpapers/${id}.jpg`);
    } else {
      console.log(`[OK  ] wallpapers/${id}.jpg`.padEnd(36) + `${(fs.statSync(p).size / 1024 / 1024).toFixed(2)} MB`);
    }
  }
  for (const id of BUNDLED_LIVE_IDS) {
    for (const ext of ['mp4', 'jpg']) {
      const p = path.join(WALLPAPERS_DIR, `${id}.${ext}`);
      if (!fs.existsSync(p)) {
        console.warn(`[WARN] Bundled live wallpaper missing: wallpapers/${id}.${ext}`);
      } else {
        console.log(`[OK  ] wallpapers/${id}.${ext}`.padEnd(36) + `${(fs.statSync(p).size / 1024 / 1024).toFixed(2)} MB`);
      }
    }
  }
  const tasks = [];
  for (const s of SOUNDS) {
    tasks.push({ label: `sounds/${s.id}.mp3`, url: s.mp3, dest: path.join(SOUNDS_DIR, `${s.id}.mp3`) });
  }
  for (const m of MUSIC_TRACKS) {
    tasks.push({ label: `music/${m.id}.mp3`, url: m.mp3, dest: path.join(MUSIC_DIR, `${m.id}.mp3`) });
  }

  let totalBytes = 0;
  for (const t of tasks) {
    const res = await fetchIfNeeded(t.url, t.dest);
    totalBytes += res.size;
    const tag = res.skipped ? 'SKIP' : 'GET ';
    console.log(`[${tag}] ${t.label.padEnd(28)} ${(res.size / 1024 / 1024).toFixed(2)} MB`);
  }

  console.log(`\nDone! Verified ${tasks.length} media files (${(totalBytes / 1024 / 1024).toFixed(2)} MB total).`);
}

main().catch((err) => {
  console.error('Failed to fetch media:', err);
  process.exit(1);
});
