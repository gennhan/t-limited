/**
 * Script tạo biểu tượng KidSafe TV chuẩn 512x512 PNG cho gói Samsung Tizen (.wgt)
 * Không cần cài thêm thư viện ngoài — dùng trực tiếp Node.js built-in (fs + zlib).
 *
 * Chạy: node scripts/generate-tizen-icon.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const OUTPUT_PATH = path.resolve(__dirname, '..', 'apps', 'tizen-wrapper', 'icon.png');

const WIDTH = 512;
const HEIGHT = 512;

// Tạo CRC32 table chuẩn cho PNG chunks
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
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

// Signed Distance Function cho hình chữ nhật bo góc
function sdRoundedBox(px, py, cx, cy, halfW, halfH, radius) {
  const qx = Math.abs(px - cx) - halfW + radius;
  const qy = Math.abs(py - cy) - halfH + radius;
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inside = Math.min(Math.max(qx, qy), 0);
  return outside + inside - radius;
}

// Signed Distance Function cho tam giác nút Play (hướng sang phải)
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

  const minD = Math.min(d0, d1, d2);
  const minS = Math.min(s0, s1, s2);
  return -Math.sqrt(minD) * Math.sign(minS);
}

function blend(dst, srcR, srcG, srcB, alpha) {
  const a = clamp(alpha, 0, 1);
  dst[0] = dst[0] * (1 - a) + srcR * a;
  dst[1] = dst[1] * (1 - a) + srcG * a;
  dst[2] = dst[2] * (1 - a) + srcB * a;
}

// Vẽ ảnh 512x512 RGBA với scanline filter byte = 0
const raw = Buffer.alloc(HEIGHT * (1 + WIDTH * 4));

for (let y = 0; y < HEIGHT; y++) {
  const rowStart = y * (1 + WIDTH * 4);
  raw[rowStart] = 0; // filter None

  const ny = y / (HEIGHT - 1);

  for (let x = 0; x < WIDTH; x++) {
    const nx = x / (WIDTH - 1);

    // 1. Nền gradient xanh đậm navy -> indigo đậm chuẩn TV 10-foot
    const bgR = 11 + nx * 18 + ny * 10;
    const bgG = 18 + nx * 24 + ny * 22;
    const bgB = 38 + nx * 56 + ny * 40;
    const pxColor = [bgR, bgG, bgB];

    // Quầng sáng xanh dương dịu ở tâm
    const glowDist = Math.hypot(x - 256, y - 240);
    const glow = Math.max(0, 1 - glowDist / 260);
    blend(pxColor, 56, 189, 248, glow * glow * 0.28);

    // 2. Khung màn hình TV bo góc màu xanh cyan -> indigo
    const tvOuter = sdRoundedBox(x, y, 256, 232, 186, 134, 42);
    const tvInner = sdRoundedBox(x, y, 256, 232, 166, 114, 30);

    // Đổ bóng nhẹ phía dưới khung TV
    const shadow = sdRoundedBox(x, y, 256, 248, 184, 132, 42);
    if (shadow < 24) {
      blend(pxColor, 2, 6, 18, (1 - smoothstep(-8, 24, shadow)) * 0.45);
    }

    // Thân viền TV gradient từ #38bdf8 -> #6366f1
    if (tvOuter < 2) {
      const a = 1 - smoothstep(-1.2, 1.2, tvOuter);
      const t = clamp((x - 70) / 372, 0, 1);
      blend(pxColor, 56 + t * 43, 189 - t * 87, 248 - t * 7, a);
    }

    // Màn hình tối bên trong TV (#0f172a)
    if (tvInner < 2) {
      const a = 1 - smoothstep(-1.2, 1.2, tvInner);
      blend(pxColor, 13, 22, 42, a);
    }

    // 3. Chân đế TV phía dưới
    const standNeck = sdRoundedBox(x, y, 256, 386, 28, 22, 6);
    const standBase = sdRoundedBox(x, y, 256, 412, 92, 13, 12);
    const standD = Math.min(standNeck, standBase);
    if (standD < 2) {
      const a = 1 - smoothstep(-1.2, 1.2, standD);
      blend(pxColor, 99, 102, 241, a);
    }

    // 4. Vòng tròn nổi bật màu vàng (Focus Ring KidSafe TV) ở giữa màn hình
    const circleDist = Math.hypot(x - 256, y - 232) - 76;
    if (circleDist < 2) {
      const a = 1 - smoothstep(-1.2, 1.2, circleDist);
      const grad = clamp((y - 156) / 152, 0, 1);
      blend(pxColor, 250, 204 - grad * 30, 21 + grad * 10, a);
    }

    // 5. Biểu tượng nút Play màu xanh navy đậm ở tâm vòng vàng
    const playTri = sdTriangle(x, y, 234, 192, 234, 272, 298, 232) - 6;
    if (playTri < 2) {
      const a = 1 - smoothstep(-1.2, 1.2, playTri);
      blend(pxColor, 11, 18, 32, a);
    }

    // 6. Huy hiệu khiên xanh lá an toàn góc phải trên màn hình TV
    const badgeDist = Math.hypot(x - 398, y - 122) - 34;
    if (badgeDist < 2) {
      const a = 1 - smoothstep(-1.2, 1.2, badgeDist);
      blend(pxColor, 16, 185, 129, a);
    }
    const badgeRing = Math.abs(badgeDist) - 3;
    if (badgeRing < 1.5 && badgeDist < 4) {
      const a = 1 - smoothstep(-1, 1.5, badgeRing);
      blend(pxColor, 255, 255, 255, a * 0.9);
    }

    // Dấu tích (check) trắng trên huy hiệu xanh lá
    const c1x = x - 391, c1y = y - 124;
    const seg1 = Math.abs((c1x * 0.707 - c1y * 0.707)) < 4.5 && c1x >= -10 && c1x <= 2 && c1y >= -4 && c1y <= 10;
    const c2x = x - 404, c2y = y - 119;
    const seg2 = Math.abs((c2x * 0.707 + c2y * 0.707)) < 4.5 && c2x >= -11 && c2x <= 12 && c2y >= -12 && c2y <= 11;
    if (seg1 || seg2) {
      blend(pxColor, 255, 255, 255, 0.96);
    }

    const idx = rowStart + 1 + x * 4;
    raw[idx] = Math.round(clamp(pxColor[0], 0, 255));
    raw[idx + 1] = Math.round(clamp(pxColor[1], 0, 255));
    raw[idx + 2] = Math.round(clamp(pxColor[2], 0, 255));
    raw[idx + 3] = 255;
  }
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(WIDTH, 0);
ihdr.writeUInt32BE(HEIGHT, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // color type RGBA
ihdr[10] = 0; // compression
ihdr[11] = 0; // filter
ihdr[12] = 0; // interlace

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
