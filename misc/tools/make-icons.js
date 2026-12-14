// Generate the Chess Live PWA icons (no external packages — Node's built-in
// zlib only). Draws the knight silhouette from misc/icon-knight.svg (green
// #759a60 on #161512) and writes four PNGs into frontend/public/icons/:
//   icon-192.png, icon-512.png           — purpose "any"  (knight at 78%)
//   icon-192-maskable.png, ...-512-...   — purpose "maskable" (knight at 60%,
//                                           inside Android's safe zone)
// Run from the repo root (or anywhere): `node misc/tools/make-icons.js`.
//
// The path below is the SAME one in misc/icon-knight.svg, in a 0..100 box.
// It is rasterised here with 4x supersampling for smooth edges.

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const KNIGHT =
  'M 30 90 L 70 90 C 70 86 69 83 66 81 C 61 77 57 74 56 68 C 66 67 75 60 77 49 ' +
  'C 79 37 74 26 63 21 C 64 17 66 14 69 12 L 61 13 C 59 10 56 8 53 7 L 54 2 L 46 11 ' +
  'C 38 13 31 18 27 25 C 24 30 22 35 17 39 C 13 42 11 47 14 51 C 16 54 20 53 24 50 ' +
  'C 27 48 30 45 33 41 C 32 48 30 54 29 61 C 28 70 27 80 30 90 Z';

const BG = [0x16, 0x15, 0x12];
const FG = [0x75, 0x9a, 0x60];
const SS = 4; // supersampling factor

// --- Parse the subset of SVG path commands we use (M, L, C, Z) into a polygon.
function flatten(d) {
  const toks = d.match(/[a-zA-Z]|-?\d*\.?\d+/g);
  const pts = [];
  let i = 0,
    cx = 0,
    cy = 0,
    sx = 0,
    sy = 0;
  const num = () => parseFloat(toks[i++]);
  const cubic = (x1, y1, x2, y2, x, y) => {
    const steps = 24;
    for (let s = 1; s <= steps; s++) {
      const t = s / steps,
        u = 1 - t;
      const bx =
        u * u * u * cx + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x;
      const by =
        u * u * u * cy + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y;
      pts.push([bx, by]);
    }
    cx = x;
    cy = y;
  };
  while (i < toks.length) {
    const cmd = toks[i++];
    if (cmd === 'M') {
      cx = sx = num();
      cy = sy = num();
      pts.push([cx, cy]);
    } else if (cmd === 'L') {
      cx = num();
      cy = num();
      pts.push([cx, cy]);
    } else if (cmd === 'C') {
      cubic(num(), num(), num(), num(), num(), num());
    } else if (cmd === 'Z') {
      pts.push([sx, sy]);
    }
  }
  return pts;
}

const POLY = flatten(KNIGHT);

// Even-odd point-in-polygon test.
function inside(px, py) {
  let c = false;
  for (let i = 0, j = POLY.length - 1; i < POLY.length; j = i++) {
    const [xi, yi] = POLY[i];
    const [xj, yj] = POLY[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) {
      c = !c;
    }
  }
  return c;
}

function renderRGB(size, frac) {
  const scale = (size * frac) / 100;
  const off = (size - size * frac) / 2;
  const big = size * SS;
  // Hard coverage at SSx resolution, by scanline-ish per-sample test.
  const rgb = Buffer.alloc(size * size * 3);
  // Precompute polygon in device space (big pixels).
  const dpoly = POLY.map(([x, y]) => [
    (x * scale + off) * SS,
    (y * scale + off) * SS,
  ]);
  const insideBig = (px, py) => {
    let c = false;
    for (let i = 0, j = dpoly.length - 1; i < dpoly.length; j = i++) {
      const [xi, yi] = dpoly[i];
      const [xj, yj] = dpoly[j];
      if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) {
        c = !c;
      }
    }
    return c;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let hit = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const px = x * SS + sx + 0.5;
          const py = y * SS + sy + 0.5;
          if (insideBig(px, py)) hit++;
        }
      }
      const a = hit / (SS * SS);
      const o = (y * size + x) * 3;
      rgb[o] = Math.round(BG[0] + (FG[0] - BG[0]) * a);
      rgb[o + 1] = Math.round(BG[1] + (FG[1] - BG[1]) * a);
      rgb[o + 2] = Math.round(BG[2] + (FG[2] - BG[2]) * a);
    }
  }
  return rgb;
}

// --- Minimal PNG encoder (RGB, 8-bit) using zlib. ---------------------------
function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (~c) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const body = Buffer.concat([typeBuf, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}
function encodePNG(size, rgb) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type 2 = truecolour RGB
  // 10,11,12 = 0 (deflate, filter, no interlace)
  const stride = size * 3;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (stride + 1)] = 0; // filter: none
    rgb.copy(raw, y * (stride + 1) + 1, y * stride, y * stride + stride);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const OUT = path.resolve(__dirname, '../../frontend/public/icons');
fs.mkdirSync(OUT, { recursive: true });

const variants = [
  ['icon-192.png', 192, 0.78],
  ['icon-512.png', 512, 0.78],
  ['icon-192-maskable.png', 192, 0.6],
  ['icon-512-maskable.png', 512, 0.6],
];
for (const [name, size, frac] of variants) {
  const png = encodePNG(size, renderRGB(size, frac));
  fs.writeFileSync(path.join(OUT, name), png);
  console.log('wrote', name, png.length, 'bytes');
}
