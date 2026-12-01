// Draws the app icon, Android adaptive icon layers, favicon and splash image
// from the Dispatch mark's geometry (the same shapes as the SVG logo) and
// writes them as PNGs into assets/images. No image tools needed: plain Node.
//
// Run: node scripts/brand-assets.mjs
// Change the colours or shapes here, re-run, then make a new development build.

import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const ADIRE_DEEP = [0x14, 0x1c, 0x4d];
const WHITE = [0xff, 0xff, 0xff];
const DASH_ON_DEEP = [0xf0, 0x8a, 0x5d];

// --- Shapes, in the 64-unit grid of dispatch-app-icon.svg ----------------------
const inPolygon = (pts) => (x, y) => {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};
// A "D": a rectangle from x0 to cx, closed on the right by a half disc of radius r.
const inD = (x0, cx, cy, r) => (x, y) =>
  (x >= x0 && x <= cx && y >= cy - r && y <= cy + r) || (x >= cx && (x - cx) ** 2 + (y - cy) ** 2 <= r * r);

const dash = inPolygon([[9, 28.5], [22, 28.5], [19.7, 37.1], [6.7, 37.1]]);
const dOuter = inD(25, 34.5, 32, 17);
const dHole = inD(31.8, 34.5, 32, 8.5);
const letterD = (x, y) => dOuter(x, y) && !dHole(x, y);
// Bounding box of the mark inside the icon grid.
const BOX = { x0: 6.7, x1: 51.5, y0: 15, y1: 49 };

const inRoundRect = (w, h, r) => (x, y) => {
  if (x < 0 || y < 0 || x > w || y > h) return false;
  const cx = Math.min(Math.max(x, r), w - r);
  const cy = Math.min(Math.max(y, r), h - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
};

// --- Rasteriser: 4x4 supersampling, layers painted in order ----------------------
function render(size, { background = null, layers, scale, offsetX, offsetY, rgb = false }) {
  const channels = rgb ? 3 : 4;
  const out = Buffer.alloc(size * size * channels);
  const S = 4;
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let [r, g, b, a] = background ? [...background.color, 0] : [0, 0, 0, 0];
      let acc = [0, 0, 0, 0];
      for (let sy = 0; sy < S; sy++) {
        for (let sx = 0; sx < S; sx++) {
          const ux = px + (sx + 0.5) / S;
          const uy = py + (sy + 0.5) / S;
          let c = [0, 0, 0, 0];
          if (background && background.inside(ux, uy)) c = [...background.color, 1];
          const gx = (ux - offsetX) / scale;
          const gy = (uy - offsetY) / scale;
          for (const layer of layers) if (layer.inside(gx, gy)) c = [...layer.color, 1];
          acc = [acc[0] + c[0] * c[3], acc[1] + c[1] * c[3], acc[2] + c[2] * c[3], acc[3] + c[3]];
        }
      }
      a = acc[3] / (S * S);
      if (acc[3] > 0) [r, g, b] = [acc[0] / acc[3], acc[1] / acc[3], acc[2] / acc[3]];
      const i = (py * size + px) * channels;
      out[i] = Math.round(r);
      out[i + 1] = Math.round(g);
      out[i + 2] = Math.round(b);
      if (!rgb) out[i + 3] = Math.round(a * 255);
    }
  }
  return png(size, out, channels);
}

// --- PNG encoder -----------------------------------------------------------------
const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
};
function png(size, pixels, channels) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = channels === 4 ? 6 : 2;
  const rows = Buffer.alloc(size * (size * channels + 1));
  for (let y = 0; y < size; y++) pixels.copy(rows, y * (size * channels + 1) + 1, y * size * channels, (y + 1) * size * channels);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// Centres the mark's box in a canvas, its width taking `fraction` of the canvas.
function centred(size, fraction) {
  const scale = (size * fraction) / (BOX.x1 - BOX.x0);
  return {
    scale,
    offsetX: size / 2 - ((BOX.x0 + BOX.x1) / 2) * scale,
    offsetY: size / 2 - ((BOX.y0 + BOX.y1) / 2) * scale,
  };
}

const onDeep = [
  { inside: dash, color: DASH_ON_DEEP },
  { inside: letterD, color: WHITE },
];
const full = (size) => ({ inside: () => true, color: ADIRE_DEEP });
const dir = new URL('../assets/images/', import.meta.url);
const write = (name, data) => {
  writeFileSync(new URL(name, dir), data);
  console.log('wrote', name);
};

// App icon (stores and iOS mask the corners themselves): full-bleed deep square.
write('icon.png', render(1024, { background: full(1024), layers: onDeep, rgb: true, scale: 16, offsetX: 0, offsetY: 0 }));
// Android adaptive icon: the mark inside the 66dp safe circle of the 108dp canvas.
write('android-icon-background.png', render(512, { background: full(512), layers: [], rgb: true, scale: 1, offsetX: 0, offsetY: 0 }));
write('android-icon-foreground.png', render(512, { layers: onDeep, ...centred(512, 0.46) }));
write('android-icon-monochrome.png', render(432, { layers: [{ inside: (x, y) => dash(x, y) || letterD(x, y), color: WHITE }], ...centred(432, 0.46) }));
// Favicon: the rounded app icon.
write('favicon.png', render(48, { background: { inside: inRoundRect(48, 48, 10.5), color: ADIRE_DEEP }, layers: onDeep, scale: 0.75, offsetX: 0, offsetY: 0 }));
// Splash: the mark on the deep ground (the splash background colour is set in app.json).
write('splash-icon.png', render(1024, { layers: onDeep, ...centred(1024, 0.62) }));
