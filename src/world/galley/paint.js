// Canvas painters for the Part 5 set (world/galley). Every function has the makeCanvasTexture signature (ctx, w, h).
// The mahogany, the wainscot, the ceiling boards, the linoleum, the runner, the brass and the painted surfaces are the
// cabin's own painters (shared through the cabin's cache keys). This file adds:
//   paintPassageWall   cream-painted panelling above the dado: one 0.9 m bay, 1.3 m high (256 x 256)
//   paintBulkhead      buff-painted steel plate with a seam and rivet rows on two edges: 1 m tile (256 x 256)
//   paintTiles         white glazed galley tiles, 15 cm, grimy grout: 0.6 m tile (256 x 256)
//   paintChar          charred wood, alligatored into blocks: 0.5 m tile (256 x 256)
//   paintEmbers        the glow in the cracks of paintChar, registered with it (an emissive map; black elsewhere)
//   paintHose          flat canvas fire hose: buff weave with a dark seam stripe along u (128 x 32)
//   paintNoise3        three channels of tileable smooth noise (smoke, flames, water; srgb false)
//   paintFlame         a white flame-tongue sprite (alpha-shaped) for the flame particles (64 x 128)
//   paintGalleyAtlas   1024 sheet: the stencils and signs, the notice board, the views through the stair doors' glass,
//                      the wired glass port, the transom, a floor spill of lamplight and the soot / scorch decals
// Everything is seeded, so the set looks the same on every run. Only ever executed in the browser.

import { mulberry32, lerp } from '../../core/mathx.js';
import { paintStreaks, paintBlotches } from '../../core/textures.js';

// ------------------------------------------------------------------------------------------ helpers

function hash(x, y, seed) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Value noise that tiles with an integer period. */
function tnoise(x, y, period, seed = 0) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const w = (n) => ((n % period) + period) % period;
  const a = hash(w(xi), w(yi), seed);
  const b = hash(w(xi + 1), w(yi), seed);
  const c = hash(w(xi), w(yi + 1), seed);
  const d = hash(w(xi + 1), w(yi + 1), seed);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}

/** Tileable fractal noise; `cells` lattice cells across the canvas at octave 0. */
function tfbm(px, py, w, cells, octaves = 4, seed = 0) {
  let amp = 0.5;
  let sum = 0;
  let norm = 0;
  let c = cells;
  for (let i = 0; i < octaves; i++) {
    sum += amp * tnoise((px / w) * c, (py / w) * c, c, seed + i * 31);
    norm += amp;
    amp *= 0.5;
    c *= 2;
  }
  return sum / norm;
}

function pixels(ctx, x0, y0, w, h, fn) {
  const img = ctx.createImageData(w, h);
  const d = img.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c = fn(x, y);
      const i = (y * w + x) * 4;
      d[i] = c[0];
      d[i + 1] = c[1];
      d[i + 2] = c[2];
      d[i + 3] = c[3] ?? 255;
    }
  }
  // putImageData ignores the canvas transform: add the region's offset (region() translates to it) ourselves
  const m = ctx.getTransform ? ctx.getTransform() : { e: 0, f: 0 };
  ctx.putImageData(img, x0 + Math.round(m.e), y0 + Math.round(m.f));
}

/** Tileable cellular cracks: { f1, edge } where edge = F2 - F1 (small on a crack). n cells across. */
function cells(n, seed) {
  const rnd = mulberry32(seed);
  const pts = new Float32Array(n * n * 2);
  for (let i = 0; i < n * n; i++) {
    pts[i * 2] = 0.15 + rnd() * 0.7;
    pts[i * 2 + 1] = 0.15 + rnd() * 0.7;
  }
  return (u, v) => {
    const x = u * n;
    const y = v * n;
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    let f1 = 9;
    let f2 = 9;
    let id = 0;
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) {
        const cx = xi + i;
        const cy = yi + j;
        const k = ((((cy % n) + n) % n) * n + (((cx % n) + n) % n)) * 2;
        const dx = cx + pts[k] - x;
        const dy = cy + pts[k + 1] - y;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d < f1) {
          f2 = f1;
          f1 = d;
          id = k;
        } else if (d < f2) f2 = d;
      }
    }
    return { f1, edge: f2 - f1, id };
  };
}

function text(ctx, str, x, y, { size = 20, font = 'Georgia, "Times New Roman", serif', weight = 'bold', color = '#222', align = 'center', spacing = 0, maxW = 0 } = {}) {
  ctx.save();
  let s = size;
  const measure = () => {
    ctx.font = `${weight} ${s}px ${font}`;
    return [...str].reduce((a, c) => a + ctx.measureText(c).width + spacing, 0) - spacing;
  };
  if (maxW) for (let i = 0; i < 30 && measure() > maxW; i++) s *= 0.94;
  ctx.font = `${weight} ${s}px ${font}`;
  ctx.fillStyle = color;
  ctx.textBaseline = 'middle';
  const chars = [...str];
  const widths = chars.map((c) => ctx.measureText(c).width + spacing);
  const total = widths.reduce((a, b) => a + b, 0) - spacing;
  let cx = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
  ctx.textAlign = 'left';
  chars.forEach((c, i) => {
    ctx.fillText(c, cx, y);
    cx += widths[i];
  });
  ctx.restore();
}

const STENCIL = 'Impact, "Arial Black", "Helvetica Neue", Arial, sans-serif';

/** Stencilled letters: the bridges of a stencil cut through each glyph, the paint sprayed a little soft. */
function stencil(ctx, str, x, y, o) {
  ctx.save();
  ctx.shadowColor = o.color;
  ctx.shadowBlur = 1.5;
  text(ctx, str, x, y, { font: STENCIL, weight: 'normal', ...o });
  ctx.restore();
  // stencil bridges: thin vertical gaps through the letters
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  const rnd = mulberry32(str.length * 977 + 13);
  ctx.fillStyle = 'rgba(0,0,0,1)';
  const h = o.size * 1.1;
  ctx.font = `normal ${o.size}px ${STENCIL}`;
  const w = Math.min(o.maxW || 1e9, ctx.measureText(str).width + (o.spacing || 0) * str.length);
  for (let px = x - w / 2; px < x + w / 2; px += o.size * (0.5 + rnd() * 0.25)) ctx.fillRect(px, y - h * 0.04, 2, h * 0.08);
  ctx.restore();
}

function region(ctx, name, fn) {
  const [x, y, w, h] = GATLAS[name];
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.translate(x, y);
  fn(w, h);
  ctx.restore();
}

function screw(ctx, x, y, r = 4) {
  const g = ctx.createRadialGradient(x - 1, y - 1, 0.5, x, y, r);
  g.addColorStop(0, '#f8e8b0');
  g.addColorStop(1, '#5a3a10');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function brassField(ctx, w, h, seed = 1) {
  const g = ctx.createLinearGradient(0, 0, w * 0.3, h);
  g.addColorStop(0, '#f3d683');
  g.addColorStop(0.45, '#c99b3e');
  g.addColorStop(1, '#8a5f1c');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  paintStreaks(ctx, w, h, { seed, count: 60, color: '#fff3c8', alpha: 0.12, direction: 'x', minLen: 0.3, maxLen: 1 });
  paintBlotches(ctx, w, h, { seed: seed + 1, count: 6, color: 'rgba(70,40,10,1)', alpha: 0.2, minR: 0.1, maxR: 0.35 });
}

function grain(ctx, w, h, seed, k = 0.03) {
  const layer = document.createElement('canvas');
  layer.width = w;
  layer.height = h;
  const lctx = layer.getContext('2d');
  const img = lctx.createImageData(w, h);
  const d = img.data;
  const rnd = mulberry32(seed);
  for (let i = 0; i < d.length; i += 4) {
    const n = 128 + (rnd() - 0.5) * k * 510;
    d[i] = d[i + 1] = d[i + 2] = n;
    d[i + 3] = 255;
  }
  lctx.putImageData(img, 0, 0);
  ctx.save();
  ctx.globalCompositeOperation = 'overlay';
  ctx.drawImage(layer, 0, 0);
  ctx.restore();
}

function bevelRect(ctx, x, y, w, h, size, light, dark) {
  ctx.save();
  ctx.fillStyle = light;
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  ctx.lineTo(x, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w - size, y + size);
  ctx.lineTo(x + size, y + size);
  ctx.lineTo(x + size, y + h - size);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.moveTo(x + w, y);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x + size, y + h - size);
  ctx.lineTo(x + w - size, y + h - size);
  ctx.lineTo(x + w - size, y + size);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// ------------------------------------------------------------------------------------------ tiling surfaces

/** Cream-painted panelling above the dado: one bay 0.9 m wide (u) and 1.3 m high (v up), 256 x 256. */
export function paintPassageWall(ctx, w, h) {
  pixels(ctx, 0, 0, w, h, (x, y) => {
    const n = tfbm(x, y, w, 5, 4, 1501);
    const k = 0.92 + n * 0.1;
    return [226 * k, 214 * k, 182 * k];
  });
  const stile = 20;
  bevelRect(ctx, stile, 26, w - stile * 2, h - 60, 6, 'rgba(255,250,232,0.55)', 'rgba(90,70,40,0.42)');
  ctx.strokeStyle = 'rgba(80,60,36,0.35)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(stile + 9, 35, w - stile * 2 - 18, h - 78);
  // a picture-rail line near the top and the joint at the bay edge
  ctx.fillStyle = 'rgba(80,60,36,0.4)';
  ctx.fillRect(0, 12, w, 2);
  ctx.fillRect(0, 0, 2, h);
  ctx.fillStyle = 'rgba(255,250,235,0.5)';
  ctx.fillRect(0, 9, w, 2);
  ctx.fillRect(2, 0, 1, h);
  paintBlotches(ctx, w, h, { seed: 1502, count: 10, color: 'rgba(120,96,50,1)', alpha: 0.06, minR: 0.1, maxR: 0.35 });
  paintStreaks(ctx, w, h, { seed: 1503, count: 30, color: '#6a5232', alpha: 0.05, direction: 'y', minLen: 0.05, maxLen: 0.3 });
  grain(ctx, w, h, 1504, 0.025);
}

/** Buff-painted steel plate: a lapped seam with a rivet row along the left and the bottom edge. 256 = 1 m. */
export function paintBulkhead(ctx, w, h) {
  pixels(ctx, 0, 0, w, h, (x, y) => {
    const n = tfbm(x, y, w, 6, 4, 1601);
    const k = 0.9 + n * 0.12;
    return [214 * k, 200 * k, 168 * k];
  });
  paintBlotches(ctx, w, h, { seed: 1602, count: 12, color: 'rgba(90,76,50,1)', alpha: 0.08, minR: 0.08, maxR: 0.25 });
  ctx.fillStyle = 'rgba(70,58,40,0.55)';
  ctx.fillRect(0, 0, 3, h);
  ctx.fillRect(0, h - 3, w, 3);
  ctx.fillStyle = 'rgba(255,250,230,0.4)';
  ctx.fillRect(3, 0, 2, h);
  ctx.fillRect(0, h - 5, w, 2);
  const rivet = (x, y) => {
    ctx.fillStyle = 'rgba(50,40,28,0.45)';
    ctx.beginPath();
    ctx.arc(x + 1.1, y + 1.3, 4, 0, Math.PI * 2);
    ctx.fill();
    const g = ctx.createRadialGradient(x - 1.2, y - 1.2, 0.5, x, y, 4.2);
    g.addColorStop(0, 'rgba(250,244,224,0.95)');
    g.addColorStop(0.6, 'rgba(196,182,150,0.9)');
    g.addColorStop(1, 'rgba(90,76,52,0.2)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, Math.PI * 2);
    ctx.fill();
  };
  const n = 12;
  for (let i = 0; i < n; i++) {
    const t = ((i + 0.5) / n) * w;
    rivet(12, t);
    rivet(t, h - 12);
  }
  paintStreaks(ctx, w, h, { seed: 1603, count: 40, color: '#5a4a32', alpha: 0.07, direction: 'y', minLen: 0.05, maxLen: 0.35 });
  grain(ctx, w, h, 1604, 0.025);
}

/** White glazed tiles, 4 x 4 per tile of the texture (15 cm each), grey grout gone brown with grease. */
export function paintTiles(ctx, w, h) {
  const t = w / 4;
  pixels(ctx, 0, 0, w, h, (x, y) => {
    const tx = Math.floor(x / t);
    const ty = Math.floor(y / t);
    const lx = x - tx * t;
    const ly = y - ty * t;
    const grout = lx < 3 || ly < 3;
    if (grout) return [96, 86, 70];
    const n = tfbm(x, y, w, 8, 3, 1701);
    const tone = 0.93 + hash(tx, ty, 1702) * 0.07;
    // a glaze highlight toward the top-left of each tile
    const hl = Math.max(0, 1 - (lx + ly) / (t * 0.9)) * 0.06;
    const k = tone * (0.94 + n * 0.06) + hl;
    return [232 * k, 230 * k, 218 * k];
  });
  paintBlotches(ctx, w, h, { seed: 1703, count: 12, color: 'rgba(110,90,50,1)', alpha: 0.08, minR: 0.08, maxR: 0.3 });
}

const CHAR_CELLS = 7;
const charCells = (() => {
  let fn = null;
  return () => fn || (fn = cells(CHAR_CELLS, 1801));
})();

/** Charred wood: black blocks with grey-brown sheen, split into an alligator pattern. 256 = 0.5 m. */
export function paintChar(ctx, w, h) {
  const c = charCells();
  pixels(ctx, 0, 0, w, h, (x, y) => {
    const { edge, f1, id } = c(x / w, y / h);
    const n = tfbm(x, y, w, 8, 3, 1802);
    const crack = edge < 0.05 ? 0.25 : 1;
    const dome = 0.7 + 0.3 * Math.max(0, 1 - f1 * 1.4);
    const k = crack * dome * (0.7 + n * 0.6) * (0.85 + (id % 7) * 0.03);
    // ash grey on the highs, black in the hollows, a little brown
    return [52 * k, 44 * k, 38 * k];
  });
  paintStreaks(ctx, w, h, { seed: 1803, count: 60, color: '#9a8a7a', alpha: 0.08, direction: 'x', minLen: 0.05, maxLen: 0.3 });
}

/** The glow in the cracks of the char (registered with paintChar). Emissive map: black where there is no glow. */
export function paintEmbers(ctx, w, h) {
  const c = charCells();
  pixels(ctx, 0, 0, w, h, (x, y) => {
    const { edge, id } = c(x / w, y / h);
    const n = tfbm(x, y, w, 6, 3, 1804);
    const live = (id % 3 === 0 ? 1 : 0.25) * Math.max(0, n * 2.2 - 0.95);
    const k = Math.max(0, 1 - edge / 0.075) * live;
    const k2 = k * k;
    return [255 * Math.min(1, k * 1.4), 120 * k2 + 40 * k, 30 * k2];
  });
}

/** Flat canvas hose: buff weave along u with a dark seam stripe and printed marks. 128 x 32. */
export function paintHose(ctx, w, h) {
  pixels(ctx, 0, 0, w, h, (x, y) => {
    const weave = (x % 2 === 0 ? 0.04 : -0.03) + (y % 2 === 0 ? 0.03 : -0.02);
    const n = tfbm(x, y, w, 8, 3, 1901) * 0.12;
    const k = 0.84 + weave + n;
    return [214 * k, 196 * k, 156 * k];
  });
  ctx.fillStyle = 'rgba(120,40,30,0.55)';
  ctx.fillRect(0, h * 0.46, w, 2);
  ctx.fillStyle = 'rgba(40,30,20,0.25)';
  ctx.fillRect(0, 0, w, 2);
  ctx.fillRect(0, h - 2, w, 2);
  paintBlotches(ctx, w, h, { seed: 1902, count: 6, color: 'rgba(60,40,20,1)', alpha: 0.12, minR: 0.1, maxR: 0.4 });
}

/** Three channels of tileable smooth noise at three scales (r coarse, g medium, b fine). 256 x 256, srgb false. */
export function paintNoise3(ctx, w, h) {
  pixels(ctx, 0, 0, w, h, (x, y) => [
    255 * tfbm(x, y, w, 4, 4, 2001),
    255 * tfbm(x, y, w, 8, 4, 2002),
    255 * tfbm(x, y, w, 16, 3, 2003),
  ]);
}

/** A white flame tongue: soft round body, drawn up into a point, alpha-shaped. 64 x 128. */
export function paintFlame(ctx, w, h) {
  ctx.clearRect(0, 0, w, h);
  const img = ctx.createImageData(w, h);
  const d = img.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w - 0.5; // -0.5..0.5
      const v = 1 - (y + 0.5) / h; // 0 bottom .. 1 top
      // the tongue's half width at height v: round at the bottom, tapering to a point
      const half = 0.46 * Math.sqrt(Math.max(0, Math.sin(Math.min(1, v * 1.15) * Math.PI))) * (1 - v * 0.55);
      const r = half > 0 ? Math.abs(u) / half : 9;
      let a = Math.max(0, 1 - r);
      a = a * a * (3 - 2 * a);
      a *= Math.min(1, v * 6) * Math.min(1, (1 - v) * 3);
      const i = (y * w + x) * 4;
      d[i] = d[i + 1] = d[i + 2] = 255;
      d[i + 3] = 255 * a;
    }
  }
  ctx.putImageData(img, 0, 0);
}

// ------------------------------------------------------------------------------------------ the atlas

/** Pixel rectangles [x, y, w, h] in the 1024 x 1024 galley atlas. (a) = decal with transparent surroundings. */
export const GATLAS = {
  size: 1024,
  fire: [0, 0, 256, 96], // (a) red FIRE stencil
  fireDoor: [256, 0, 512, 72], // (a) FIRE DOOR - KEEP SHUT stencil
  galley: [768, 0, 256, 72], // painted GALLEY board
  wireless: [768, 72, 256, 64], // brass WIRELESS plate
  wsign: [0, 96, 384, 112], // painted WIRELESS ROOM sign with an arrow
  pantry: [384, 96, 192, 48], // brass PANTRY plate
  bucket: [576, 96, 128, 64], // FIRE on the bucket (a)
  hoseNo: [704, 136, 128, 64], // FIRE HOSE No 3 small stencil (a)
  red: [832, 136, 64, 64],
  white: [896, 136, 64, 64],
  black: [960, 136, 64, 64],
  notice: [0, 208, 320, 224],
  stairGlass: [320, 208, 192, 320], // what shows through the stair doors' glass: the staircase's gold light, water
  wired: [512, 208, 128, 128], // wired glass with the fire behind it
  transom: [640, 208, 256, 64], // the wireless room's transom: warm lamplight through glass lettered WIRELESS
  spill: [896, 208, 128, 128], // a soft round spill of light (for the floor under a door)
  doorPanel: [512, 336, 128, 256], // a mahogany passage door with two raised panels
  soot: [0, 432, 256, 320], // (a) a soot plume rising from a doorway
  scorch: [640, 336, 256, 256], // (a) scorched, blistered paint
  menu: [256, 528, 128, 160], // a menu card in a brass frame (for the notice board side)
  steelPort: [896, 336, 128, 128], // the fire door's wired-glass port seen cold (dark)
  stain: [384, 592, 256, 256], // (a) a water stain / tide mark for the ceiling
};

/** UV rectangle [u0, v0, u1, v1] of an atlas region (canvas textures are flipped, so v runs upward). */
export function gatlasRect(name, inset = 1) {
  const [x, y, w, h] = GATLAS[name];
  const S = GATLAS.size;
  return [(x + inset) / S, 1 - (y + h - inset) / S, (x + w - inset) / S, 1 - (y + inset) / S];
}

function paintFireStencil(ctx, w, h) {
  ctx.clearRect(0, 0, w, h);
  stencil(ctx, 'FIRE', w / 2, h / 2 + 4, { size: 74, color: '#b4140c', spacing: 8, maxW: w - 24 });
}

function paintFireDoor(ctx, w, h) {
  ctx.clearRect(0, 0, w, h);
  stencil(ctx, 'FIRE DOOR - KEEP SHUT', w / 2, h / 2 + 3, { size: 46, color: '#b8180e', spacing: 4, maxW: w - 20 });
}

function paintGalleyBoard(ctx, w, h) {
  ctx.fillStyle = '#1a120c';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#e8dcc0';
  ctx.fillRect(4, 4, w - 8, h - 8);
  ctx.strokeStyle = '#7a5a2a';
  ctx.lineWidth = 2;
  ctx.strokeRect(9, 9, w - 18, h - 18);
  text(ctx, 'GALLEY', w / 2, h / 2 + 2, { size: 40, color: '#1a120c', spacing: 6, maxW: w - 40 });
  text(ctx, 'CREW ONLY', w / 2, h - 15, { size: 10, color: '#5a3a1a', spacing: 2 });
  paintBlotches(ctx, w, h, { seed: 2101, count: 8, color: 'rgba(40,24,10,1)', alpha: 0.25 });
}

function paintBrassPlate(ctx, w, h, label, seed) {
  brassField(ctx, w, h, seed);
  ctx.strokeStyle = 'rgba(60,36,8,0.9)';
  ctx.lineWidth = 3;
  ctx.strokeRect(4, 4, w - 8, h - 8);
  text(ctx, label, w / 2 + 1, h / 2 + 2.5, { size: h * 0.55, spacing: 4, color: 'rgba(255,240,190,0.5)', maxW: w - 46 });
  text(ctx, label, w / 2, h / 2 + 1, { size: h * 0.55, spacing: 4, color: '#24160a', maxW: w - 46 });
  screw(ctx, 13, h / 2, 4);
  screw(ctx, w - 13, h / 2, 4);
}

function paintWirelessSign(ctx, w, h) {
  ctx.fillStyle = '#20160e';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#ece0c2';
  ctx.fillRect(5, 5, w - 10, h - 10);
  ctx.strokeStyle = '#8a6a2a';
  ctx.lineWidth = 3;
  ctx.strokeRect(12, 12, w - 24, h - 24);
  text(ctx, 'WIRELESS ROOM', w / 2 - 34, h * 0.42, { size: 38, color: '#1a120c', spacing: 3, maxW: w - 120 });
  text(ctx, 'OFFICERS  .  RADIO OPERATOR', w / 2 - 34, h * 0.74, { size: 14, color: '#5a3a1a', spacing: 2, maxW: w - 130 });
  // an arrow toward the bow (to the right on a starboard wall seen from inside the passage)
  ctx.fillStyle = '#9a1a10';
  const ax = w - 50;
  const ay = h / 2;
  ctx.beginPath();
  ctx.moveTo(ax + 30, ay);
  ctx.lineTo(ax + 4, ay - 24);
  ctx.lineTo(ax + 4, ay - 9);
  ctx.lineTo(ax - 28, ay - 9);
  ctx.lineTo(ax - 28, ay + 9);
  ctx.lineTo(ax + 4, ay + 9);
  ctx.lineTo(ax + 4, ay + 24);
  ctx.closePath();
  ctx.fill();
  paintBlotches(ctx, w, h, { seed: 2201, count: 10, color: 'rgba(90,70,40,1)', alpha: 0.12 });
}

function paintBucket(ctx, w, h) {
  ctx.clearRect(0, 0, w, h);
  text(ctx, 'FIRE', w / 2, h / 2 + 2, { size: 40, font: STENCIL, weight: 'normal', color: '#f4ecd8', spacing: 4, maxW: w - 12 });
}

function paintHoseNo(ctx, w, h) {
  ctx.clearRect(0, 0, w, h);
  text(ctx, 'FIRE HOSE', w / 2, h * 0.34, { size: 20, font: STENCIL, weight: 'normal', color: '#f2e8d0', spacing: 2, maxW: w - 8 });
  text(ctx, 'No. 3  A DECK', w / 2, h * 0.74, { size: 14, font: STENCIL, weight: 'normal', color: '#f2e8d0', spacing: 1, maxW: w - 8 });
}

function swatch(ctx, w, h, base, seed, k = 0.1) {
  const rnd = mulberry32(seed);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = `rgba(${rnd() < 0.5 ? '0,0,0' : '255,255,255'},${rnd() * k})`;
    ctx.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 8, 2 + rnd() * 8);
  }
}

function paintNotice(ctx, w, h) {
  // a cork board in a mahogany frame, papers pinned on it, one hanging by a single pin
  ctx.fillStyle = '#3a1c10';
  ctx.fillRect(0, 0, w, h);
  pixels(ctx, 10, 10, w - 20, h - 20, (x, y) => {
    const n = hash(x, y, 2301) * 0.25 + tfbm(x, y, 128, 8, 2, 2302) * 0.2;
    const k = 0.75 + n;
    return [150 * k, 108 * k, 64 * k];
  });
  const rnd = mulberry32(2303);
  const paper = (x, y, pw, ph, rot, head, tone = '#efe6cc') => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(-pw / 2 + 3, -ph / 2 + 4, pw, ph);
    ctx.fillStyle = tone;
    ctx.fillRect(-pw / 2, -ph / 2, pw, ph);
    if (head) {
      ctx.fillStyle = '#7a1c14';
      ctx.fillRect(-pw / 2, -ph / 2, pw, 18);
      text(ctx, head, 0, -ph / 2 + 9, { size: 12, color: '#f4ead2', spacing: 1, maxW: pw - 8 });
    }
    ctx.fillStyle = 'rgba(30,24,18,0.7)';
    for (let ly = -ph / 2 + (head ? 26 : 10); ly < ph / 2 - 8; ly += 7) ctx.fillRect(-pw / 2 + 7, ly, (pw - 14) * (0.55 + rnd() * 0.45), 2);
    ctx.fillStyle = '#c02a1a';
    ctx.beginPath();
    ctx.arc(0, -ph / 2 + 5, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };
  paper(70, 70, 100, 96, -0.05, 'BOAT DRILL');
  paper(180, 64, 86, 80, 0.06, null, '#e6dcc0');
  paper(262, 92, 70, 120, 0.02, 'NOTICE');
  paper(110, 166, 120, 70, 0.32, 'GALLEY ROTA', '#e9e0c8'); // hanging by one pin, slewed by the list
  paper(226, 176, 80, 60, -0.1, null);
  paintBlotches(ctx, w, h, { seed: 2304, count: 8, color: 'rgba(30,20,10,1)', alpha: 0.18 });
}

function paintStairGlass(ctx, w, h) {
  // the grand staircase beyond the glazed doors: gold light high up, the stairs, water pouring down them
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#6a4618');
  g.addColorStop(0.4, '#3a2410');
  g.addColorStop(1, '#0e0804');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const c = ctx.createRadialGradient(w * 0.5, h * 0.1, 3, w * 0.5, h * 0.16, w * 0.9);
  c.addColorStop(0, 'rgba(255,236,170,1)');
  c.addColorStop(0.2, 'rgba(255,190,90,0.8)');
  c.addColorStop(0.6, 'rgba(150,90,30,0.3)');
  c.addColorStop(1, 'rgba(40,20,6,0)');
  ctx.fillStyle = c;
  ctx.fillRect(0, 0, w, h);
  const rnd = mulberry32(2401);
  for (let i = 0; i < 18; i++) {
    ctx.fillStyle = `rgba(255,248,220,${0.4 + rnd() * 0.6})`;
    ctx.fillRect(w * (0.3 + rnd() * 0.4), h * (0.05 + rnd() * 0.14), 2, 3 + rnd() * 5);
  }
  // the stairs going down (the doors stand at the head of the flight) and white water on them
  for (let i = 0; i < 9; i++) {
    const y = h * (0.62 + i * 0.045);
    ctx.fillStyle = 'rgba(16,10,6,0.85)';
    ctx.fillRect(0, y, w, h * 0.012);
    ctx.fillStyle = `rgba(220,226,220,${0.25 + rnd() * 0.25})`;
    for (let k = 0; k < 7; k++) ctx.fillRect(rnd() * w, y - 2, 6 + rnd() * 20, 2 + rnd() * 2);
  }
  paintStreaks(ctx, w, h * 0.4, { seed: 2402, count: 40, color: '#dfe8e4', alpha: 0.14, direction: 'y', minLen: 0.2, maxLen: 0.6 });
  ctx.fillStyle = 'rgba(12,8,4,0.85)';
  ctx.fillRect(0, h * 0.45, w * 0.07, h * 0.55);
  ctx.fillRect(w * 0.93, h * 0.45, w * 0.07, h * 0.55);
}

function paintWired(ctx, w, h, hot) {
  if (hot) {
    const g = ctx.createRadialGradient(w * 0.5, h * 0.62, 2, w * 0.5, h * 0.55, w * 0.75);
    g.addColorStop(0, '#fff2b0');
    g.addColorStop(0.3, '#ffa040');
    g.addColorStop(0.7, '#b0300a');
    g.addColorStop(1, '#300802');
    ctx.fillStyle = g;
  } else {
    ctx.fillStyle = '#1c2224';
  }
  ctx.fillRect(0, 0, w, h);
  // the wire mesh: a square grid set on the diagonal
  ctx.strokeStyle = hot ? 'rgba(40,10,0,0.75)' : 'rgba(150,160,160,0.45)';
  ctx.lineWidth = 1.4;
  for (let i = -w; i < w * 2; i += 12) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + h, h);
    ctx.moveTo(i, h);
    ctx.lineTo(i + h, 0);
    ctx.stroke();
  }
  if (!hot) paintStreaks(ctx, w, h, { seed: 2501, count: 10, color: '#ffffff', alpha: 0.12, direction: 'y', minLen: 0.3, maxLen: 0.8, width: 3 });
}

function paintTransom(ctx, w, h) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#ffcf80');
  g.addColorStop(1, '#c87a2a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const c = ctx.createRadialGradient(w * 0.4, h * 0.3, 2, w * 0.4, h * 0.4, w * 0.5);
  c.addColorStop(0, 'rgba(255,248,210,0.9)');
  c.addColorStop(1, 'rgba(255,200,120,0)');
  ctx.fillStyle = c;
  ctx.fillRect(0, 0, w, h);
  // gilt letters on the glass, seen from the passage
  text(ctx, 'WIRELESS', w / 2, h / 2 + 2, { size: 34, color: 'rgba(70,36,8,0.85)', spacing: 8, maxW: w - 30 });
  ctx.fillStyle = 'rgba(60,30,8,0.9)';
  ctx.fillRect(0, 0, w, 3);
  ctx.fillRect(0, h - 3, w, 3);
}

function paintSpill(ctx, w, h) {
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);
  const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  g.addColorStop(0, 'rgba(255,210,130,1)');
  g.addColorStop(0.45, 'rgba(170,110,50,0.45)');
  g.addColorStop(1, 'rgba(0,0,0,1)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

function paintDoorPanel(ctx, w, h) {
  pixels(ctx, 0, 0, w, h, (x, y) => {
    const n = tfbm(x * 0.3, y * 2, 128, 3, 3, 2601);
    const k = 0.75 + 0.25 * Math.sin((x + n * 20) * 0.5) * 0.3 + n * 0.3;
    return [112 * k, 50 * k, 28 * k];
  });
  bevelRect(ctx, 16, 18, w - 32, h * 0.42, 6, 'rgba(255,200,150,0.2)', 'rgba(20,5,0,0.45)');
  bevelRect(ctx, 16, h * 0.52, w - 32, h * 0.42, 6, 'rgba(255,200,150,0.2)', 'rgba(20,5,0,0.45)');
  ctx.strokeStyle = 'rgba(15,4,0,0.7)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, w - 2, h - 2);
}

function paintSoot(ctx, w, h) {
  // a plume of soot rising from the top of a doorway (the bottom edge of the decal), spreading and fading upward
  ctx.clearRect(0, 0, w, h);
  const rnd = mulberry32(2701);
  for (let i = 0; i < 70; i++) {
    const t = rnd();
    const y = h * (1 - t * 0.95);
    const spread = 0.18 + t * 0.32;
    const x = w * (0.5 + (rnd() - 0.5) * spread * 1.6);
    const r = w * (0.06 + t * 0.16) * (0.6 + rnd() * 0.6);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const a = (0.32 - t * 0.2) * (0.5 + rnd() * 0.5);
    g.addColorStop(0, `rgba(14,10,8,${a})`);
    g.addColorStop(1, 'rgba(14,10,8,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // fade to nothing at the sides
  ctx.save();
  ctx.globalCompositeOperation = 'destination-in';
  const f = ctx.createLinearGradient(0, 0, w, 0);
  f.addColorStop(0, 'rgba(0,0,0,0)');
  f.addColorStop(0.2, 'rgba(0,0,0,1)');
  f.addColorStop(0.8, 'rgba(0,0,0,1)');
  f.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = f;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

function paintScorch(ctx, w, h) {
  // scorched paint: a dark brown burn with blisters (light rims, dark centres) and peeling flakes, soft edges
  ctx.clearRect(0, 0, w, h);
  const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  g.addColorStop(0, 'rgba(26,16,10,0.85)');
  g.addColorStop(0.5, 'rgba(70,40,18,0.55)');
  g.addColorStop(0.8, 'rgba(120,80,40,0.25)');
  g.addColorStop(1, 'rgba(120,80,40,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const rnd = mulberry32(2801);
  for (let i = 0; i < 90; i++) {
    const a = rnd() * Math.PI * 2;
    const d = Math.sqrt(rnd()) * w * 0.42;
    const x = w / 2 + Math.cos(a) * d;
    const y = h / 2 + Math.sin(a) * d;
    const r = 2 + rnd() * 7 * (1 - d / (w * 0.5));
    ctx.fillStyle = `rgba(210,180,130,${0.25 + rnd() * 0.3})`;
    ctx.beginPath();
    ctx.arc(x - r * 0.25, y - r * 0.25, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(20,12,6,${0.5 + rnd() * 0.4})`;
    ctx.beginPath();
    ctx.arc(x + r * 0.15, y + r * 0.2, r * 0.8, 0, Math.PI * 2);
    ctx.fill();
  }
}

function paintMenu(ctx, w, h) {
  brassField(ctx, w, h, 2901);
  ctx.fillStyle = '#efe4c8';
  ctx.fillRect(10, 10, w - 20, h - 20);
  text(ctx, 'LUNCHEON', w / 2, 30, { size: 15, color: '#2a1a10', spacing: 2, maxW: w - 30 });
  ctx.fillStyle = 'rgba(30,24,18,0.6)';
  for (let y = 50; y < h - 20; y += 9) ctx.fillRect(22, y, w - 44 - (y % 3) * 6, 2);
}

function paintStain(ctx, w, h) {
  ctx.clearRect(0, 0, w, h);
  const rnd = mulberry32(3001);
  for (let i = 0; i < 7; i++) {
    const rx = w * (0.18 + rnd() * 0.26);
    const ry = h * (0.15 + rnd() * 0.24);
    ctx.strokeStyle = `rgba(110,84,52,${0.5 + rnd() * 0.35})`;
    ctx.lineWidth = 2 + rnd() * 3;
    ctx.beginPath();
    for (let a = 0; a <= 40; a++) {
      const t = (a / 40) * Math.PI * 2;
      const wob = 1 + (rnd() - 0.5) * 0.14;
      const x = w / 2 + Math.cos(t) * rx * wob;
      const y = h / 2 + Math.sin(t) * ry * wob;
      if (a === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}

export function paintGalleyAtlas(ctx, W, H) {
  ctx.clearRect(0, 0, W, H);
  region(ctx, 'fire', (w, h) => paintFireStencil(ctx, w, h));
  region(ctx, 'fireDoor', (w, h) => paintFireDoor(ctx, w, h));
  region(ctx, 'galley', (w, h) => paintGalleyBoard(ctx, w, h));
  region(ctx, 'wireless', (w, h) => paintBrassPlate(ctx, w, h, 'WIRELESS', 3101));
  region(ctx, 'wsign', (w, h) => paintWirelessSign(ctx, w, h));
  region(ctx, 'pantry', (w, h) => paintBrassPlate(ctx, w, h, 'PANTRY', 3102));
  region(ctx, 'bucket', (w, h) => paintBucket(ctx, w, h));
  region(ctx, 'hoseNo', (w, h) => paintHoseNo(ctx, w, h));
  region(ctx, 'red', (w, h) => swatch(ctx, w, h, '#a8160e', 3103));
  region(ctx, 'white', (w, h) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
  });
  region(ctx, 'black', (w, h) => {
    ctx.fillStyle = '#060404';
    ctx.fillRect(0, 0, w, h);
  });
  region(ctx, 'notice', (w, h) => paintNotice(ctx, w, h));
  region(ctx, 'stairGlass', (w, h) => paintStairGlass(ctx, w, h));
  region(ctx, 'wired', (w, h) => paintWired(ctx, w, h, true));
  region(ctx, 'steelPort', (w, h) => paintWired(ctx, w, h, false));
  region(ctx, 'transom', (w, h) => paintTransom(ctx, w, h));
  region(ctx, 'spill', (w, h) => paintSpill(ctx, w, h));
  region(ctx, 'doorPanel', (w, h) => paintDoorPanel(ctx, w, h));
  region(ctx, 'soot', (w, h) => paintSoot(ctx, w, h));
  region(ctx, 'scorch', (w, h) => paintScorch(ctx, w, h));
  region(ctx, 'menu', (w, h) => paintMenu(ctx, w, h));
  region(ctx, 'stain', (w, h) => paintStain(ctx, w, h));
}
