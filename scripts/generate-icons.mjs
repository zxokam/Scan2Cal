// Generates PWA PNG icons from scratch (pure Node, zlib only).
// Mirrors public/assets/logos/logo-mark.svg — replace these files with your
// own Figma exports any time.
import zlib from "node:zlib";
import fs from "node:fs";

function pngEncode(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0; // filter: none
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type, "ascii");
    const crc = zlib.crc32 ? zlib.crc32(Buffer.concat([typeBuf, data])) : 0;
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc >>> 0, 0);
    return Buffer.concat([len, typeBuf, data, crcBuf]);
  };
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function drawIcon(size, pad) {
  const buf = Buffer.alloc(size * size * 4);
  const set = (x, y, r, g, b) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const i = (y * size + x) * 4;
    buf[i] = r; buf[i + 1] = g; buf[i + 2] = b; buf[i + 3] = 255;
  };
  const blend = (x, y, r, g, b, a) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const i = (y * size + x) * 4;
    const na = a / 255;
    buf[i] = Math.round(buf[i] * (1 - na) + r * na);
    buf[i + 1] = Math.round(buf[i + 1] * (1 - na) + g * na);
    buf[i + 2] = Math.round(buf[i + 2] * (1 - na) + b * na);
    buf[i + 3] = 255;
  };

  const s = size - pad * 2;
  const u = s / 64;
  const X = (v) => Math.round(pad + v * u);
  const inRRect = (px, py) => {
    const x = (px - pad) / u, y = (py - pad) / u;
    const rx = 4, ry = 8, rw = 56, rh = 48, rad = 12;
    if (x < rx || x > rx + rw || y < ry || y > ry + rh) return false;
    const dx = Math.max(rx + rad - x, x - (rx + rw - rad), 0);
    const dy = Math.max(ry + rad - y, y - (ry + rh - rad), 0);
    return dx * dx + dy * dy <= rad * rad;
  };

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      if (!inRRect(px, py)) continue;
      const t = (px + py) / (2 * size);
      set(px, py, Math.round(37 - 6 * t), Math.round(99 - 12 * t), 235);
    }
  }

  const hline = (y64, x0, x1, alpha) => {
    const y0 = X(y64), y1 = Math.max(X(y64 + 3), y0 + 1);
    for (let px = X(x0); px <= X(x1); px++) {
      for (let py = y0; py < y1; py++) blend(px, py, 255, 255, 255, alpha);
    }
  };
  hline(20, 12, 52, 230);
  hline(28, 14, 38, 190);
  hline(35, 14, 50, 155);
  hline(42, 14, 32, 125);

  const seg = (x1, y1, x2, y2) => {
    const steps = Math.ceil(Math.hypot(x2 - x1, y2 - y1) * u) * 2 + 1;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const cx = X(x1 + (x2 - x1) * t), cy = X(y1 + (y2 - y1) * t);
      const r = Math.max(2, Math.round(2.2 * u));
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dy * dy <= r * r) blend(cx + dx, cy + dy, 74, 222, 128, 255);
      }
    }
  };
  seg(38, 42.5, 42.5, 47);
  seg(42.5, 47, 52, 37);

  const hole = (x64) => {
    const cx = X(x64 + 3), y0 = X(4), y1 = X(16), r = Math.max(2, Math.round(3 * u));
    for (let py = y0; py <= y1; py++) for (let px = cx - r; px <= cx + r; px++) {
      if (py < y0 + r || py > y1 - r) {
        const dx = px - cx, dy = py - Math.min(Math.max(py, y0 + r), y1 - r);
        if (dx * dx + dy * dy <= r * r) set(px, py, 29, 78, 216);
      } else if (Math.abs(px - cx) <= r) set(px, py, 29, 78, 216);
    }
  };
  hole(20); hole(38);

  return pngEncode(size, size, buf);
}

fs.writeFileSync("public/assets/icons/icon-192.png", drawIcon(192, 0));
fs.writeFileSync("public/assets/icons/icon-512.png", drawIcon(512, 0));
fs.writeFileSync("public/assets/icons/maskable-512.png", drawIcon(512, 64));
console.log("icons generated");
