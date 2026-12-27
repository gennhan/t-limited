/**
 * Script tạo banner chuẩn Android TV Leanback (320x180 PNG) cho apps/android-kiosk.
 * Không cần thư viện ngoài — dùng Node.js built-in (fs + zlib).
 *
 * Chạy: node scripts/generate-android-tv-banner.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const OUTPUT_PATH = path.resolve(
  __dirname,
  '..',
  'apps',
  'android-kiosk',
  'app',
  'src',
  'main',
  'res',
  'drawable-xhdpi',
  'tv_banner.png',
);

const WIDTH = 320;
const HEIGHT = 180;

const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function sdRoundedBox(px, py, cx, cy, halfW, halfH, radius) {
  const qx = Math.abs(px - cx) - halfW + radius;
  const qy = Math.abs(py - cy) - halfH + radius;
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inside = Math.min(Math.max(qx, qy), 0);
  return outside + inside - radius;
}

function sdTriangle(px, py, ax, ay, bx, by, cx, cy) {
  const e0x = bx - ax, e0y = by - ay;
  const e1x = cx - bx, e1y = cy - by;
  const e2x = ax - cx, e2y = ay - cy;
  const v0x = px - ax, v0y = py - ay;
  const v1x = px - bx, v1y = py - by;
  const v2x = px - cx, v2y = py - cy;

  const pq0x = v0x - e0x * clamp((v0x * e0x + v0y * e0y) / (e0x * e0x + e0y * e0y), 0, 1);
  const pq0y = v0y - e0y * clamp((v0x * e0x + v0y * e0y) / (e0x * e0x + e0y * e0y), 0, 1);
  const pq1x = v1x - e1x * clamp((v1x * e1x + v1y * e1y) / (e1x * e1x + e1y * e1y), 0, 1);
  const pq1y = v1y - e1y * clamp((v1x * e1x + v1y * e1y) / (e1x * e1x + e1y * e1y), 0, 1);
  const pq2x = v2x - e2x * clamp((v2x * e2x + v2y * e2y) / (e2x * e2x + e2y * e2y), 0, 1);
  const pq2y = v2y - e2y * clamp((v2x * e2x + v2y * e2y) / (e2x * e2x + e2y * e2y), 0, 1);

  const s = Math.sign(e0x * e2y - e0y * e2x);
  const d0 = pq0x * pq0x + pq0y * pq0y;
  const d1 = pq1x * pq1x + pq1y * pq1y;
  const d2 = pq2x * pq2x + pq2y * pq2y;
  const s0 = s * (v0x * e0y - v0y * e0x);
  const s1 = s * (v1x * e1y - v1y * e1x);
  const s2 = s * (v2x * e2y - v2y * e2x);

  return -Math.sqrt(Math.min(d0, d1, d2)) * Math.sign(Math.min(s0, s1, s2));
}

function blend(dst, srcR, srcG, srcB, alpha) {
  const a = clamp(alpha, 0, 1);
  dst[0] = dst[0] * (1 - a) + srcR * a;
  dst[1] = dst[1] * (1 - a) + srcG * a;
  dst[2] = dst[2] * (1 - a) + srcB * a;
}

// Bitmap font 5x7 sắc nét cho chữ "KIDSAFE TV" & "KIOSK"
const FONT = {
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

function drawBitmapText(buf, text, startX, startY, scale, r, g, b) {
  let cursorX = startX;
  for (const ch of text) {
    const glyph = FONT[ch];
    if (glyph) {
      for (let gy = 0; gy < 7; gy++) {
        for (let gx = 0; gx < 5; gx++) {
          if (glyph[gy][gx] !== '1') continue;
          for (let sy = 0; sy < scale; sy++) {
            for (let sx = 0; sx < scale; sx++) {
              const px = cursorX + gx * scale + sx;
              const py = startY + gy * scale + sy;
              if (px >= 0 && px < WIDTH && py >= 0 && py < HEIGHT) {
                const idx = py * (1 + WIDTH * 4) + 1 + px * 4;
                buf[idx] = r;
                buf[idx + 1] = g;
                buf[idx + 2] = b;
                buf[idx + 3] = 255;
              }
            }
          }
        }
      }
    }
    cursorX += (ch === ' ' ? 4 : 6) * scale;
  }
}

const raw = Buffer.alloc(HEIGHT * (1 + WIDTH * 4));

for (let y = 0; y < HEIGHT; y++) {
  const rowStart = y * (1 + WIDTH * 4);
  raw[rowStart] = 0;
  const ny = y / (HEIGHT - 1);

  for (let x = 0; x < WIDTH; x++) {
    const nx = x / (WIDTH - 1);

    // 1. Nền gradient xanh navy -> indigo đậm chuẩn TV
    const pxColor = [
      11 + nx * 20 + ny * 10,
      18 + nx * 26 + ny * 20,
      38 + nx * 62 + ny * 38,
    ];

    // Quầng sáng xanh dương ở cụm icon TV bên trái
    const glowDist = Math.hypot(x - 68, y - 88);
    const glow = Math.max(0, 1 - glowDist / 108);
    blend(pxColor, 56, 189, 248, glow * glow * 0.30);

    // 2. Biểu tượng màn hình TV bên trái (tâm 68, 84)
    const tvOuter = sdRoundedBox(x, y, 68, 84, 48, 35, 11);
    const tvInner = sdRoundedBox(x, y, 68, 84, 42, 29, 8);

    const shadow = sdRoundedBox(x, y, 68, 89, 48, 35, 11);
    if (shadow < 8) {
      blend(pxColor, 2, 6, 18, (1 - smoothstep(-3, 8, shadow)) * 0.45);
    }

    if (tvOuter < 1.5) {
      const a = 1 - smoothstep(-1, 1, tvOuter);
      const t = clamp((x - 20) / 96, 0, 1);
      blend(pxColor, 56 + t * 43, 189 - t * 87, 248 - t * 7, a);
    }
    if (tvInner < 1.5) {
      const a = 1 - smoothstep(-1, 1, tvInner);
      blend(pxColor, 13, 22, 42, a);
    }

    // Chân đế TV
    const standNeck = sdRoundedBox(x, y, 68, 124, 7, 5, 2);
    const standBase = sdRoundedBox(x, y, 68, 132, 24, 3.5, 3);
    const standD = Math.min(standNeck, standBase);
    if (standD < 1.5) {
      blend(pxColor, 99, 102, 241, 1 - smoothstep(-1, 1, standD));
    }

    // Vòng tròn vàng nổi bật + nút Play
    const circleDist = Math.hypot(x - 68, y - 84) - 19;
    if (circleDist < 1.5) {
      const a = 1 - smoothstep(-1, 1, circleDist);
      blend(pxColor, 250, 204, 21, a);
    }
    const playTri = sdTriangle(x, y, 62, 74, 62, 94, 79, 84) - 1.5;
    if (playTri < 1.5) {
      blend(pxColor, 11, 18, 32, 1 - smoothstep(-1, 1, playTri));
    }

    // Huy hiệu khiên xanh lá góc trên phải màn hình TV + dấu tích trắng
    const badgeDist = Math.hypot(x - 106, y - 54) - 11;
    if (badgeDist < 1.5) {
      blend(pxColor, 16, 185, 129, 1 - smoothstep(-1, 1, badgeDist));
    }
    const badgeRing = Math.abs(badgeDist) - 1.2;
    if (badgeRing < 1 && badgeDist < 2) {
      blend(pxColor, 255, 255, 255, (1 - smoothstep(-0.6, 1, badgeRing)) * 0.9);
    }
    const c1x = x - 103.5, c1y = y - 55;
    const seg1 = Math.abs((c1x * 0.707 - c1y * 0.707)) < 1.6 && c1x >= -3.5 && c1x <= 0.8 && c1y >= -1.5 && c1y <= 3.5;
    const c2x = x - 108, c2y = y - 53;
    const seg2 = Math.abs((c2x * 0.707 + c2y * 0.707)) < 1.6 && c2x >= -3.8 && c2x <= 4.2 && c2y >= -4.2 && c2y <= 3.8;
    if (seg1 || seg2) {
      blend(pxColor, 255, 255, 255, 0.96);
    }

    // 3. Thẻ pill "TV KIOSK" căn giữa dưới chữ KIDSAFE
    const pillD = sdRoundedBox(x, y, 218, 114, 58, 15, 14);
    if (pillD < 1.5) {
      const a = 1 - smoothstep(-1, 1, pillD);
      blend(pxColor, 16, 185, 129, a * 0.24);
    }
    const pillBorder = Math.abs(pillD) - 1.0;
    if (pillBorder < 1 && pillD < 1.5) {
      blend(pxColor, 52, 211, 153, (1 - smoothstep(-0.6, 1, pillBorder)) * 0.85);
    }

    const idx = rowStart + 1 + x * 4;
    raw[idx] = Math.round(clamp(pxColor[0], 0, 255));
    raw[idx + 1] = Math.round(clamp(pxColor[1], 0, 255));
    raw[idx + 2] = Math.round(clamp(pxColor[2], 0, 255));
    raw[idx + 3] = 255;
  }
}

// Vẽ chữ "KIDSAFE" trắng sáng và "TV KIOSK" xanh ngọc sắc nét (căn giữa trong safe zone)
drawBitmapText(raw, 'KIDSAFE', 137, 58, 4, 248, 250, 252);
drawBitmapText(raw, 'TV KIOSK', 173, 107, 2, 167, 243, 208);

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(WIDTH, 0);
ihdr.writeUInt32BE(HEIGHT, 4);
ihdr[8] = 8;
ihdr[9] = 6;
ihdr[10] = 0;
ihdr[11] = 0;
ihdr[12] = 0;

const idat = zlib.deflateSync(raw, { level: 9 });
const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const png = Buffer.concat([
  signature,
  makeChunk('IHDR', ihdr),
  makeChunk('IDAT', idat),
  makeChunk('IEND', Buffer.alloc(0)),
]);

fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
fs.writeFileSync(OUTPUT_PATH, png);
console.log(`Generated ${OUTPUT_PATH} (${WIDTH}x${HEIGHT}, ${png.length} bytes)`);
