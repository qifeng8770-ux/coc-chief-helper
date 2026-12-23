#!/usr/bin/env node
/**
 * 零依赖生成 PWA 图标与浅色柔和战术阵型预览图（兜底图）
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const ASSETS_DIR = path.join(ROOT, 'web/assets');
const LAYOUTS_DIR = path.join(ASSETS_DIR, 'layouts');

fs.mkdirSync(LAYOUTS_DIR, { recursive: true });

const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePNG(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

function createCanvas(w, h, bg) {
  const buf = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i += 1) {
    buf[i * 4] = bg[0];
    buf[i * 4 + 1] = bg[1];
    buf[i * 4 + 2] = bg[2];
    buf[i * 4 + 3] = bg[3];
  }
  return {
    w,
    h,
    buf,
    setPixel(x, y, c) {
      const ix = Math.round(x);
      const iy = Math.round(y);
      if (ix < 0 || ix >= w || iy < 0 || iy >= h) return;
      const idx = (iy * w + ix) * 4;
      const a = c[3] / 255;
      const inv = 1 - a;
      buf[idx] = Math.round(c[0] * a + buf[idx] * inv);
      buf[idx + 1] = Math.round(c[1] * a + buf[idx + 1] * inv);
      buf[idx + 2] = Math.round(c[2] * a + buf[idx + 2] * inv);
      buf[idx + 3] = Math.min(255, Math.round(c[3] + buf[idx + 3] * inv));
    },
    fillCircle(cx, cy, r, c) {
      const r2 = r * r;
      for (let yy = Math.floor(cy - r); yy <= Math.ceil(cy + r); yy += 1) {
        for (let xx = Math.floor(cx - r); xx <= Math.ceil(cx + r); xx += 1) {
          if ((xx - cx) ** 2 + (yy - cy) ** 2 <= r2) this.setPixel(xx, yy, c);
        }
      }
    },
    drawLine(x0, y0, x1, y1, t, c) {
      const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1) * 2;
      for (let i = 0; i <= steps; i += 1) {
        this.fillCircle(x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps, t / 2, c);
      }
    },
    fillDiamond(cx, cy, rx, ry, c) {
      for (let yy = Math.floor(cy - ry); yy <= Math.ceil(cy + ry); yy += 1) {
        for (let xx = Math.floor(cx - rx); xx <= Math.ceil(cx + rx); xx += 1) {
          if (Math.abs(xx - cx) / rx + Math.abs(yy - cy) / ry <= 1) this.setPixel(xx, yy, c);
        }
      }
    },
    strokeDiamond(cx, cy, rx, ry, t, c) {
      this.drawLine(cx, cy - ry, cx + rx, cy, t, c);
      this.drawLine(cx + rx, cy, cx, cy + ry, t, c);
      this.drawLine(cx, cy + ry, cx - rx, cy, t, c);
      this.drawLine(cx - rx, cy, cx, cy - ry, t, c);
    }
  };
}

function drawAppIcon(size) {
  const cv = createCanvas(size, size, [237, 241, 247, 255]);
  const c = size / 2;
  cv.fillCircle(c, c, size * 0.41, [247, 179, 52, 255]);
  cv.fillCircle(c, c, size * 0.34, [223, 142, 20, 255]);
  cv.strokeDiamond(c, c, size * 0.22, size * 0.17, size * 0.045, [255, 255, 255, 255]);
  cv.fillCircle(c, c, size * 0.06, [255, 255, 255, 255]);
  return encodePNG(size, size, cv.buf);
}

function drawTacticalLayout(style) {
  const W = 640;
  const H = 360;
  const palettes = {
    'war-grid': { bg: [34, 56, 44, 255], grid: [45, 74, 58, 255], wall: [242, 198, 98, 255], core: [245, 158, 11, 255], t1: [239, 68, 68, 255], t2: [139, 92, 246, 255] },
    'diamond-war': { bg: [28, 48, 52, 255], grid: [38, 64, 70, 255], wall: [226, 232, 240, 255], core: [245, 158, 11, 255], t1: [244, 63, 94, 255], t2: [56, 189, 248, 255] },
    'trophy-ring': { bg: [30, 41, 66, 255], grid: [42, 56, 88, 255], wall: [147, 197, 253, 255], core: [251, 191, 36, 255], t1: [236, 72, 153, 255], t2: [167, 139, 250, 255] },
    'farming-core': { bg: [38, 62, 46, 255], grid: [48, 78, 58, 255], wall: [234, 179, 8, 255], core: [168, 85, 247, 255], t1: [251, 146, 60, 255], t2: [52, 211, 153, 255] },
    'builder-base': { bg: [26, 36, 52, 255], grid: [36, 50, 72, 255], wall: [148, 163, 184, 255], core: [56, 189, 248, 255], t1: [249, 115, 22, 255], t2: [16, 185, 129, 255] },
    'capital-peak': { bg: [54, 42, 34, 255], grid: [70, 56, 46, 255], wall: [245, 189, 65, 255], core: [234, 88, 12, 255], t1: [220, 38, 38, 255], t2: [59, 130, 246, 255] }
  };
  const p = palettes[style] || palettes['war-grid'];
  const cv = createCanvas(W, H, p.bg);

  for (let i = -10; i <= 22; i += 1) {
    cv.drawLine(i * 44, 0, i * 44 + 320, H, 1.4, p.grid);
    cv.drawLine(i * 44 + 320, 0, i * 44, H, 1.4, p.grid);
  }

  cv.strokeDiamond(320, 180, 280, 150, 2.5, [255, 255, 255, 48]);

  if (style === 'diamond-war') {
    cv.strokeDiamond(275, 180, 200, 115, 6, p.wall);
    cv.strokeDiamond(390, 180, 125, 74, 5, p.wall);
    cv.strokeDiamond(240, 180, 84, 48, 4, p.wall);
  } else if (style === 'builder-base') {
    cv.strokeDiamond(224, 180, 124, 80, 6, p.wall);
    cv.strokeDiamond(420, 180, 124, 80, 6, p.wall);
  } else {
    cv.strokeDiamond(320, 180, 220, 122, 6, p.wall);
    cv.strokeDiamond(320, 180, 142, 78, 5, p.wall);
    cv.strokeDiamond(320, 180, 68, 38, 4, p.wall);
  }

  const coreX = style === 'diamond-war' ? 245 : 320;
  cv.fillDiamond(coreX, 180, 28, 18, p.core);
  cv.strokeDiamond(coreX, 180, 31, 20, 2.5, [255, 255, 255, 220]);

  const nodes = [
    [206, 126, p.t1], [434, 126, p.t1], [206, 234, p.t1], [434, 234, p.t1],
    [320, 96, p.t2], [320, 264, p.t2], [148, 180, p.t2], [492, 180, p.t2]
  ];
  for (const [nx, ny, col] of nodes) {
    cv.fillCircle(nx, ny, 12, col);
    cv.fillCircle(nx, ny, 4.5, [255, 255, 255, 230]);
  }

  return encodePNG(W, H, cv.buf);
}

fs.writeFileSync(path.join(ASSETS_DIR, 'icon-192.png'), drawAppIcon(192));
fs.writeFileSync(path.join(ASSETS_DIR, 'icon-512.png'), drawAppIcon(512));

for (const style of ['war-grid', 'diamond-war', 'trophy-ring', 'farming-core', 'builder-base', 'capital-peak']) {
  fs.writeFileSync(path.join(LAYOUTS_DIR, `${style}.png`), drawTacticalLayout(style));
}

console.log('Generated PWA icons and tactical layout previews.');
