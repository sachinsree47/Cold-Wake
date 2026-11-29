// Canvas painters for the cabin set. Every function has the makeCanvasTexture signature (ctx, w, h) and paints
// a small hand-painted-looking texture: tiling surfaces (carpet, panelling, wallpaper, hull plate...) and the
// two 1024 sheets that carry one-off detail (the door faces and the prop / sign atlas).
// Everything is seeded so the set looks the same on every run. Only ever executed in the browser.

import { mulberry32, smoothstep, lerp } from '../../core/mathx.js';
import { paintStreaks, paintBlotches } from '../../core/textures.js';

// ------------------------------------------------------------------------------------------ helpers

/** Integer hash -> [0, 1). */
function hash(x, y, seed) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Value noise that tiles with the given integer period (so painted textures repeat seamlessly). */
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

/** Tileable fractal noise over a canvas of size w x h; `cells` = lattice cells across the canvas at octave 0. */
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

/**
 * Per-pixel painter: fn(x, y) -> [r, g, b] (0..255) overwriting the region given. Uses createImageData, so the
 * canvas is never read back (read-backs make the browser warn and slow the canvas down).
 */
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
  ctx.putImageData(img, x0, y0);
}

/** Fine grain without reading the canvas back: a noise layer drawn over the region in 'overlay' mode. */
function paintNoise(ctx, w, h, { seed = 1, strength = 0.05, mono = true } = {}) {
  const layer = document.createElement('canvas');
  layer.width = w;
  layer.height = h;
  const lctx = layer.getContext('2d');
  const img = lctx.createImageData(w, h);
  const d = img.data;
  const rnd = mulberry32(seed);
  const amp = strength * 2 * 255;
  for (let i = 0; i < d.length; i += 4) {
    const n = 128 + (rnd() - 0.5) * amp;
    d[i] = n;
    d[i + 1] = mono ? n : 128 + (rnd() - 0.5) * amp;
    d[i + 2] = mono ? n : 128 + (rnd() - 0.5) * amp;
    d[i + 3] = 255;
  }
  lctx.putImageData(img, 0, 0);
  ctx.save();
  ctx.globalCompositeOperation = 'overlay';
  ctx.drawImage(layer, 0, 0);
  ctx.restore();
}

const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const mul3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const rgb = (c) => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;

/** Mahogany grain value at a pixel: grain runs along x when `alongX`. */
function grain(x, y, w, seed, alongX = true) {
  const a = alongX ? x : y;
  const b = alongX ? y : x;
  const warp = tfbm(a * 0.25, b, w, 3, 3, seed) * 26;
  const fine = Math.sin((b + warp) * 0.9) * 0.5 + 0.5;
  const ribbon = Math.sin((b + warp * 0.6) * 0.11 + tfbm(a, b, w, 2, 2, seed + 5) * 5) * 0.5 + 0.5;
  const pores = tnoise(a * 0.9, b * 3.1, 1e9, seed + 9) > 0.86 ? 0.55 : 1;
  return { fine, ribbon, pores };
}

function woodColor(x, y, w, seed, alongX, base = [112, 50, 28], dark = [62, 24, 14]) {
  const g = grain(x, y, w, seed, alongX);
  let c = mix3(base, dark, g.fine * 0.45 + g.ribbon * 0.35);
  c = mul3(c, (0.92 + 0.08 * g.ribbon) * (g.pores < 1 ? 0.88 : 1));
  return c;
}

/** Paints a bevelled frame line (moulding) as light upper-left / dark lower-right strokes. */
function bevelRect(ctx, x, y, w, h, size, light, dark) {
  ctx.save();
  ctx.globalAlpha = 1;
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

/** Raised panel: wood field with a bevel ring, painted light from the upper left. */
function raisedPanel(ctx, x, y, w, h, seed, alongX = false) {
  pixels(ctx, x, y, w, h, (px, py) => mul3(woodColor(px + x, py + y, 256, seed, alongX, [124, 56, 31], [70, 28, 16]), 1.02));
  bevelRect(ctx, x, y, w, h, Math.max(4, Math.round(Math.min(w, h) * 0.09)), 'rgba(255,200,150,0.18)', 'rgba(20,5,0,0.38)');
  ctx.strokeStyle = 'rgba(15,4,0,0.65)';
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
}

function text(ctx, str, x, y, { size = 20, font = 'Georgia, "Times New Roman", serif', weight = 'bold', color = '#222', align = 'center', base = 'middle', spacing = 0 } = {}) {
  ctx.save();
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = base;
  if (spacing) {
    const chars = [...str];
    const widths = chars.map((c) => ctx.measureText(c).width + spacing);
    const total = widths.reduce((a, b) => a + b, 0) - spacing;
    let cx = align === 'center' ? x - total / 2 : x;
    ctx.textAlign = 'left';
    chars.forEach((c, i) => {
      ctx.fillText(c, cx, y);
      cx += widths[i];
    });
  } else ctx.fillText(str, x, y);
  ctx.restore();
}

/** Lines of illegible handwriting. */
function scribble(ctx, x, y, w, h, seed, color = 'rgba(30,30,70,0.8)', lineGap = 9) {
  const rnd = mulberry32(seed);
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  for (let ly = y; ly < y + h; ly += lineGap) {
    let lx = x + rnd() * 4;
    const end = x + w * (0.75 + rnd() * 0.25);
    ctx.beginPath();
    ctx.moveTo(lx, ly);
    while (lx < end) {
      const seg = 2 + rnd() * 4;
      ctx.quadraticCurveTo(lx + seg / 2, ly - 2 - rnd() * 3, lx + seg, ly + (rnd() - 0.5) * 1.5);
      lx += seg;
      if (rnd() < 0.12) {
        lx += 3;
        ctx.moveTo(lx, ly);
      }
    }
    ctx.stroke();
  }
  ctx.restore();
}

// ------------------------------------------------------------------------------------------ tiling surfaces

/** Mahogany for furniture, rails and trim. 256 = 0.5 m, grain along u. */
export function paintWood(ctx, w, h) {
  pixels(ctx, 0, 0, w, h, (x, y) => woodColor(x, y, w, 3, true));
  paintNoise(ctx, w, h, { seed: 4, strength: 0.03 });
}

/** Wainscot: one panel bay, 256 x 512 = 0.6 m x 1.0 m (v = height above the floor). */
export function paintWainscot(ctx, w, h) {
  pixels(ctx, 0, 0, w, h, (x, y) => woodColor(x, y, w, 11, false, [104, 46, 26], [58, 22, 12]));
  const stile = 22;
  const top = 64; // top rail (under the dado rail)
  const bottom = 92;
  // horizontal rails get horizontal grain
  pixels(ctx, 0, 0, w, top, (x, y) => woodColor(x, y, w, 12, true, [108, 48, 27], [60, 23, 13]));
  pixels(ctx, 0, h - bottom, w, bottom, (x, y) => woodColor(x, y + 300, w, 13, true, [100, 44, 25], [56, 21, 12]));
  raisedPanel(ctx, stile, top + 18, w - stile * 2, h - top - bottom - 36, 14);
  // joint shadows between rails and stiles
  ctx.fillStyle = 'rgba(10,3,0,0.55)';
  ctx.fillRect(0, top - 1, w, 2);
  ctx.fillRect(0, h - bottom, w, 2);
  ctx.fillRect(0, 0, 2, h);
  ctx.fillStyle = 'rgba(255,210,160,0.12)';
  ctx.fillRect(2, 0, 2, h);
  // varnish sheen and grime toward the floor
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, 'rgba(255,220,180,0.06)');
  g.addColorStop(0.7, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(10,4,0,0.25)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  paintNoise(ctx, w, h, { seed: 15, strength: 0.025 });
}

/** Cream wallpaper with a small half-drop motif. 256 = 0.45 m. */
export function paintWallpaper(ctx, w, h) {
  pixels(ctx, 0, 0, w, h, (x, y) => {
    const stripe = Math.floor((x / w) * 16) % 2 === 0 ? 1 : 0.965;
    const n = tfbm(x, y, w, 4, 3, 21);
    const k = stripe * (0.93 + n * 0.1);
    return [208 * k, 194 * k, 158 * k];
  });
  // a small rosebud sprig: two leaves on a curved stem under a round bloom
  const sprig = (cx, cy, s) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = 'rgba(96,108,66,0.6)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, s * 0.9);
    ctx.quadraticCurveTo(s * 0.35, s * 0.3, 0, -s * 0.1);
    ctx.stroke();
    ctx.fillStyle = 'rgba(96,112,70,0.6)';
    for (const [lx, ly, a] of [
      [-s * 0.32, s * 0.45, -0.7],
      [s * 0.38, s * 0.2, 0.8],
    ]) {
      ctx.beginPath();
      ctx.ellipse(lx, ly, s * 0.3, s * 0.13, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(150,86,70,0.6)';
    ctx.beginPath();
    ctx.arc(0, -s * 0.3, s * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(190,130,100,0.55)';
    ctx.beginPath();
    ctx.arc(-s * 0.08, -s * 0.38, s * 0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };
  const step = w / 4;
  for (let i = -1; i <= 4; i++) {
    for (let j = -1; j <= 4; j++) {
      const x = i * step + step / 2;
      const y = j * step + (i % 2 ? step / 2 : 0) + step / 4;
      sprig(x, y, 7);
      ctx.fillStyle = 'rgba(150,120,70,0.35)';
      ctx.beginPath();
      ctx.arc(x + step / 2, y + step / 2, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  paintBlotches(ctx, w, h, { seed: 22, count: 8, color: 'rgba(120,90,40,1)', alpha: 0.05, minR: 0.1, maxR: 0.3 });
  paintNoise(ctx, w, h, { seed: 23, strength: 0.03 });
}

/** White tongue-and-groove ceiling boards running along u. 256 = 0.6 m, 6 boards. */
export function paintCeiling(ctx, w, h) {
  const boards = 6;
  const bh = h / boards;
  pixels(ctx, 0, 0, w, h, (x, y) => {
    const b = Math.floor(y / bh);
    const tone = 0.95 + hash(b, 0, 31) * 0.06;
    const n = tfbm(x, y * 3, w, 4, 3, 32);
    const k = tone * (0.95 + n * 0.06);
    return [236 * k, 232 * k, 220 * k];
  });
  for (let b = 0; b < boards; b++) {
    const y = b * bh;
    ctx.fillStyle = 'rgba(60,50,40,0.55)';
    ctx.fillRect(0, y, w, 2);
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.fillRect(0, y + 2, w, 1);
    ctx.fillStyle = 'rgba(80,70,60,0.18)';
    ctx.fillRect(0, y + bh - 3, w, 2);
  }
  paintStreaks(ctx, w, h, { seed: 33, count: 80, color: '#806a50', alpha: 0.05, direction: 'x', minLen: 0.1, maxLen: 0.5 });
}

/** White-painted riveted steel plate. 512 = 1.6 m; a butt seam with a rivet row on each edge of the tile. */
export function paintHullPlate(ctx, w, h) {
  pixels(ctx, 0, 0, w, h, (x, y) => {
    const n = tfbm(x, y, w, 6, 4, 41);
    const k = 0.92 + n * 0.1;
    return [226 * k, 222 * k, 208 * k];
  });
  // dents / waviness in the plate painted as soft light and dark blotches
  paintBlotches(ctx, w, h, { seed: 42, count: 14, color: 'rgba(90,80,60,1)', alpha: 0.07, minR: 0.08, maxR: 0.22 });
  paintBlotches(ctx, w, h, { seed: 43, count: 10, color: 'rgba(255,255,250,1)', alpha: 0.08, minR: 0.06, maxR: 0.18 });
  // seams: vertical at x = 0 and horizontal at y = 0 (wrap), with a lapped strap shadow
  const seam = (vertical) => {
    ctx.fillStyle = 'rgba(70,60,45,0.55)';
    if (vertical) ctx.fillRect(0, 0, 3, h);
    else ctx.fillRect(0, 0, w, 3);
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    if (vertical) ctx.fillRect(3, 0, 2, h);
    else ctx.fillRect(0, 3, w, 2);
  };
  seam(true);
  seam(false);
  const rivet = (x, y) => {
    const g = ctx.createRadialGradient(x - 1.2, y - 1.2, 0.5, x, y, 4.2);
    g.addColorStop(0, 'rgba(255,255,250,0.95)');
    g.addColorStop(0.5, 'rgba(205,200,186,0.9)');
    g.addColorStop(1, 'rgba(70,60,45,0.0)');
    ctx.fillStyle = 'rgba(60,50,40,0.45)';
    ctx.beginPath();
    ctx.arc(x + 1.2, y + 1.4, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, Math.PI * 2);
    ctx.fill();
  };
  const rnd = mulberry32(44);
  const pitch = w / 26;
  for (let i = 0; i < 26; i++) {
    const t = i * pitch + pitch / 2;
    for (const off of [12, w - 12]) {
      rivet(off, t);
      rivet(t, off);
    }
    // rust weeping below the odd rivet
    if (rnd() < 0.2) {
      const x = rnd() < 0.5 ? 12 : t;
      const y = x === 12 ? t : 12;
      const g = ctx.createLinearGradient(0, y, 0, y + 40 + rnd() * 60);
      g.addColorStop(0, 'rgba(140,70,30,0.35)');
      g.addColorStop(1, 'rgba(140,70,30,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - 1.5, y + 3, 3, 90);
    }
  }
  paintStreaks(ctx, w, h, { seed: 45, count: 60, color: '#6f6550', alpha: 0.06, direction: 'y', minLen: 0.05, maxLen: 0.3 });
  paintNoise(ctx, w, h, { seed: 46, strength: 0.025 });
}

/** Deep red carpet field with a lattice of small medallions. 256 = 0.55 m. */
export function paintCarpet(ctx, w, h) {
  pixels(ctx, 0, 0, w, h, (x, y) => {
    const n = tfbm(x, y, w, 8, 3, 51);
    const fibre = hash(x, y, 52) * 0.12;
    // diamond lattice
    const u = ((x / w) * 4) % 1;
    const v = ((y / h) * 4) % 1;
    const d = Math.abs(u - 0.5) + Math.abs(v - 0.5);
    let c = [96, 26, 32];
    if (Math.abs(d - 0.5) < 0.035) c = [58, 14, 20];
    if (d < 0.16) c = d < 0.08 ? [150, 112, 52] : [64, 34, 40];
    const corner = Math.min(u, 1 - u) + Math.min(v, 1 - v);
    if (corner < 0.07) c = [124, 92, 46];
    const k = 0.86 + n * 0.2 + fibre;
    return mul3(c, k);
  });
}

/** Patterned band (carpet border / corridor runner). u runs along the strip (256 = 0.5 m), v across it. */
export function paintRunner(ctx, w, h) {
  pixels(ctx, 0, 0, w, h, (x, y) => {
    const v = y / h;
    const edge = Math.min(v, 1 - v);
    const fibre = 0.88 + hash(x, y, 61) * 0.14 + tfbm(x, y, w, 8, 2, 62) * 0.08;
    let c;
    if (edge < 0.08) c = [28, 22, 34];
    else if (edge < 0.11) c = [160, 120, 56];
    else if (edge < 0.2) c = [44, 30, 48];
    else if (edge < 0.225) c = [160, 120, 56];
    else {
      const u = ((x / w) * 2) % 1;
      const vv = (v - 0.225) / 0.55;
      const d = Math.abs(u - 0.5) * 1.6 + Math.abs(vv - 0.5);
      c = [104, 26, 30];
      if (d < 0.32 && d > 0.24) c = [160, 120, 56];
      else if (d < 0.18) c = [58, 34, 52];
    }
    return mul3(c, fibre);
  });
}

/** Linoleum: worn ochre / oxblood checker. 256 = 0.6 m, 4 x 4 tiles. */
export function paintLino(ctx, w, h) {
  pixels(ctx, 0, 0, w, h, (x, y) => {
    const tx = Math.floor((x / w) * 4);
    const ty = Math.floor((y / h) * 4);
    const odd = (tx + ty) % 2;
    const base = odd ? [128, 92, 54] : [84, 40, 32];
    const n = tfbm(x, y, w, 6, 4, 71);
    const k = 0.86 + n * 0.22 + hash(tx, ty, 72) * 0.06;
    const lx = ((x / w) * 4) % 1;
    const ly = ((y / h) * 4) % 1;
    const joint = lx < 0.015 || ly < 0.015 ? 0.6 : 1;
    return mul3(base, k * joint);
  });
  paintStreaks(ctx, w, h, { seed: 73, count: 50, color: '#000', alpha: 0.07, direction: 'x', minLen: 0.05, maxLen: 0.2, wobble: 6 });
}

/** White-painted corridor panelling: one 0.9 m bay, full 2.3 m height (v = height). 256 x 512. */
export function paintCorridorWall(ctx, w, h) {
  pixels(ctx, 0, 0, w, h, (x, y) => {
    const n = tfbm(x, y * 0.5, w, 6, 3, 81);
    const k = 0.93 + n * 0.08;
    return [232 * k, 228 * k, 212 * k];
  });
  const py = (m) => h - (m / 2.3) * h; // metres above the floor -> canvas y
  const stile = 18;
  bevelRect(ctx, stile, py(0.86), w - stile * 2, py(0.2) - py(0.86), 5, 'rgba(255,255,255,0.55)', 'rgba(70,60,45,0.4)');
  bevelRect(ctx, stile, py(2.05), w - stile * 2, py(1.06) - py(2.05), 5, 'rgba(255,255,255,0.55)', 'rgba(70,60,45,0.4)');
  // chair rail and cornice lines
  for (const [m, a] of [
    [0.96, 0.45],
    [2.16, 0.35],
  ]) {
    ctx.fillStyle = `rgba(70,60,45,${a})`;
    ctx.fillRect(0, py(m), w, 2);
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.fillRect(0, py(m) - 3, w, 2);
  }
  ctx.fillStyle = 'rgba(70,60,45,0.4)';
  ctx.fillRect(0, 0, 2, h);
  // scuffs and grime at shoe height
  const g = ctx.createLinearGradient(0, py(0.5), 0, h);
  g.addColorStop(0, 'rgba(60,50,30,0)');
  g.addColorStop(1, 'rgba(60,50,30,0.22)');
  ctx.fillStyle = g;
  ctx.fillRect(0, py(0.5), w, h - py(0.5));
  paintStreaks(ctx, w, h, { seed: 82, count: 30, color: '#504530', alpha: 0.08, direction: 'x', minLen: 0.02, maxLen: 0.12 });
}

/** Fine linen weave, near white (tinted per object through vertex colour). 128 px. */
export function paintCloth(ctx, w, h) {
  pixels(ctx, 0, 0, w, h, (x, y) => {
    const warp = (x % 2 === 0 ? 0.05 : -0.02) + (y % 2 === 0 ? 0.03 : -0.03);
    const n = tfbm(x, y, w, 8, 3, 91) * 0.14;
    const k = 0.84 + warp + n + hash(x, y, 92) * 0.05;
    return [238 * k, 234 * k, 224 * k];
  });
}

/** Brushed metal, light so the vertex tint decides brass / nickel / iron. 128 px. */
export function paintMetal(ctx, w, h) {
  pixels(ctx, 0, 0, w, h, (x, y) => {
    const n = tfbm(x, y, w, 4, 3, 101);
    const k = 0.82 + n * 0.22;
    return [235 * k, 232 * k, 225 * k];
  });
  paintStreaks(ctx, w, h, { seed: 102, count: 220, color: '#fff', alpha: 0.12, direction: 'x', minLen: 0.2, maxLen: 0.9 });
  paintBlotches(ctx, w, h, { seed: 103, count: 10, color: 'rgba(60,50,20,1)', alpha: 0.12, minR: 0.1, maxR: 0.3 });
}

/** Painted surface with grime and chips (pipes, radiator, frames, hull fittings). 128 px. */
export function paintPaint(ctx, w, h) {
  pixels(ctx, 0, 0, w, h, (x, y) => {
    const n = tfbm(x, y, w, 6, 4, 111);
    const chip = tnoise((x / w) * 24, (y / h) * 24, 24, 112) > 0.9 ? 0.86 : 1;
    const k = (0.88 + n * 0.12) * chip;
    return [236 * k, 234 * k, 228 * k];
  });
}

/** Dim streaky silver for mirrors (a painted "reflection"). 128 x 256. */
export function paintMirror(ctx, w, h) {
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, '#5d6670');
  g.addColorStop(0.35, '#2c333b');
  g.addColorStop(0.55, '#4f5862');
  g.addColorStop(1, '#1e2329');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.globalAlpha = 0.16;
  ctx.fillStyle = '#e8eef5';
  ctx.beginPath();
  ctx.moveTo(w * 0.15, 0);
  ctx.lineTo(w * 0.35, 0);
  ctx.lineTo(w * 0.05, h);
  ctx.lineTo(-w * 0.15, h);
  ctx.fill();
  ctx.globalAlpha = 0.1;
  ctx.beginPath();
  ctx.moveTo(w * 0.5, 0);
  ctx.lineTo(w * 0.58, 0);
  ctx.lineTo(w * 0.28, h);
  ctx.lineTo(w * 0.2, h);
  ctx.fill();
  ctx.restore();
  // silvering spots at the edges
  paintBlotches(ctx, w, h, { seed: 121, count: 16, color: 'rgba(10,10,8,1)', alpha: 0.25, minR: 0.03, maxR: 0.1 });
  paintNoise(ctx, w, h, { seed: 122, strength: 0.03 });
}

// ------------------------------------------------------------------------------------------ the door

/** Door faces: left half = cabin side (with the printed notice), right half = corridor side (number plate). */
export const DOOR_SHEET = { w: 1024, h: 1024 };

function doorFace(ctx, x0, w, h, seed) {
  // whole face: vertical grain for stiles
  pixels(ctx, x0, 0, w, h, (x, y) => woodColor(x, y, 256, seed, false, [106, 46, 25], [56, 21, 11]));
  const mx = (m) => (m / 0.9) * w; // metres across -> px
  const my = (m) => h - (m / 2.05) * h; // metres up -> px (canvas y)
  const stile = mx(0.12);
  // rails with horizontal grain
  for (const [y0, y1] of [
    [1.91, 2.05],
    [0.92, 1.1],
    [0, 0.24],
  ]) {
    const top = my(y1);
    const hh = my(y0) - top;
    pixels(ctx, x0 + stile, Math.round(top), Math.round(w - stile * 2), Math.round(hh), (x, y) =>
      woodColor(x, y + top, 256, seed + 1, true, [110, 48, 26], [58, 22, 12]),
    );
  }
  // muntin between the panel pairs
  const mw = mx(0.1);
  const panels = [
    [1.18, 1.83],
    [0.32, 0.84],
  ];
  for (const [y0, y1] of panels) {
    const top = Math.round(my(y1));
    const hh = Math.round(my(y0) - top);
    const pw = Math.round((w - stile * 2 - mw) / 2);
    raisedPanel(ctx, Math.round(x0 + stile), top, pw, hh, seed + 3);
    raisedPanel(ctx, Math.round(x0 + stile + pw + mw), top, pw, hh, seed + 4);
  }
  ctx.strokeStyle = 'rgba(12,4,0,0.7)';
  ctx.lineWidth = 2;
  ctx.strokeRect(x0 + 1, 1, w - 2, h - 2);
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, 'rgba(255,220,180,0.05)');
  g.addColorStop(0.85, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(10,4,0,0.3)');
  ctx.fillStyle = g;
  ctx.fillRect(x0, 0, w, h);
  return { mx, my };
}

export function paintDoorSheet(ctx, w, h) {
  const fw = w / 2;
  // --- cabin side, with the notice to passengers pinned to the upper panels
  const { mx, my } = doorFace(ctx, 0, fw, h, 131);
  const nx = mx(0.27);
  const nw = mx(0.36);
  const ny = my(1.84);
  const nh = my(1.24) - ny;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.5)';
  ctx.shadowBlur = 6;
  ctx.shadowOffsetX = 3;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = '#e9dfc4';
  ctx.fillRect(nx, ny, nw, nh);
  ctx.restore();
  ctx.strokeStyle = '#3a2a1a';
  ctx.lineWidth = 2;
  ctx.strokeRect(nx + 6, ny + 6, nw - 12, nh - 12);
  const cx = nx + nw / 2;
  text(ctx, 'S.S. MERIDIAN', cx, ny + 22, { size: 15, color: '#3a2a1a', spacing: 1 });
  text(ctx, 'NOTICE', cx, ny + 50, { size: 28, color: '#7a1c14', spacing: 3 });
  text(ctx, 'TO PASSENGERS', cx, ny + 74, { size: 13, color: '#3a2a1a', spacing: 1 });
  const lines = [
    'Life belts for the use of the',
    'occupants of this room are',
    'stowed on top of the wardrobe.',
    '',
    'In the event of an alarm put',
    'on your life belt and proceed',
    'to the BOAT DECK by the',
    'forward stairway.',
  ];
  lines.forEach((l, i) => text(ctx, l, cx, ny + 104 + i * 17, { size: 12.5, weight: 'normal', color: '#2a2018' }));
  text(ctx, 'By Order', cx, ny + nh - 34, { size: 12, weight: 'italic', color: '#2a2018' });
  text(ctx, 'THE MASTER', cx, ny + nh - 18, { size: 12, color: '#2a2018', spacing: 1 });
  for (const [px, py] of [
    [nx + 8, ny + 8],
    [nx + nw - 8, ny + 8],
  ]) {
    ctx.fillStyle = '#b8922e';
    ctx.beginPath();
    ctx.arc(px, py, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
  // --- corridor side, brass number plate at eye height
  doorFace(ctx, fw, fw, h, 137);
  const px = fw + mx(0.33);
  const pw = mx(0.24);
  const py = my(1.66);
  const ph = my(1.52) - py;
  const g = ctx.createLinearGradient(0, py, 0, py + ph);
  g.addColorStop(0, '#f0d37a');
  g.addColorStop(0.5, '#c79a3a');
  g.addColorStop(1, '#8a6420');
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 3;
  ctx.fillStyle = g;
  ctx.fillRect(px, py, pw, ph);
  ctx.restore();
  ctx.strokeStyle = '#6a4a14';
  ctx.strokeRect(px + 3, py + 3, pw - 6, ph - 6);
  text(ctx, 'C-47', px + pw / 2, py + ph / 2 + 2, { size: 46, color: '#2a1a08', spacing: 2 });
  paintNoise(ctx, w, h, { seed: 139, strength: 0.02 });
}

// ------------------------------------------------------------------------------------------ the atlas

/**
 * Pixel rectangles [x, y, w, h] in the 1024 x 1024 atlas. Regions marked (a) are decals with transparent
 * surroundings (the atlas material uses alphaTest).
 */
export const ATLAS = {
  size: 1024,
  rug: [0, 0, 512, 352],
  painting: [512, 0, 256, 176],
  photo: [768, 0, 96, 128],
  clock: [864, 0, 128, 128],
  lifebelts: [512, 176, 256, 96],
  label1: [768, 128, 112, 72],
  label2: [880, 128, 112, 72],
  label3: [768, 200, 112, 72],
  letter: [0, 352, 128, 168],
  letter2: [128, 352, 128, 168],
  envelope: [256, 352, 128, 80],
  blotter: [384, 352, 192, 128],
  book: [576, 352, 64, 96],
  book2: [640, 352, 64, 96],
  book3: [704, 352, 64, 96],
  sign: [0, 520, 512, 144],
  plate45: [512, 520, 128, 74],
  plate46: [640, 520, 128, 74],
  plate48: [768, 520, 128, 74],
  plate49: [896, 520, 128, 74],
  deckPlan: [512, 600, 256, 176],
  crackFrame: [768, 600, 64, 256], // (a)
  crackPanel: [832, 600, 128, 256], // (a)
  marble: [256, 432, 128, 88],
  leather: [960, 600, 64, 64],
  canvas: [960, 664, 64, 64],
  rawWood: [960, 728, 64, 64],
  sheet: [0, 664, 128, 128],
  label4: [880, 200, 112, 72],
  bucket: [128, 664, 96, 64],
  switchPlate: [224, 664, 64, 64],
  gauge: [288, 664, 96, 96],
  white: [992, 0, 32, 32],
  black: [992, 32, 32, 32],
  // (a) the steward's chalk on each cabin door: "C-47 CLEAR / A.P."
  chalk45: [0, 864, 200, 88],
  chalk46: [204, 864, 200, 88],
  chalk47: [408, 864, 200, 88],
  chalk48: [612, 864, 200, 88],
  chalk49: [816, 864, 200, 88],
  lifebelt: [768, 276, 128, 128], // canvas-covered cork blocks with their tapes
};

/** UV rectangle [u0, v0, u1, v1] of an atlas region (canvas textures are flipped, so v runs upward). */
export function atlasRect(name, inset = 1) {
  const [x, y, w, h] = ATLAS[name];
  const S = ATLAS.size;
  return [(x + inset) / S, 1 - (y + h - inset) / S, (x + w - inset) / S, 1 - (y + inset) / S];
}

function region(ctx, name, fn) {
  const [x, y, w, h] = ATLAS[name];
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.translate(x, y);
  fn(w, h);
  ctx.restore();
}

function paintRug(ctx, w, h) {
  const img = ctx.createImageData(w, h);
  const d = img.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const v = y / h;
      const e = Math.min(u, 1 - u, (v * h) / w, ((1 - v) * h) / w);
      let c;
      if (e < 0.03) c = [168, 128, 80];
      else if (e < 0.075) c = [40, 52, 74];
      else if (e < 0.085) c = [196, 160, 96];
      else if (e < 0.105) c = [120, 36, 34];
      else {
        const cu = (u - 0.5) * 2;
        const cv = (v - 0.5) * 2 * (h / w);
        const r = Math.abs(cu) * 0.8 + Math.abs(cv) * 1.25;
        c = [150, 48, 40];
        if (r < 0.62 && r > 0.55) c = [210, 170, 100];
        else if (r < 0.55) c = r < 0.22 ? [44, 56, 82] : [178, 74, 52];
        else if (Math.abs(Math.sin(cu * 18) * Math.sin(cv * 18)) > 0.82) c = [110, 34, 32];
        if (r < 0.12) c = [210, 170, 100];
      }
      // wear: a bald patch where people walk, frayed fibre noise
      const wear = smoothstep(0.55, 0.1, Math.hypot((u - 0.42) * 1.4, v - 0.55)) * 0.35;
      const n = 0.85 + hash(x, y, 141) * 0.16 + tfbm(x, y, 256, 6, 3, 142) * 0.12;
      c = mix3(c, [150, 118, 96], wear);
      const i = (y * w + x) * 4;
      d[i] = c[0] * n;
      d[i + 1] = c[1] * n;
      d[i + 2] = c[2] * n;
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  // fringe
  ctx.fillStyle = 'rgba(220,200,160,0.9)';
  for (let y = 0; y < h; y += 4) {
    ctx.fillRect(0, y, 6, 2);
    ctx.fillRect(w - 6, y, 6, 2);
  }
}

function paintSeaPainting(ctx, w, h) {
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.55);
  sky.addColorStop(0, '#3e5878');
  sky.addColorStop(0.6, '#c98d5e');
  sky.addColorStop(1, '#f2c27a');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h * 0.56);
  const sea = ctx.createLinearGradient(0, h * 0.55, 0, h);
  sea.addColorStop(0, '#5a6c72');
  sea.addColorStop(1, '#1d3440');
  ctx.fillStyle = sea;
  ctx.fillRect(0, h * 0.55, w, h * 0.45);
  ctx.fillStyle = 'rgba(255,214,140,0.85)';
  ctx.beginPath();
  ctx.arc(w * 0.7, h * 0.5, 14, 0, Math.PI * 2);
  ctx.fill();
  const rnd = mulberry32(151);
  ctx.strokeStyle = 'rgba(255,220,160,0.5)';
  for (let i = 0; i < 40; i++) {
    const y = h * 0.57 + rnd() * h * 0.4;
    const x = w * 0.7 + (rnd() - 0.5) * (y - h * 0.5) * 1.6;
    ctx.lineWidth = 1 + rnd() * 1.5;
    ctx.beginPath();
    ctx.moveTo(x - 6, y);
    ctx.lineTo(x + 6, y);
    ctx.stroke();
  }
  // a sailing ship, painted roughly
  ctx.fillStyle = '#1e1a18';
  ctx.beginPath();
  ctx.moveTo(w * 0.22, h * 0.62);
  ctx.lineTo(w * 0.42, h * 0.62);
  ctx.lineTo(w * 0.39, h * 0.67);
  ctx.lineTo(w * 0.25, h * 0.67);
  ctx.fill();
  ctx.fillStyle = '#e8dcc0';
  for (const [x, top, sw] of [
    [0.27, 0.3, 0.05],
    [0.33, 0.24, 0.06],
    [0.39, 0.34, 0.045],
  ]) {
    ctx.fillRect(w * (x - sw / 2), h * top, w * sw, h * (0.6 - top));
  }
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  for (let i = 0; i < 60; i++) ctx.fillRect(rnd() * w, h * 0.6 + rnd() * h * 0.4, 6 + rnd() * 10, 1.5);
  paintNoise(ctx, w, h, { seed: 152, strength: 0.06, mono: false });
}

function paintPhoto(ctx, w, h) {
  const g = ctx.createRadialGradient(w / 2, h * 0.45, 4, w / 2, h / 2, w * 0.8);
  g.addColorStop(0, '#d8c39a');
  g.addColorStop(1, '#6e5634');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#3c2c1a';
  ctx.beginPath();
  ctx.ellipse(w / 2, h * 0.36, w * 0.16, h * 0.15, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#c9ad84';
  ctx.beginPath();
  ctx.ellipse(w / 2, h * 0.4, w * 0.12, h * 0.12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#4a3622';
  ctx.beginPath();
  ctx.moveTo(w * 0.18, h);
  ctx.quadraticCurveTo(w * 0.2, h * 0.58, w / 2, h * 0.56);
  ctx.quadraticCurveTo(w * 0.8, h * 0.58, w * 0.82, h);
  ctx.fill();
  paintNoise(ctx, w, h, { seed: 161, strength: 0.08 });
}

function paintClock(ctx, w, h) {
  const cx = w / 2;
  const cy = h / 2;
  const R = w / 2 - 2;
  ctx.fillStyle = '#f1ead6';
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#3a2e20';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, R - 6, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    const len = i % 5 === 0 ? 8 : 3;
    ctx.lineWidth = i % 5 === 0 ? 2.5 : 1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.sin(a) * (R - 8), cy - Math.cos(a) * (R - 8));
    ctx.lineTo(cx + Math.sin(a) * (R - 8 - len), cy - Math.cos(a) * (R - 8 - len));
    ctx.stroke();
  }
  const numerals = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  numerals.forEach((n, i) => {
    const a = (i / 12) * Math.PI * 2;
    text(ctx, n, cx + Math.sin(a) * (R - 26), cy - Math.cos(a) * (R - 26), { size: 11, color: '#2a2018' });
  });
  // 11:55
  const hand = (a, len, wd) => {
    ctx.lineWidth = wd;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.sin(a) * len, cy - Math.cos(a) * len);
    ctx.stroke();
  };
  ctx.strokeStyle = '#1a1410';
  hand(((11 + 55 / 60) / 12) * Math.PI * 2, R * 0.5, 4);
  hand((55 / 60) * Math.PI * 2, R * 0.78, 2.5);
  ctx.fillStyle = '#1a1410';
  ctx.beginPath();
  ctx.arc(cx, cy, 4, 0, Math.PI * 2);
  ctx.fill();
}

function paintLabel(ctx, w, h, { bg, ink, title, sub, oval = false, seed }) {
  ctx.fillStyle = bg;
  if (oval) {
    ctx.beginPath();
    ctx.ellipse(w / 2, h / 2, w / 2 - 1, h / 2 - 1, 0, 0, Math.PI * 2);
    ctx.fill();
  } else ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2;
  if (oval) {
    ctx.beginPath();
    ctx.ellipse(w / 2, h / 2, w / 2 - 6, h / 2 - 6, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else ctx.strokeRect(4, 4, w - 8, h - 8);
  text(ctx, title, w / 2, h * 0.42, { size: 15, color: ink });
  text(ctx, sub, w / 2, h * 0.7, { size: 10, color: ink, weight: 'normal' });
  paintBlotches(ctx, w, h, { seed, count: 6, color: 'rgba(90,60,20,1)', alpha: 0.18, minR: 0.1, maxR: 0.4 });
}

function paintPaper(ctx, w, h, seed, { lines = true, tone = '#ece3cc' } = {}) {
  ctx.fillStyle = tone;
  ctx.fillRect(0, 0, w, h);
  paintBlotches(ctx, w, h, { seed, count: 5, color: 'rgba(150,120,70,1)', alpha: 0.12, minR: 0.1, maxR: 0.4 });
  if (lines) scribble(ctx, 12, 20, w - 24, h - 34, seed + 1);
  ctx.strokeStyle = 'rgba(120,100,60,0.4)';
  ctx.strokeRect(0.5, 0.5, w - 1, h - 1);
}

function paintSign(ctx, w, h) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#f2ecdc');
  g.addColorStop(1, '#d8cfb8');
  ctx.fillStyle = '#2a2420';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = g;
  ctx.fillRect(6, 6, w - 12, h - 12);
  ctx.strokeStyle = '#7a1c14';
  ctx.lineWidth = 4;
  ctx.strokeRect(14, 14, w - 28, h - 28);
  text(ctx, 'BOAT DECK', w * 0.42, h / 2 + 3, { size: 64, color: '#1c1612', spacing: 4 });
  // arrow pointing right (+X, forward)
  ctx.fillStyle = '#7a1c14';
  ctx.beginPath();
  const ax = w * 0.8;
  const ay = h / 2;
  ctx.moveTo(ax, ay - 12);
  ctx.lineTo(ax + 40, ay - 12);
  ctx.lineTo(ax + 40, ay - 30);
  ctx.lineTo(ax + 78, ay);
  ctx.lineTo(ax + 40, ay + 30);
  ctx.lineTo(ax + 40, ay + 12);
  ctx.lineTo(ax, ay + 12);
  ctx.closePath();
  ctx.fill();
  paintBlotches(ctx, w, h, { seed: 171, count: 8, color: 'rgba(90,70,40,1)', alpha: 0.12, minR: 0.05, maxR: 0.2 });
  ctx.fillStyle = 'rgba(90,70,50,0.8)';
  for (const [x, y] of [
    [10, 10],
    [w - 10, 10],
    [10, h - 10],
    [w - 10, h - 10],
  ]) {
    ctx.beginPath();
    ctx.arc(x, y, 3, 0, Math.PI * 2);
    ctx.fill();
  }
}

function paintPlate(ctx, w, h, str) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#f0d37a');
  g.addColorStop(0.5, '#c79a3a');
  g.addColorStop(1, '#7a5418');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#5a3a10';
  ctx.lineWidth = 2;
  ctx.strokeRect(3, 3, w - 6, h - 6);
  text(ctx, str, w / 2, h / 2 + 2, { size: 30, color: '#2a1a08', spacing: 2 });
}

function paintDeckPlan(ctx, w, h) {
  ctx.fillStyle = '#e6dcc2';
  ctx.fillRect(0, 0, w, h);
  text(ctx, 'S.S. MERIDIAN  -  C DECK', w / 2, 16, { size: 13, color: '#2a2018', spacing: 1 });
  ctx.strokeStyle = '#3a3028';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(14, h * 0.55);
  ctx.quadraticCurveTo(14, 34, w * 0.25, 34);
  ctx.lineTo(w * 0.8, 34);
  ctx.quadraticCurveTo(w - 6, 34, w - 6, h * 0.55);
  ctx.quadraticCurveTo(w - 6, h - 14, w * 0.8, h - 14);
  ctx.lineTo(w * 0.25, h - 14);
  ctx.quadraticCurveTo(14, h - 14, 14, h * 0.55);
  ctx.stroke();
  ctx.lineWidth = 1;
  for (let x = 40; x < w - 30; x += 14) {
    ctx.strokeRect(x, 40, 12, 30);
    ctx.strokeRect(x, h - 50, 12, 30);
  }
  ctx.fillStyle = '#7a1c14';
  ctx.fillRect(w * 0.3 - 7, h * 0.5 - 7, 14, 14);
  text(ctx, 'YOU ARE HERE', w * 0.3, h * 0.5 + 18, { size: 9, color: '#7a1c14' });
  ctx.beginPath();
  ctx.moveTo(w * 0.5, h * 0.5);
  ctx.lineTo(w * 0.8, h * 0.5);
  ctx.lineTo(w * 0.76, h * 0.45);
  ctx.moveTo(w * 0.8, h * 0.5);
  ctx.lineTo(w * 0.76, h * 0.55);
  ctx.strokeStyle = '#7a1c14';
  ctx.lineWidth = 2;
  ctx.stroke();
  text(ctx, 'TO BOAT DECK', w * 0.65, h * 0.5 - 12, { size: 9, color: '#7a1c14' });
  paintBlotches(ctx, w, h, { seed: 181, count: 6, color: 'rgba(140,110,60,1)', alpha: 0.15 });
}

function paintCrack(ctx, w, h, seed, branches) {
  ctx.clearRect(0, 0, w, h);
  const rnd = mulberry32(seed);
  const crack = (x, y, ang, len, width, depth) => {
    ctx.strokeStyle = 'rgba(14,6,2,0.95)';
    ctx.lineCap = 'round';
    let px = x;
    let py = y;
    for (let i = 0; i < len; i += 6) {
      const nx = px + Math.cos(ang) * 6 + (rnd() - 0.5) * 3;
      const ny = py + Math.sin(ang) * 6;
      ctx.lineWidth = Math.max(1, width * (1 - i / len));
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(nx, ny);
      ctx.stroke();
      // pale torn fibres beside the crack
      ctx.strokeStyle = 'rgba(214,170,120,0.85)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(px + width * 0.7, py);
      ctx.lineTo(nx + width * 0.7, ny);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(14,6,2,0.95)';
      px = nx;
      py = ny;
      ang += (rnd() - 0.5) * 0.25;
      if (depth > 0 && rnd() < 0.07) crack(px, py, ang + (rnd() < 0.5 ? 0.5 : -0.5), len * 0.35, width * 0.6, depth - 1);
    }
  };
  for (let i = 0; i < branches; i++) {
    const y = h * (0.35 + rnd() * 0.3);
    crack(w * (0.3 + rnd() * 0.4), y, rnd() < 0.5 ? -Math.PI / 2 + (rnd() - 0.5) * 0.3 : Math.PI / 2 + (rnd() - 0.5) * 0.3, h * (0.25 + rnd() * 0.25), 4, 2);
  }
}

/** A steward's chalk mark, written fast on a door: the cabin number and CLEAR, his initials underneath. */
function paintChalk(ctx, w, h, cabin, seed) {
  ctx.clearRect(0, 0, w, h);
  const rnd = mulberry32(seed);
  const font = '"Segoe Print", "Bradley Hand", "Comic Sans MS", "Chalkboard SE", cursive';
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.rotate((rnd() - 0.5) * 0.07);
  // each stroke twice, a hair apart: chalk leaves a soft double edge
  for (const [dx, dy, a] of [[0, 0, 1], [1.2, 0.8, 0.75]]) { // prettier-ignore
    const color = `rgba(244,241,230,${a})`;
    text(ctx, `${cabin} CLEAR`, dx - 2, dy - 17, { size: 30, font, weight: 'bold', color });
    text(ctx, 'A.P.', dx + 38, dy + 22, { size: 27, font, weight: 'bold', color });
  }
  // the underline he finishes with
  ctx.strokeStyle = 'rgba(244,241,230,0.95)';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-w * 0.4, 2 + rnd() * 2);
  ctx.quadraticCurveTo(0, 5 + rnd() * 3, w * 0.36, 1 + rnd() * 2);
  ctx.stroke();
  ctx.restore();
  // chalk skips on the grain of the paint: knock small holes out of the strokes
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 900; i++) {
    ctx.globalAlpha = 0.35 + rnd() * 0.65;
    ctx.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2.2, 1 + rnd() * 1.2);
  }
  ctx.restore();
}

/** The lifebelt's cover: cream canvas, the seams between the cork blocks, two tapes. */
function paintLifebelt(ctx, w, h) {
  pixels(ctx, ...ATLAS.lifebelt, (x, y) => {
    const weave = ((x + y) % 4 === 0 ? 0.04 : 0) + ((x - y) % 5 === 0 ? -0.03 : 0);
    const k = 0.9 + weave + tfbm(x, y, 128, 6, 3, 291) * 0.12;
    return [226 * k, 214 * k, 180 * k];
  });
  ctx.strokeStyle = 'rgba(90,70,40,0.55)';
  ctx.lineWidth = 2;
  for (let i = 1; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(0, (h * i) / 4);
    ctx.lineTo(w, (h * i) / 4);
    ctx.stroke();
  }
  ctx.setLineDash([4, 3]);
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(70,56,30,0.6)';
  ctx.strokeRect(5, 5, w - 10, h - 10);
  ctx.setLineDash([]);
  paintBlotches(ctx, w, h, { seed: 293, count: 7, color: 'rgba(110,90,50,1)', alpha: 0.14 });
}

/**
 * The porthole glass giving way, one 512 x 256 sheet with transparent surroundings (the texture's alpha is the
 * picture): left half the cracks spreading from a point low on the pane, right half what is left once it has blown
 * in - a jagged rim of shards standing in the frame.
 */
export function paintPortholeDamage(ctx, w, h) {
  ctx.clearRect(0, 0, w, h);
  const S = h;
  const rnd = mulberry32(307);
  const line = (x0, y0, x1, y1, width, color) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  };
  // ---- cracks: rays from the weak point, each wandering, some forking; rings joining them
  ctx.save();
  ctx.beginPath();
  ctx.arc(S / 2, S / 2, S / 2 - 1, 0, Math.PI * 2);
  ctx.clip();
  ctx.lineCap = 'round';
  const ox = S * 0.44;
  const oy = S * 0.62;
  const rays = [];
  const grow = (x, y, ang, len, width, depth) => {
    const pts = [[x, y]];
    for (let d = 0; d < len; d += 7) {
      ang += (rnd() - 0.5) * 0.34;
      const nx = x + Math.cos(ang) * 7;
      const ny = y + Math.sin(ang) * 7;
      const wd = Math.max(0.8, width * (1 - (d / len) * 0.75));
      line(x + 1.2, y + 1, nx + 1.2, ny + 1, wd, 'rgba(8,14,16,0.5)'); // the crack's shadow in the thick glass
      line(x, y, nx, ny, wd, 'rgba(236,246,246,0.95)');
      x = nx;
      y = ny;
      pts.push([x, y]);
      if (depth > 0 && rnd() < 0.09) grow(x, y, ang + (rnd() < 0.5 ? 0.7 : -0.7), len * 0.4, width * 0.6, depth - 1);
    }
    return pts;
  };
  const N = 11;
  for (let i = 0; i < N; i++) rays.push(grow(ox, oy, (i / N) * Math.PI * 2 + (rnd() - 0.5) * 0.3, S * (0.5 + rnd() * 0.3), 2.6, 2));
  for (const ring of [3, 7, 12]) {
    for (let i = 0; i < N; i++) {
      if (rnd() < 0.3) continue;
      const a = rays[i][Math.min(rays[i].length - 1, ring)];
      const b = rays[(i + 1) % N][Math.min(rays[(i + 1) % N].length - 1, ring + (rnd() < 0.5 ? 1 : 0))];
      line(a[0], a[1], b[0], b[1], 1.2, 'rgba(226,240,240,0.8)');
    }
  }
  // the crushed spot itself
  const g = ctx.createRadialGradient(ox, oy, 0, ox, oy, 15);
  g.addColorStop(0, 'rgba(245,252,252,0.95)');
  g.addColorStop(1, 'rgba(245,252,252,0)');
  ctx.fillStyle = g;
  ctx.fillRect(ox - 15, oy - 15, 30, 30);
  ctx.restore();
  // ---- shards: teeth of glass round the rim, pointing inward
  ctx.save();
  ctx.translate(S + S / 2, S / 2);
  const R = S / 2 - 1;
  const teeth = 26;
  for (let i = 0; i < teeth; i++) {
    const a0 = ((i + rnd() * 0.3) / teeth) * Math.PI * 2;
    const a1 = a0 + ((0.5 + rnd() * 0.7) / teeth) * Math.PI * 2;
    const tip = R * (1 - (0.1 + rnd() ** 2 * 0.42));
    const am = (a0 + a1) / 2 + (rnd() - 0.5) * 0.08;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a0) * R, Math.sin(a0) * R);
    ctx.lineTo(Math.cos(am) * tip, Math.sin(am) * tip);
    ctx.lineTo(Math.cos(a1) * R, Math.sin(a1) * R);
    ctx.closePath();
    ctx.fillStyle = `rgba(${150 + rnd() * 50},${186 + rnd() * 40},${196 + rnd() * 40},${0.5 + rnd() * 0.3})`;
    ctx.fill();
    ctx.strokeStyle = 'rgba(240,250,250,0.9)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
  ctx.restore();
}

export function paintAtlas(ctx, W, H) {
  ctx.clearRect(0, 0, W, H);
  region(ctx, 'rug', (w, h) => paintRug(ctx, w, h));
  region(ctx, 'painting', (w, h) => paintSeaPainting(ctx, w, h));
  region(ctx, 'photo', (w, h) => paintPhoto(ctx, w, h));
  region(ctx, 'clock', (w, h) => {
    ctx.fillStyle = '#2a2018';
    ctx.fillRect(0, 0, w, h);
    paintClock(ctx, w, h);
  });
  region(ctx, 'lifebelts', (w, h) => {
    pixels(ctx, ...ATLAS.lifebelts, (x, y) => {
      const plank = Math.floor((y / h) * 3);
      const k = 0.9 + hash(plank, 0, 191) * 0.08 + tfbm(x, y, 256, 8, 2, 192) * 0.06;
      return [228 * k, 222 * k, 204 * k];
    });
    ctx.fillStyle = 'rgba(70,60,40,0.6)';
    ctx.fillRect(0, h / 3, w, 2);
    ctx.fillRect(0, (2 * h) / 3, w, 2);
    text(ctx, 'LIFE BELTS', w / 2, h / 2 + 2, { size: 40, font: 'Impact, "Arial Black", sans-serif', weight: 'normal', color: '#8c1a12', spacing: 3 });
    paintBlotches(ctx, w, h, { seed: 193, count: 8, color: 'rgba(110,90,50,1)', alpha: 0.12 });
  });
  region(ctx, 'label1', (w, h) => paintLabel(ctx, w, h, { bg: '#d9c27a', ink: '#5a2a10', title: 'PORT HALDEN', sub: 'Grand Harbour Hotel', seed: 201 }));
  region(ctx, 'label2', (w, h) => paintLabel(ctx, w, h, { bg: '#7fa4b8', ink: '#f2ead6', title: 'SAINT CORVIN', sub: 'via S.S. Meridian', oval: true, seed: 202 }));
  region(ctx, 'label3', (w, h) => paintLabel(ctx, w, h, { bg: '#b8483a', ink: '#f6e8c8', title: 'WANTED', sub: 'ON VOYAGE', seed: 203 }));
  region(ctx, 'label4', (w, h) => paintLabel(ctx, w, h, { bg: '#e8dfc8', ink: '#28402c', title: 'E. WARD', sub: 'Cabin C-47', seed: 204 }));
  region(ctx, 'letter', (w, h) => paintPaper(ctx, w, h, 211));
  region(ctx, 'letter2', (w, h) => paintPaper(ctx, w, h, 213, { tone: '#e8e4d8' }));
  region(ctx, 'sheet', (w, h) => paintPaper(ctx, w, h, 215, { tone: '#efe9d6' }));
  region(ctx, 'envelope', (w, h) => {
    paintPaper(ctx, w, h, 217, { lines: false, tone: '#e0d2ae' });
    ctx.strokeStyle = 'rgba(110,90,50,0.5)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(w / 2, h * 0.55);
    ctx.lineTo(w, 0);
    ctx.stroke();
    scribble(ctx, w * 0.3, h * 0.55, w * 0.5, 20, 218);
    ctx.fillStyle = '#8a2a1a';
    ctx.fillRect(w - 26, 6, 18, 22);
  });
  region(ctx, 'blotter', (w, h) => {
    pixels(ctx, ...ATLAS.blotter, (x, y) => {
      const k = 0.85 + tfbm(x, y, 256, 8, 3, 221) * 0.25;
      return [46 * k, 78 * k, 58 * k];
    });
    paintBlotches(ctx, w, h, { seed: 222, count: 10, color: 'rgba(10,10,40,1)', alpha: 0.3, minR: 0.02, maxR: 0.08 });
    ctx.fillStyle = '#5a2c16';
    ctx.fillRect(0, 0, 18, h);
    ctx.fillRect(w - 18, 0, 18, h);
    ctx.fillStyle = 'rgba(255,220,160,0.25)';
    ctx.fillRect(0, 0, 18, 3);
  });
  const book = (name, base, seed) =>
    region(ctx, name, (w, h) => {
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, w, h);
      paintNoise(ctx, w, h, { seed, strength: 0.06 });
      ctx.strokeStyle = '#d8b860';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(6, 6, w - 12, h - 12);
      ctx.fillStyle = '#d8b860';
      ctx.fillRect(14, 24, w - 28, 4);
      ctx.fillRect(14, h - 30, w - 28, 2);
    });
  book('book', '#6e1a18', 231);
  book('book2', '#1e3a2a', 232);
  book('book3', '#22304e', 233);
  region(ctx, 'sign', (w, h) => paintSign(ctx, w, h));
  region(ctx, 'plate45', (w, h) => paintPlate(ctx, w, h, 'C-45'));
  region(ctx, 'plate46', (w, h) => paintPlate(ctx, w, h, 'C-46'));
  region(ctx, 'plate48', (w, h) => paintPlate(ctx, w, h, 'C-48'));
  region(ctx, 'plate49', (w, h) => paintPlate(ctx, w, h, 'C-49'));
  region(ctx, 'deckPlan', (w, h) => paintDeckPlan(ctx, w, h));
  region(ctx, 'crackFrame', (w, h) => paintCrack(ctx, w, h, 241, 3));
  region(ctx, 'crackPanel', (w, h) => paintCrack(ctx, w, h, 243, 4));
  region(ctx, 'marble', (w, h) => {
    pixels(ctx, ...ATLAS.marble, (x, y) => {
      const n = tfbm(x, y, 128, 3, 5, 251);
      const vein = Math.abs(Math.sin((x * 0.06 + y * 0.03 + n * 6) * 2.2));
      const k = vein < 0.06 ? 0.72 : 0.94 + n * 0.08;
      return [236 * k, 234 * k, 228 * k];
    });
  });
  region(ctx, 'leather', () => {
    pixels(ctx, ...ATLAS.leather, (x, y) => {
      const k = 0.8 + tfbm(x, y, 64, 8, 3, 261) * 0.3;
      return [110 * k, 66 * k, 36 * k];
    });
  });
  region(ctx, 'canvas', () => {
    pixels(ctx, ...ATLAS.canvas, (x, y) => {
      const k = 0.85 + ((x + y) % 3 === 0 ? 0.06 : 0) + tfbm(x, y, 64, 8, 2, 271) * 0.15;
      return [150 * k, 128 * k, 92 * k];
    });
  });
  region(ctx, 'rawWood', () => {
    pixels(ctx, ...ATLAS.rawWood, (x, y) => {
      const k = 0.85 + Math.sin(y * 0.8 + tfbm(x, y, 64, 4, 2, 281) * 8) * 0.06 + hash(x, y, 282) * 0.08;
      return [222 * k, 180 * k, 130 * k];
    });
  });
  region(ctx, 'bucket', (w, h) => {
    ctx.fillStyle = '#9a1e16';
    ctx.fillRect(0, 0, w, h);
    text(ctx, 'FIRE', w / 2, h / 2 + 2, { size: 28, color: '#f2e6c8', spacing: 2 });
  });
  region(ctx, 'switchPlate', (w, h) => {
    const g = ctx.createRadialGradient(w * 0.4, h * 0.4, 2, w / 2, h / 2, w / 2);
    g.addColorStop(0, '#f6dc8a');
    g.addColorStop(1, '#8a6420');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
  region(ctx, 'gauge', (w, h) => {
    ctx.fillStyle = '#efe8d4';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#222';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w / 2 - 8, Math.PI * 0.75, Math.PI * 2.25);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(w / 2, h / 2);
    ctx.lineTo(w * 0.72, h * 0.32);
    ctx.stroke();
  });
  region(ctx, 'white', (w, h) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
  });
  region(ctx, 'black', (w, h) => {
    ctx.fillStyle = '#0a0806';
    ctx.fillRect(0, 0, w, h);
  });
  region(ctx, 'chalk45', (w, h) => paintChalk(ctx, w, h, 'C-45', 301));
  region(ctx, 'chalk46', (w, h) => paintChalk(ctx, w, h, 'C-46', 302));
  region(ctx, 'chalk47', (w, h) => paintChalk(ctx, w, h, 'C-47', 303));
  region(ctx, 'chalk48', (w, h) => paintChalk(ctx, w, h, 'C-48', 304));
  region(ctx, 'chalk49', (w, h) => paintChalk(ctx, w, h, 'C-49', 305));
  region(ctx, 'lifebelt', (w, h) => paintLifebelt(ctx, w, h));
}
