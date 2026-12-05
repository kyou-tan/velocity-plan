// アプリのアイコン(PNG)を作る。依存なし: node tools/make-icons.mjs
// 紺の背景に白いボールと赤い縫い目。
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';

const BG = [31, 58, 95];
const BALL = [250, 250, 247];
const SEAM = [214, 48, 49];
const EDGE = [200, 205, 212];

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** 単位座標 (u,v ∈ [-1,1]) の色。r はボールの半径 */
function colorAt(u, v, r) {
  const d = Math.hypot(u, v);
  if (d > r) return BG;
  if (d > r * 0.965) return EDGE;
  // 縫い目: 左右の外側に中心を置いた円の、ボールの内側にある部分
  const off = r * 1.32;
  const sr = r * 0.92;
  const w = r * 0.055;
  for (const sx of [-1, 1]) {
    const ds = Math.abs(Math.hypot(u - sx * off, v) - sr);
    if (ds < w) return SEAM;
    // ステッチ(縫い目に沿った短い線)
    const ang = Math.atan2(v, u - sx * off);
    const t = ((ang * 9) / Math.PI) % 1;
    const frac = t < 0 ? t + 1 : t;
    if (ds < w * 2.6 && ds > w * 1.4 && (frac < 0.18)) return SEAM;
  }
  return BALL;
}

function render(size, ballRadius) {
  const SS = 4; // 4×4 のサンプルでなめらかに
  const buf = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const u = ((x + (sx + 0.5) / SS) / size) * 2 - 1;
          const v = ((y + (sy + 0.5) / SS) / size) * 2 - 1;
          const c = colorAt(u, v, ballRadius);
          r += c[0]; g += c[1]; b += c[2];
        }
      }
      const i = (y * size + x) * 4;
      const n = SS * SS;
      buf[i] = Math.round(r / n);
      buf[i + 1] = Math.round(g / n);
      buf[i + 2] = Math.round(b / n);
      buf[i + 3] = 255;
    }
  }
  return png(size, buf);
}

const out = new URL('../icons/', import.meta.url);
mkdirSync(out, { recursive: true });
const files = [
  ['icon-192.png', 192, 0.72],
  ['icon-512.png', 512, 0.72],
  ['icon-maskable-512.png', 512, 0.56], // 丸く切り抜かれても欠けない大きさ
  ['apple-touch-icon.png', 180, 0.68],
];
for (const [name, size, radius] of files) {
  writeFileSync(new URL(name, out), render(size, radius));
  console.log('icons/' + name);
}
