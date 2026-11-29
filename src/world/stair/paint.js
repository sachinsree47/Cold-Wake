// Canvas painters for the Part 4 grand staircase set (world/stair). Every function has the makeCanvasTexture
// signature (ctx, w, h). Everything is seeded so the set looks the same on every run. Only ever executed in the
// browser (inside makeCanvasTexture), never at import time.
//
//   paintPanel      dark mahogany wall panelling with gilt beading: one bay, 1.0 m wide x 2.0 m tall (256 x 512)
//   paintFloor      the B deck hall floor: cream marble squares, black diamonds, brass strips (512 = 2.4 m)
//   paintCeiling    a coffered plaster ceiling, cream and gilt (256 = 1.2 m)
//   paintRunner     the stair carpet: crimson with gold borders; u ACROSS the runner, v along it (256 = 0.6 m)
//   paintDome       the leaded glass of the dome, night behind it (512, radial: u = angle, v = up the dome)
//   SATLAS / satlasRect / paintStairAtlas   the 1024 sheet of one-off detail: the stopped clock (11:52), two
//                   paintings, the A DECK board, the mirror glass, the balustrade ironwork (alpha), a palm frond
//                   (alpha), door faces, the fire glow, and small swatches (wood, leather, brass, velvet...)

import { mulberry32, lerp } from '../../core/mathx.js';

function hash(x, y, seed) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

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

function tfbm(px, py, size, cells, octaves = 4, seed = 0) {
  let amp = 0.5;
  let sum = 0;
  let norm = 0;
  let c = cells;
  for (let i = 0; i < octaves; i++) {
    sum += amp * tnoise((px / size) * c, (py / size) * c, c, seed + i * 31);
    norm += amp;
    amp *= 0.5;
    c *= 2;
  }
  return sum / norm;
}

// putImageData ignores the canvas transform: inside region() the region's corner is added here instead
let OX = 0;
let OY = 0;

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
  ctx.putImageData(img, x0 + OX, y0 + OY);
}

const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const mul3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k];

/** Dark mahogany grain (grain along y unless alongX). */
function mahogany(x, y, size, seed, alongX = false, base = [92, 40, 22], dark = [44, 16, 9]) {
  const a = alongX ? x : y;
  const b = alongX ? y : x;
  const warp = tfbm(a * 0.25, b, size, 3, 3, seed) * 26;
  const fine = Math.sin((b + warp) * 0.9) * 0.5 + 0.5;
  const ribbon = Math.sin((b + warp * 0.6) * 0.11 + tfbm(a, b, size, 2, 2, seed + 5) * 5) * 0.5 + 0.5;
  let c = mix3(base, dark, fine * 0.4 + ribbon * 0.4);
  c = mul3(c, 0.92 + 0.08 * ribbon);
  return c;
}

const GILT = 'rgb(214,170,88)';
const GILT_DARK = 'rgb(120,82,30)';

function giltLine(ctx, x, y, w, h, width = 3) {
  ctx.save();
  ctx.lineWidth = width;
  ctx.strokeStyle = GILT_DARK;
  ctx.strokeRect(x + 1, y + 1, w, h);
  ctx.strokeStyle = GILT;
  ctx.strokeRect(x, y, w, h);
  ctx.restore();
}

function bevel(ctx, x, y, w, h, s, light, dark) {
  ctx.save();
  ctx.fillStyle = light;
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  ctx.lineTo(x, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w - s, y + s);
  ctx.lineTo(x + s, y + s);
  ctx.lineTo(x + s, y + h - s);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.moveTo(x + w, y);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x + s, y + h - s);
  ctx.lineTo(x + w - s, y + h - s);
  ctx.lineTo(x + w - s, y + s);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function text(ctx, str, x, y, { size = 20, font = 'Georgia, "Times New Roman", serif', weight = 'bold', color = '#222', align = 'center', spacing = 0 } = {}) {
  ctx.save();
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  if (spacing) {
    const chars = [...str];
    const widths = chars.map((c) => ctx.measureText(c).width + spacing);
    const total = widths.reduce((a, b) => a + b, 0) - spacing;
    let cx = x - total / 2;
    ctx.textAlign = 'left';
    chars.forEach((c, i) => {
      ctx.fillText(c, cx, y);
      cx += widths[i];
    });
  } else ctx.fillText(str, x, y);
  ctx.restore();
}

// ------------------------------------------------------------------------------------------ tiling surfaces

/** One bay of panelling: a tall raised panel over a dado panel, gilt beads, 1.0 m x 2.0 m. */
export function paintPanel(ctx, w, h) {
  pixels(ctx, 0, 0, w, h, (x, y) => mahogany(x, y, 256, 201));
  const stile = 26;
  // stiles and rails get their own grain
  pixels(ctx, 0, 0, w, 30, (x, y) => mahogany(x, y, 256, 202, true));
  pixels(ctx, 0, 300, w, 36, (x, y) => mahogany(x, y + 300, 256, 203, true));
  pixels(ctx, 0, h - 34, w, 34, (x, y) => mahogany(x, y + 600, 256, 204, true));
  const panel = (x, y, pw, ph, seed) => {
    pixels(ctx, x, y, pw, ph, (px, py) => mul3(mahogany(px + x, py + y, 256, seed, false, [104, 46, 25], [52, 19, 10]), 1.04));
    bevel(ctx, x, y, pw, ph, 10, 'rgba(255,200,150,0.16)', 'rgba(15,4,0,0.45)');
    giltLine(ctx, x + 14, y + 14, pw - 28, ph - 28, 2.5);
  };
  panel(stile, 44, w - stile * 2, 300 - 44 - 14, 205);
  panel(stile, 350, w - stile * 2, h - 34 - 350 - 14, 206);
  // joint shadows, the dado bead (gilt) and a varnish sheen
  ctx.fillStyle = 'rgba(8,2,0,0.6)';
  ctx.fillRect(0, 0, 3, h);
  ctx.fillStyle = 'rgba(255,210,160,0.1)';
  ctx.fillRect(3, 0, 2, h);
  ctx.fillStyle = GILT_DARK;
  ctx.fillRect(0, 316, w, 6);
  ctx.fillStyle = GILT;
  ctx.fillRect(0, 315, w, 3);
  const g = ctx.createLinearGradient(0, 0, w, 0);
  g.addColorStop(0, 'rgba(255,230,190,0.0)');
  g.addColorStop(0.45, 'rgba(255,230,190,0.07)');
  g.addColorStop(1, 'rgba(0,0,0,0.08)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

/** Cream marble squares set diagonally with black diamonds and thin brass strips. 512 = 2.4 m. */
export function paintFloor(ctx, w, h) {
  const N = 4; // squares across
  pixels(ctx, 0, 0, w, h, (x, y) => {
    const u = (x / w) * N;
    const v = (y / h) * N;
    const fu = u % 1;
    const fv = v % 1;
    const vein = Math.abs(Math.sin((x + tfbm(x, y, w, 4, 4, 301) * 160) * 0.035 + y * 0.012));
    const n = tfbm(x, y, w, 8, 3, 302);
    let c = mix3([226, 214, 190], [196, 182, 156], n);
    c = mix3(c, [150, 138, 120], Math.pow(1 - vein, 18) * 0.7);
    // black diamond at each corner of the squares
    const d = Math.min(fu, 1 - fu) + Math.min(fv, 1 - fv);
    if (d < 0.2) {
      c = mix3([28, 24, 26], [56, 50, 52], n);
      c = mix3(c, [120, 112, 110], Math.pow(1 - vein, 24) * 0.6);
    }
    if (Math.abs(d - 0.2) < 0.012) c = [176, 136, 66];
    // joints
    if (fu < 0.006 || fv < 0.006 || fu > 0.994 || fv > 0.994) c = mul3(c, 0.7);
    return c;
  });
}

/** Coffered ceiling: deep cream coffers, gilt bead round each, a rosette in the middle. 256 = 1.2 m. */
export function paintCeiling(ctx, w, h) {
  pixels(ctx, 0, 0, w, h, (x, y) => {
    const n = tfbm(x, y, w, 6, 3, 401);
    const k = 0.9 + n * 0.1;
    return [226 * k, 214 * k, 186 * k];
  });
  bevel(ctx, 18, 18, w - 36, h - 36, 16, 'rgba(255,250,235,0.5)', 'rgba(90,70,40,0.45)');
  ctx.fillStyle = 'rgba(160,140,100,0.25)';
  ctx.fillRect(34, 34, w - 68, h - 68);
  giltLine(ctx, 38, 38, w - 76, h - 76, 3);
  giltLine(ctx, 10, 10, w - 20, h - 20, 2);
  const cx = w / 2;
  ctx.save();
  ctx.translate(cx, cx);
  for (let i = 0; i < 8; i++) {
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = GILT;
    ctx.beginPath();
    ctx.ellipse(0, -16, 6, 15, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = GILT_DARK;
  ctx.beginPath();
  ctx.arc(0, 0, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Stair carpet: u across (0..1 = the runner's width), v along. Gold borders, crimson field, gold lozenges. */
export function paintRunner(ctx, w, h) {
  pixels(ctx, 0, 0, w, h, (x, y) => {
    const u = x / w;
    const v = y / h;
    const edge = Math.min(u, 1 - u);
    const fibre = 0.88 + hash(x, y, 501) * 0.14 + tfbm(x, y, w, 8, 2, 502) * 0.08;
    let c;
    if (edge < 0.025) c = [40, 14, 16];
    else if (edge < 0.05) c = [178, 132, 58];
    else if (edge < 0.09) c = [70, 16, 22];
    else if (edge < 0.1) c = [178, 132, 58];
    else {
      const uu = (u - 0.1) / 0.8;
      const d = Math.abs(((uu * 3) % 1) - 0.5) * 1.2 + Math.abs(((v * 2) % 1) - 0.5);
      c = [128, 20, 28];
      if (d < 0.36 && d > 0.29) c = [178, 132, 58];
      else if (d < 0.2) c = [72, 24, 40];
      else if (d < 0.23) c = [160, 112, 50];
    }
    return mul3(c, fibre);
  });
}

/** The dome's leaded glass: u around, v up. Amber and green panes in a radial lead net over a deep night blue. */
export function paintDome(ctx, w, h) {
  const ribs = 16;
  pixels(ctx, 0, 0, w, h, (x, y) => {
    const u = x / w;
    const v = 1 - y / h; // 0 at the rim .. 1 at the crown
    const seg = (u * ribs) % 1;
    const ring = v * 5;
    const fr = ring % 1;
    const pane = Math.floor(u * ribs) + Math.floor(ring) * 31;
    const tint = hash(pane, 7, 601);
    let c;
    if (v < 0.42) c = tint < 0.5 ? [150, 118, 52] : [118, 132, 74]; // amber / green outer panes
    else c = [30, 44, 78]; // the clear upper panes: the night sky
    c = mul3(c, 0.75 + 0.35 * tfbm(x, y, w, 8, 3, 602));
    // a few stars through the clear panes
    if (v >= 0.42 && hash(x, y, 603) > 0.9975) c = [210, 220, 240];
    // lead cames
    const lead = Math.min(seg, 1 - seg) * (1 - v * 0.9) < 0.018 || Math.min(fr, 1 - fr) < 0.035;
    if (lead) c = [22, 18, 14];
    return c;
  });
}

// ------------------------------------------------------------------------------------------ the atlas

export const SATLAS = {
  size: 1024,
  clock: [0, 0, 256, 256],
  painting: [256, 0, 384, 256],
  portrait: [640, 0, 192, 256],
  boardA: [832, 0, 192, 96],
  boardB: [832, 96, 192, 96],
  mirror: [0, 256, 128, 384],
  iron: [128, 256, 256, 352], // (a)
  palm: [384, 256, 256, 256], // (a)
  door: [640, 256, 256, 512],
  wood: [896, 256, 64, 64],
  leather: [960, 256, 64, 64],
  canvas: [896, 320, 64, 64],
  brass: [960, 320, 64, 64],
  white: [896, 384, 32, 32],
  black: [928, 384, 32, 32],
  velvet: [960, 384, 64, 64],
  plaster: [896, 448, 64, 64],
  dark: [960, 448, 64, 64],
  pot: [896, 512, 128, 128],
  fire: [0, 640, 256, 128],
  label: [896, 640, 128, 64],
  board: [128, 608, 256, 32], // (a) a splintered plank
};

/** UV rectangle [u0, v0, u1, v1] of an atlas region (canvas textures are flipped, so v runs upward). */
export function satlasRect(name, inset = 1) {
  const [x, y, w, h] = SATLAS[name];
  const S = SATLAS.size;
  return [(x + inset) / S, 1 - (y + h - inset) / S, (x + w - inset) / S, 1 - (y + inset) / S];
}

function region(ctx, name, fn) {
  const [x, y, w, h] = SATLAS[name];
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.translate(x, y);
  OX = x;
  OY = y;
  try {
    fn(w, h, x, y);
  } finally {
    OX = 0;
    OY = 0;
    ctx.restore();
  }
}

function paintClock(ctx, w, h) {
  const cx = w / 2;
  const R = w / 2 - 6;
  ctx.fillStyle = '#3a1a0c';
  ctx.fillRect(0, 0, w, h);
  const g = ctx.createRadialGradient(cx, cx, R * 0.2, cx, cx, R);
  g.addColorStop(0, '#f2e8d0');
  g.addColorStop(1, '#d8c8a0');
  ctx.fillStyle = GILT;
  ctx.beginPath();
  ctx.arc(cx, cx, R, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cx, R - 12, 0, Math.PI * 2);
  ctx.fill();
  const numerals = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    text(ctx, numerals[i], cx + Math.sin(a) * (R - 36), cx - Math.cos(a) * (R - 36), { size: 19, color: '#1c140c' });
  }
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    const r0 = R - 18;
    const r1 = i % 5 === 0 ? R - 26 : R - 21;
    ctx.strokeStyle = '#1c140c';
    ctx.lineWidth = i % 5 === 0 ? 2.5 : 1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.sin(a) * r0, cx - Math.cos(a) * r0);
    ctx.lineTo(cx + Math.sin(a) * r1, cx - Math.cos(a) * r1);
    ctx.stroke();
  }
  text(ctx, 'MERIDIAN', cx, cx + 38, { size: 13, color: '#4a3010', spacing: 2 });
  // stopped at 11:52
  const hand = (angle, len, width) => {
    ctx.save();
    ctx.translate(cx, cx);
    ctx.rotate(angle);
    ctx.fillStyle = '#120c08';
    ctx.beginPath();
    ctx.moveTo(-width, 12);
    ctx.lineTo(0, -len);
    ctx.lineTo(width, 12);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };
  hand(((11 + 52 / 60) / 12) * Math.PI * 2, R * 0.5, 6);
  hand((52 / 60) * Math.PI * 2, R * 0.74, 4);
  ctx.fillStyle = GILT;
  ctx.beginPath();
  ctx.arc(cx, cx, 6, 0, Math.PI * 2);
  ctx.fill();
  // the glass is cracked
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 1;
  const rnd = mulberry32(611);
  for (let i = 0; i < 6; i++) {
    let x = cx + 40;
    let y = cx - 50;
    ctx.beginPath();
    ctx.moveTo(x, y);
    const a = rnd() * Math.PI * 2;
    for (let s = 0; s < 5; s++) {
      x += Math.cos(a + (rnd() - 0.5)) * 18;
      y += Math.sin(a + (rnd() - 0.5)) * 18;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}

function frame(ctx, w, h, t = 18) {
  ctx.fillStyle = GILT_DARK;
  ctx.fillRect(0, 0, w, h);
  bevel(ctx, 0, 0, w, h, t, 'rgb(236,196,112)', 'rgb(110,74,26)');
  bevel(ctx, t, t, w - 2 * t, h - 2 * t, 4, 'rgb(90,60,20)', 'rgb(240,206,130)');
}

function paintSeascape(ctx, w, h) {
  frame(ctx, w, h);
  const x0 = 22;
  const y0 = 22;
  const iw = w - 44;
  const ih = h - 44;
  const sky = ctx.createLinearGradient(0, y0, 0, y0 + ih * 0.6);
  sky.addColorStop(0, '#5a6a78');
  sky.addColorStop(1, '#c8b890');
  ctx.fillStyle = sky;
  ctx.fillRect(x0, y0, iw, ih * 0.6);
  const sea = ctx.createLinearGradient(0, y0 + ih * 0.6, 0, y0 + ih);
  sea.addColorStop(0, '#3c5660');
  sea.addColorStop(1, '#1c2a30');
  ctx.fillStyle = sea;
  ctx.fillRect(x0, y0 + ih * 0.6, iw, ih * 0.4);
  // a liner under way, smoke streaming
  const hy = y0 + ih * 0.6;
  ctx.fillStyle = '#18140f';
  ctx.beginPath();
  ctx.moveTo(x0 + iw * 0.25, hy - 4);
  ctx.lineTo(x0 + iw * 0.72, hy - 4);
  ctx.lineTo(x0 + iw * 0.7, hy + 8);
  ctx.lineTo(x0 + iw * 0.28, hy + 8);
  ctx.fill();
  ctx.fillStyle = '#e8e0cc';
  ctx.fillRect(x0 + iw * 0.33, hy - 14, iw * 0.3, 10);
  for (const f of [0.4, 0.5, 0.6]) {
    ctx.fillStyle = '#a8401c';
    ctx.fillRect(x0 + iw * f, hy - 30, 9, 16);
    ctx.fillStyle = 'rgba(60,60,60,0.35)';
    ctx.beginPath();
    ctx.ellipse(x0 + iw * f - 30, hy - 40, 34, 7, -0.1, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(230,230,220,0.35)';
  const rnd = mulberry32(621);
  for (let i = 0; i < 40; i++) {
    const x = x0 + rnd() * iw;
    const y = hy + 12 + rnd() * ih * 0.35;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 6 + rnd() * 10, y);
    ctx.stroke();
  }
}

function paintPortrait(ctx, w, h) {
  frame(ctx, w, h, 16);
  const x0 = 20;
  const y0 = 20;
  const iw = w - 40;
  const ih = h - 40;
  const g = ctx.createRadialGradient(x0 + iw / 2, y0 + ih * 0.4, 10, x0 + iw / 2, y0 + ih * 0.4, ih * 0.7);
  g.addColorStop(0, '#5a4a34');
  g.addColorStop(1, '#1a140c');
  ctx.fillStyle = g;
  ctx.fillRect(x0, y0, iw, ih);
  // a captain in dark uniform
  ctx.fillStyle = '#14161c';
  ctx.beginPath();
  ctx.ellipse(x0 + iw / 2, y0 + ih * 0.92, iw * 0.42, ih * 0.32, 0, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = '#c89a78';
  ctx.beginPath();
  ctx.ellipse(x0 + iw / 2, y0 + ih * 0.42, iw * 0.16, ih * 0.13, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#d8d4cc';
  ctx.beginPath();
  ctx.ellipse(x0 + iw / 2, y0 + ih * 0.52, iw * 0.13, ih * 0.06, 0, 0, Math.PI);
  ctx.fill();
  ctx.fillStyle = '#101218';
  ctx.fillRect(x0 + iw * 0.32, y0 + ih * 0.26, iw * 0.36, ih * 0.07);
  ctx.fillStyle = GILT;
  ctx.fillRect(x0 + iw * 0.44, y0 + ih * 0.28, iw * 0.12, ih * 0.03);
  for (const s of [-1, 1]) {
    ctx.fillStyle = GILT;
    ctx.fillRect(x0 + iw / 2 + s * iw * 0.06 - 3, y0 + ih * 0.7, 6, 6);
    ctx.fillRect(x0 + iw / 2 + s * iw * 0.06 - 3, y0 + ih * 0.8, 6, 6);
  }
}

function paintBoard(ctx, w, h, label) {
  pixels(ctx, 0, 0, w, h, (x, y) => mahogany(x, y, 256, 631, true, [70, 30, 16], [36, 14, 8]));
  bevel(ctx, 0, 0, w, h, 6, 'rgba(255,210,150,0.25)', 'rgba(0,0,0,0.5)');
  giltLine(ctx, 10, 10, w - 20, h - 20, 2);
  text(ctx, label, w / 2, h / 2 + 2, { size: 40, color: '#e4bc6c', spacing: 7 });
}

function paintMirrorGlass(ctx, w, h) {
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, '#6a6458');
  g.addColorStop(0.35, '#2e2a26');
  g.addColorStop(0.55, '#5a544a');
  g.addColorStop(1, '#1c1a18');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.globalAlpha = 0.18;
  ctx.fillStyle = '#fff2d8';
  ctx.beginPath();
  ctx.moveTo(w * 0.2, 0);
  ctx.lineTo(w * 0.45, 0);
  ctx.lineTo(w * 0.1, h);
  ctx.lineTo(-w * 0.15, h);
  ctx.fill();
  ctx.restore();
  // a long crack across the glass
  ctx.strokeStyle = 'rgba(255,250,235,0.6)';
  ctx.lineWidth = 1.2;
  const rnd = mulberry32(641);
  let x = w * 0.15;
  let y = h * 0.3;
  ctx.beginPath();
  ctx.moveTo(x, y);
  while (x < w) {
    x += 6 + rnd() * 10;
    y += (rnd() - 0.3) * 18;
    ctx.lineTo(x, y);
  }
  ctx.stroke();
  // silvering lost at the edges
  ctx.fillStyle = 'rgba(10,8,6,0.35)';
  for (let i = 0; i < 14; i++) {
    ctx.beginPath();
    ctx.arc(rnd() < 0.5 ? rnd() * 12 : w - rnd() * 12, rnd() * h, 3 + rnd() * 8, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Wrought-iron balustrade panel with gilt scrolls (Edwardian liner style): transparent between the bars. */
function paintIron(ctx, w, h) {
  ctx.clearRect(0, 0, w, h);
  const iron = '#1a1410';
  ctx.lineCap = 'round';
  // frame bars
  ctx.strokeStyle = iron;
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(0, 6);
  ctx.lineTo(w, 6);
  ctx.moveTo(0, h - 8);
  ctx.lineTo(w, h - 8);
  ctx.moveTo(5, 0);
  ctx.lineTo(5, h);
  ctx.stroke();
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(0, h - 46);
  ctx.lineTo(w, h - 46);
  ctx.stroke();
  // two big C scrolls back to back, and a central rosette
  const scroll = (cx, cy, r, dir, turns, col, lw) => {
    ctx.strokeStyle = col;
    ctx.lineWidth = lw;
    ctx.beginPath();
    for (let i = 0; i <= 60; i++) {
      const t = i / 60;
      const a = dir * t * turns * Math.PI * 2;
      const rr = r * (1 - t * 0.78);
      const x = cx + Math.cos(a) * rr;
      const y = cy + Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  };
  const mid = w / 2;
  for (const s of [-1, 1]) {
    const cx = mid + s * w * 0.24;
    scroll(cx, h * 0.3, w * 0.2, s, 1.3, iron, 8);
    scroll(cx, h * 0.3, w * 0.2, s, 1.3, GILT, 3);
    scroll(cx, h * 0.68, w * 0.17, -s, 1.25, iron, 8);
    scroll(cx, h * 0.68, w * 0.17, -s, 1.25, GILT, 3);
  }
  ctx.strokeStyle = iron;
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(mid, 6);
  ctx.lineTo(mid, h - 46);
  ctx.stroke();
  ctx.fillStyle = GILT;
  ctx.beginPath();
  ctx.arc(mid, h * 0.48, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = GILT_DARK;
  ctx.beginPath();
  ctx.arc(mid, h * 0.48, 7, 0, Math.PI * 2);
  ctx.fill();
  // little bars in the bottom band
  ctx.strokeStyle = iron;
  ctx.lineWidth = 6;
  for (let x = 20; x < w; x += 28) {
    ctx.beginPath();
    ctx.moveTo(x, h - 46);
    ctx.lineTo(x, h - 8);
    ctx.stroke();
  }
}

function paintPalm(ctx, w, h) {
  ctx.clearRect(0, 0, w, h);
  // one arching frond: a stem from the bottom centre with leaflets on both sides
  const rnd = mulberry32(651);
  const pts = [];
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    pts.push([w * 0.5 + Math.sin(t * 1.6) * w * 0.12, h - t * h * 0.95]);
  }
  for (let i = 2; i < pts.length; i++) {
    const [x, y] = pts[i];
    const t = i / pts.length;
    const len = w * 0.42 * Math.sin(Math.PI * Math.min(1, t * 1.1));
    for (const s of [-1, 1]) {
      const g = ctx.createLinearGradient(x, y, x + s * len, y + len * 0.4);
      g.addColorStop(0, '#2e4a1c');
      g.addColorStop(1, '#5e7a30');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x, y - 3);
      ctx.quadraticCurveTo(x + s * len * 0.5, y - 10 - rnd() * 6, x + s * len, y + len * 0.35);
      ctx.quadraticCurveTo(x + s * len * 0.5, y + 4, x, y + 3);
      ctx.fill();
    }
  }
  ctx.strokeStyle = '#3a3014';
  ctx.lineWidth = 4;
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.stroke();
}

/** A door leaf face: mahogany, two tall glazed panels over a solid one, brass push plate and kick plate. */
function paintDoor(ctx, w, h) {
  pixels(ctx, 0, 0, w, h, (x, y) => mahogany(x, y, 256, 661, false, [96, 42, 23], [48, 18, 9]));
  bevel(ctx, 0, 0, w, h, 8, 'rgba(255,210,160,0.2)', 'rgba(10,3,0,0.5)');
  // the glass panel (dark, a gleam)
  const gx = 34;
  const gy = 40;
  const gw = w - 68;
  const gh = h * 0.48;
  ctx.fillStyle = '#16181a';
  ctx.fillRect(gx, gy, gw, gh);
  const g = ctx.createLinearGradient(gx, gy, gx + gw, gy + gh);
  g.addColorStop(0, 'rgba(255,220,160,0.18)');
  g.addColorStop(0.5, 'rgba(255,220,160,0.02)');
  g.addColorStop(1, 'rgba(255,220,160,0.1)');
  ctx.fillStyle = g;
  ctx.fillRect(gx, gy, gw, gh);
  giltLine(ctx, gx - 4, gy - 4, gw + 8, gh + 8, 4);
  // bars of the glazing
  ctx.fillStyle = GILT_DARK;
  ctx.fillRect(gx + gw / 2 - 2, gy, 4, gh);
  ctx.fillRect(gx, gy + gh / 3 - 2, gw, 4);
  // lower raised panel
  const py = gy + gh + 30;
  bevel(ctx, gx, py, gw, h - py - 70, 10, 'rgba(255,200,150,0.16)', 'rgba(15,4,0,0.45)');
  giltLine(ctx, gx + 14, py + 14, gw - 28, h - py - 98, 2);
  // brass kick plate and push plate
  const kp = ctx.createLinearGradient(0, h - 52, 0, h - 8);
  kp.addColorStop(0, '#e2b868');
  kp.addColorStop(1, '#8a6224');
  ctx.fillStyle = kp;
  ctx.fillRect(10, h - 52, w - 20, 44);
  ctx.fillStyle = '#d8ac5c';
  ctx.fillRect(w - 46, gy + gh + 4, 22, 14);
}

function paintFire(ctx, w, h) {
  const g = ctx.createRadialGradient(w * 0.5, h * 0.95, 4, w * 0.5, h * 0.8, w * 0.6);
  g.addColorStop(0, '#fff0b0');
  g.addColorStop(0.25, '#ff9a30');
  g.addColorStop(0.6, '#a83a0c');
  g.addColorStop(1, '#200804');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // smoke banks across the top
  const rnd = mulberry32(671);
  for (let i = 0; i < 30; i++) {
    ctx.fillStyle = `rgba(20,12,8,${0.15 + rnd() * 0.25})`;
    ctx.beginPath();
    ctx.ellipse(rnd() * w, rnd() * h * 0.5, 20 + rnd() * 40, 8 + rnd() * 14, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function swatch(ctx, name, fn) {
  region(ctx, name, (w, h) => pixels(ctx, 0, 0, w, h, fn));
}

export function paintStairAtlas(ctx, W, H) {
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, W, H);
  region(ctx, 'clock', (w, h) => paintClock(ctx, w, h));
  region(ctx, 'painting', (w, h) => paintSeascape(ctx, w, h));
  region(ctx, 'portrait', (w, h) => paintPortrait(ctx, w, h));
  region(ctx, 'boardA', (w, h) => paintBoard(ctx, w, h, 'A DECK'));
  region(ctx, 'boardB', (w, h) => paintBoard(ctx, w, h, 'B DECK'));
  region(ctx, 'mirror', (w, h) => paintMirrorGlass(ctx, w, h));
  region(ctx, 'iron', (w, h) => paintIron(ctx, w, h));
  region(ctx, 'palm', (w, h) => paintPalm(ctx, w, h));
  region(ctx, 'door', (w, h) => paintDoor(ctx, w, h));
  region(ctx, 'fire', (w, h) => paintFire(ctx, w, h));
  swatch(ctx, 'wood', (x, y) => mahogany(x, y, 64, 681, true, [120, 62, 32], [70, 34, 16]));
  swatch(ctx, 'leather', (x, y) => mul3([96, 58, 34], 0.85 + tfbm(x, y, 64, 4, 3, 682) * 0.3));
  swatch(ctx, 'canvas', (x, y) => mul3([164, 140, 98], 0.85 + hash(x, y, 683) * 0.1 + ((x + y) % 3 === 0 ? 0.05 : 0)));
  swatch(ctx, 'brass', (x, y) => mul3([214, 172, 92], 0.8 + tfbm(x, y, 64, 4, 3, 684) * 0.35));
  swatch(ctx, 'white', () => [236, 232, 222]);
  swatch(ctx, 'black', () => [20, 18, 16]);
  swatch(ctx, 'velvet', (x, y) => mul3([120, 18, 26], 0.8 + tfbm(x, y, 64, 8, 3, 685) * 0.3));
  swatch(ctx, 'plaster', (x, y) => mul3([228, 220, 200], 0.9 + hash(x, y, 686) * 0.1));
  swatch(ctx, 'dark', (x, y) => mahogany(x, y, 64, 687, true, [62, 26, 14], [30, 11, 6]));
  region(ctx, 'pot', (w, h) => {
    ctx.fillStyle = '#1e3a4a';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#c8b070';
    for (let y = 12; y < h; y += 40) ctx.fillRect(0, y, w, 4);
    ctx.strokeStyle = '#e8dcc0';
    ctx.lineWidth = 3;
    for (let x = 16; x < w; x += 32) {
      ctx.beginPath();
      ctx.arc(x, h / 2, 10, 0, Math.PI * 2);
      ctx.stroke();
    }
  });
  region(ctx, 'label', (w, h) => {
    ctx.fillStyle = '#e8dcc0';
    ctx.fillRect(0, 0, w, h);
    text(ctx, 'S.S. MERIDIAN', w / 2, h / 2, { size: 14, color: '#5a1a12' });
  });
  region(ctx, 'board', (w, h) => {
    ctx.clearRect(0, 0, w, h);
    pixels(ctx, 0, 0, w, h, (x, y) => {
      const edge = Math.abs(y - h / 2) < h / 2 - 2 - Math.abs(Math.sin(x * 0.37)) * 6 * (x > w - 40 ? 1 : 0);
      return [...mahogany(x, y, 64, 688, true, [130, 92, 56], [80, 52, 30]), edge ? 255 : 0];
    });
  });
}
