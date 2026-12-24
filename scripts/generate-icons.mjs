import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const root = process.cwd();
const buildDir = path.join(root, 'build');
const publicDir = path.join(root, 'public');
fs.mkdirSync(buildDir, { recursive: true });
fs.mkdirSync(publicDir, { recursive: true });

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let j = 0; j < 8; j++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const body = Buffer.concat([typeBuf, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function clamp(v, lo = 0, hi = 255) {
  return Math.max(lo, Math.min(hi, Math.round(v)));
}

function sdRoundedRect(px, py, cx, cy, hw, hh, r) {
  const dx = Math.abs(px - cx) - (hw - r);
  const dy = Math.abs(py - cy) - (hh - r);
  const outside = Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
  const inside = Math.min(Math.max(dx, dy), 0);
  return outside + inside - r;
}

function sdSegment(px, py, x1, y1, x2, y2) {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const wx = px - x1;
  const wy = py - y1;
  const len2 = vx * vx + vy * vy || 1;
  const t = Math.max(0, Math.min(1, (wx * vx + wy * vy) / len2));
  const projX = x1 + t * vx;
  const projY = y1 + t * vy;
  return Math.hypot(px - projX, py - projY);
}

function renderIconRGBA(size) {
  const rgba = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Normalized [0, 1] coordinates
      const u = (x + 0.5) / size;
      const v = (y + 0.5) / size;

      // Squircle-like rounded square background
      const dBg = sdRoundedRect(u, v, 0.5, 0.5, 0.45, 0.45, 0.21);
      const aa = 1.5 / size;
      const bgAlpha = Math.max(0, Math.min(1, 0.5 - dBg / aa));

      if (bgAlpha <= 0) {
        continue;
      }

      // Indigo -> Violet -> Sky gentle gradient
      const t = Math.max(0, Math.min(1, u * 0.65 + v * 0.65 - 0.15));
      let r = 79 + (99 - 79) * t;
      let g = 70 + (102 - 70) * t;
      let b = 229 + (241 - 229) * t;

      // Subtle top-left glow
      const glow = Math.max(0, 1 - Math.hypot(u - 0.28, v - 0.22) * 1.6);
      r += glow * 34;
      g += glow * 44;
      b += glow * 16;

      // Subtle bottom-right teal tint
      const teal = Math.max(0, 1 - Math.hypot(u - 0.85, v - 0.85) * 1.35);
      r = r * (1 - teal * 0.4) + 16 * (teal * 0.4);
      g = g * (1 - teal * 0.4) + 185 * (teal * 0.4);
      b = b * (1 - teal * 0.4) + 129 * (teal * 0.4);

      // Subtle inner card border
      if (dBg > -0.025) {
        const rim = Math.max(0, Math.min(1, 1 - Math.abs(dBg + 0.012) / 0.012));
        r += rim * 28;
        g += rim * 28;
        b += rim * 28;
      }

      // Stylized open book / workspace mark + focus dot
      // Left page card
      const dLeft = sdRoundedRect(u, v, 0.365, 0.54, 0.125, 0.19, 0.03);
      // Right page card
      const dRight = sdRoundedRect(u, v, 0.635, 0.54, 0.125, 0.19, 0.03);
      // Small translucent check/accent arc above book (representing focus & growth)
      const dRing = Math.abs(Math.hypot(u - 0.5, v - 0.28) - 0.085) - 0.022;
      const dDot = Math.hypot(u - 0.5, v - 0.28) - 0.032;

      // Soft lines on pages
      const dLine1 = sdSegment(u, v, 0.295, 0.47, 0.425, 0.47) - 0.014;
      const dLine2 = sdSegment(u, v, 0.295, 0.54, 0.425, 0.54) - 0.014;
      const dLine3 = sdSegment(u, v, 0.295, 0.61, 0.385, 0.61) - 0.014;

      // Checkmark on right page
      const dChk1 = sdSegment(u, v, 0.575, 0.555, 0.622, 0.602) - 0.019;
      const dChk2 = sdSegment(u, v, 0.622, 0.602, 0.70, 0.505) - 0.019;

      const mixColor = (cr, cg, cb, alpha) => {
        const a = Math.max(0, Math.min(1, alpha));
        r = r * (1 - a) + cr * a;
        g = g * (1 - a) + cg * a;
        b = b * (1 - a) + cb * a;
      };

      const shapeMask = (d) => Math.max(0, Math.min(1, 0.5 - d / aa));

      // Pages (crisp white)
      const leftM = shapeMask(dLeft);
      const rightM = shapeMask(dRight);
      mixColor(255, 255, 255, leftM * 0.96);
      mixColor(244, 246, 255, rightM * 0.94);

      // Lines on left page (indigo)
      mixColor(99, 102, 241, Math.max(shapeMask(dLine1), shapeMask(dLine2), shapeMask(dLine3)) * leftM * 0.65);

      // Checkmark on right page (emerald)
      mixColor(16, 185, 129, Math.max(shapeMask(dChk1), shapeMask(dChk2)) * rightM * 0.98);

      // Top focus badge ring & emerald core
      mixColor(255, 255, 255, shapeMask(dRing) * 0.92);
      mixColor(52, 211, 153, shapeMask(dDot) * 0.98);

      const idx = (y * size + x) * 4;
      rgba[idx] = clamp(r);
      rgba[idx + 1] = clamp(g);
      rgba[idx + 2] = clamp(b);
      rgba[idx + 3] = clamp(bgAlpha * 255);
    }
  }
  return rgba;
}

function encodePNG(size, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (stride + 1)] = 0; // filter none
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, y * stride + stride);
  }

  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function encodeICO(pngEntries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // icon type
  header.writeUInt16LE(pngEntries.length, 4);

  const dirEntries = [];
  let offset = 6 + pngEntries.length * 16;
  for (const { size, png } of pngEntries) {
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size;
    entry[1] = size >= 256 ? 0 : size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4); // planes
    entry.writeUInt16LE(32, 6); // bit count
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    dirEntries.push(entry);
    offset += png.length;
  }

  return Buffer.concat([header, ...dirEntries, ...pngEntries.map((e) => e.png)]);
}

function encodeICNS(pngEntries) {
  // Apple ICNS modern PNG-backed chunk types (supported macOS 10.7+)
  const typeBySize = {
    16: 'icp4',
    32: 'icp5',
    64: 'icp6',
    128: 'ic07',
    256: 'ic08',
    512: 'ic09',
    1024: 'ic10',
  };
  const chunks = [];
  for (const { size, png } of pngEntries) {
    const type = typeBySize[size];
    if (!type) continue;
    const hdr = Buffer.alloc(8);
    hdr.write(type, 0, 4, 'ascii');
    hdr.writeUInt32BE(png.length + 8, 4);
    chunks.push(hdr, png);
  }
  const body = Buffer.concat(chunks);
  const fileHdr = Buffer.alloc(8);
  fileHdr.write('icns', 0, 4, 'ascii');
  fileHdr.writeUInt32BE(body.length + 8, 4);
  return Buffer.concat([fileHdr, body]);
}

const sizes = [16, 32, 48, 64, 128, 256, 512, 1024];
const entries = sizes.map((size) => ({
  size,
  png: encodePNG(size, renderIconRGBA(size)),
}));

const png256 = entries.find((e) => e.size === 256).png;
const png512 = entries.find((e) => e.size === 512).png;
const ico = encodeICO(entries.filter((e) => e.size <= 256));
const icns = encodeICNS(entries);

fs.writeFileSync(path.join(buildDir, 'icon.png'), png512);
fs.writeFileSync(path.join(buildDir, 'icon.ico'), ico);
fs.writeFileSync(path.join(buildDir, 'icon.icns'), icns);
fs.writeFileSync(path.join(publicDir, 'icon.png'), png256);

console.log(
  `Generated icons: build/icon.png (${png512.length}B), build/icon.ico (${ico.length}B), build/icon.icns (${icns.length}B), public/icon.png (${png256.length}B)`
);
