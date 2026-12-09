'use strict';
// Draws the app icon and the menu-bar icon with no image libraries. Writes
// app/icons/.
// Run: node app/make-icons.js  (needs macOS iconutil for the .icns)
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { execFileSync } = require('child_process');

const OUT = path.join(__dirname, 'icons');

const CRC = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
function crc32(buf) {
  let c = -1;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

// Signed distance to a rounded rectangle, in pixels.
function sdRound(px, py, x, y, w, h, r) {
  const cx = x + w / 2, cy = y + h / 2;
  const qx = Math.abs(px - cx) - (w / 2 - r), qy = Math.abs(py - cy) - (h / 2 - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}
const cover = (d) => Math.max(0, Math.min(1, 0.5 - d));

function draw(size, shapes) {
  const buf = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (const s of shapes) {
        const k = s.scale;
        const cov = cover(sdRound(x + 0.5, y + 0.5, s.x * k, s.y * k, s.w * k, s.h * k, s.r * k));
        if (!cov) continue;
        const sa = cov * (s.color[3] ?? 1);
        r = s.color[0] * sa + r * (1 - sa);
        g = s.color[1] * sa + g * (1 - sa);
        b = s.color[2] * sa + b * (1 - sa);
        a = sa + a * (1 - sa);
      }
      const o = (y * size + x) * 4;
      buf[o] = a ? Math.round(r / a) : 0; buf[o + 1] = a ? Math.round(g / a) : 0; buf[o + 2] = a ? Math.round(b / a) : 0; buf[o + 3] = Math.round(a * 255);
    }
  }
  return png(size, buf);
}

// The mark: three rounded bars, a queue with the top item lit. Coordinates
// are on a 0 to 1 square, so every icon size draws from the same shapes.
function markBars() {
  return [
    { x: 0.0, y: 0.06, w: 1.0, h: 0.22, opacity: 1, accent: true },
    { x: 0.0, y: 0.39, w: 0.78, h: 0.22, opacity: 0.7, accent: false },
    { x: 0.0, y: 0.72, w: 0.56, h: 0.22, opacity: 0.45, accent: false },
  ];
}

const ACCENT = [140, 140, 245]; // #8C8CF5, the dark-mode accent: it sits on a dark tile
const LIGHT = [244, 243, 246];

// App icon on a 1024 grid: macOS leaves a 100px margin around the tile.
function appIcon(size) {
  const k = size / 1024;
  const box = 520;
  const x0 = (1024 - box) / 2;
  return draw(size, [
    { x: 100, y: 100, w: 824, h: 824, r: 185, color: [24, 23, 27], scale: k },
    ...markBars().map((b) => ({ x: x0 + b.x * box, y: x0 + b.y * box, w: b.w * box, h: b.h * box, r: b.h * box / 2, color: [...(b.accent ? ACCENT : LIGHT), b.opacity], scale: k })),
  ]);
}

// Menu-bar icon: the mark in black on clear; macOS tints it. 16pt grid.
function trayIcon(size) {
  const k = size / 16;
  const box = 14;
  return draw(size, markBars().map((b) => ({ x: 1 + b.x * box, y: 1 + b.y * box, w: b.w * box, h: b.h * box, r: b.h * box / 2, color: [0, 0, 0, Math.max(0.35, b.opacity)], scale: k })));
}

function main() {
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, 'trayTemplate.png'), trayIcon(16));
  fs.writeFileSync(path.join(OUT, 'trayTemplate@2x.png'), trayIcon(32));
  fs.writeFileSync(path.join(OUT, 'icon.png'), appIcon(1024));
  const set = fs.mkdtempSync(path.join(os.tmpdir(), 'dq-icon-')) + '/icon.iconset';
  fs.mkdirSync(set);
  for (const n of [16, 32, 128, 256, 512]) {
    fs.writeFileSync(path.join(set, `icon_${n}x${n}.png`), appIcon(n));
    fs.writeFileSync(path.join(set, `icon_${n}x${n}@2x.png`), appIcon(n * 2));
  }
  execFileSync('/usr/bin/iconutil', ['-c', 'icns', set, '-o', path.join(OUT, 'icon.icns')]);
  console.log('Wrote', OUT);
}

if (require.main === module) main();
module.exports = { png, crc32, appIcon, trayIcon, markBars };
