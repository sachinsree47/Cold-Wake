// Procedural textures used only by the flood: the fine-ripple slope map, the foam / scum pattern and the streak
// mask for pouring water. All three are data masks (linear, not sRGB), painted once and shared through the cache.

import { makeCanvasTexture, paintStreaks, paintBlotches, paintNoise } from '../../core/textures.js';
import { mulberry32, hash2, smoothstep, clamp, TAU } from '../../core/mathx.js';

const RIPPLE_SIZE = 256;
const FOAM_SIZE = 256;

/** Tileable value noise: `period` lattice cells across the unit square. */
function periodicNoise(u, v, period, seed) {
  const x = u * period;
  const y = v * period;
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const tx = x - xi;
  const ty = y - yi;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const x0 = ((xi % period) + period) % period;
  const y0 = ((yi % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y1 = (y0 + 1) % period;
  const a = hash2(x0, y0, seed);
  const b = hash2(x1, y0, seed);
  const c = hash2(x0, y1, seed);
  const d = hash2(x1, y1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/**
 * Fine wind ripples. R,G = surface slope along u,v (0.5 = flat), B = height.
 * Built from sharpened sinusoids with integer wave vectors, so it tiles seamlessly.
 */
function paintRipple(ctx, w, h) {
  const rnd = mulberry32(4107);
  const waves = [];
  while (waves.length < 16) {
    const m = Math.round((rnd() * 2 - 1) * 8);
    const n = Math.round((rnd() * 2 - 1) * 8);
    const len = Math.hypot(m, n);
    if (len < 2 || len > 8.5) continue;
    const phase = rnd() * TAU;
    const sharp = 1.2 + rnd() * 1.4;
    const amp = 1 / Math.pow(len, 1.1);
    // one period of the crest profile; the wave is profile[(m*x + n*y) mod w]
    const profile = new Float32Array(w);
    for (let i = 0; i < w; i++) profile[i] = amp * Math.pow(0.5 + 0.5 * Math.cos((TAU * i) / w + phase), sharp);
    waves.push({ m: ((m % w) + w) % w, n: ((n % w) + w) % w, profile });
  }

  const height = new Float32Array(w * h);
  let lo = Infinity;
  let hi = -Infinity;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (const wave of waves) s += wave.profile[(wave.m * x + wave.n * y) % w];
      height[y * w + x] = s;
      if (s < lo) lo = s;
      if (s > hi) hi = s;
    }
  }

  const gx = new Float32Array(w * h);
  const gy = new Float32Array(w * h);
  let steepest = 1e-6;
  for (let y = 0; y < h; y++) {
    const yu = ((y + h - 1) % h) * w;
    const yd = ((y + 1) % h) * w;
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      gx[i] = height[y * w + ((x + 1) % w)] - height[y * w + ((x + w - 1) % w)];
      gy[i] = height[yd + x] - height[yu + x];
      steepest = Math.max(steepest, Math.abs(gx[i]), Math.abs(gy[i]));
    }
  }

  const img = ctx.createImageData(w, h);
  const d = img.data;
  const k = 127.5 / steepest;
  for (let i = 0; i < w * h; i++) {
    d[i * 4] = 127.5 + gx[i] * k;
    d[i * 4 + 1] = 127.5 + gy[i] * k;
    d[i * 4 + 2] = ((height[i] - lo) / (hi - lo)) * 255;
    d[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}

/**
 * Foam pattern. R = lace of foam cell walls over soft clumps (thresholded by foam density in the shader, so thin
 * foam breaks into a net and thick foam closes up), G = slow mottling, B = sparse bright flecks.
 */
function paintFoam(ctx, w, h) {
  const cells = 14;
  const rnd = mulberry32(977);
  const fx = new Float32Array(cells * cells);
  const fy = new Float32Array(cells * cells);
  for (let i = 0; i < cells * cells; i++) {
    fx[i] = 0.12 + rnd() * 0.76;
    fy[i] = 0.12 + rnd() * 0.76;
  }

  const flecks = new Float32Array(w * h);
  for (let n = 0; n < 240; n++) {
    const cx = rnd() * w;
    const cy = rnd() * h;
    const r = 0.8 + rnd() * 1.9;
    const peak = 0.45 + rnd() * 0.55;
    const reach = Math.ceil(r * 2);
    for (let oy = -reach; oy <= reach; oy++) {
      for (let ox = -reach; ox <= reach; ox++) {
        const px = (((Math.round(cx) + ox) % w) + w) % w;
        const py = (((Math.round(cy) + oy) % h) + h) % h;
        const v = peak * Math.exp(-(ox * ox + oy * oy) / (r * r));
        if (v > flecks[py * w + px]) flecks[py * w + px] = v;
      }
    }
  }

  const img = ctx.createImageData(w, h);
  const d = img.data;
  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      // distance to the two nearest feature points of a jittered, wrapping grid
      const cu = Math.floor(u * cells);
      const cv = Math.floor(v * cells);
      let f1 = 9;
      let f2 = 9;
      for (let dv = -1; dv <= 1; dv++) {
        for (let du = -1; du <= 1; du++) {
          const k = (((cv + dv) % cells) + cells) % cells * cells + ((((cu + du) % cells) + cells) % cells);
          const dist = Math.hypot(cu + du + fx[k] - u * cells, cv + dv + fy[k] - v * cells);
          if (dist < f1) {
            f2 = f1;
            f1 = dist;
          } else if (dist < f2) f2 = dist;
        }
      }
      const lace = 1 - smoothstep(0.03, 0.24, f2 - f1);
      const clump = 0.6 * periodicNoise(u, v, 6, 11) + 0.4 * periodicNoise(u, v, 13, 23);
      const mottle = 0.5 * periodicNoise(u, v, 4, 37) + 0.3 * periodicNoise(u, v, 9, 41) + 0.2 * periodicNoise(u, v, 19, 53);
      const i = (y * w + x) * 4;
      d[i] = clamp(lace * 0.72 + clump * 0.5 - 0.04) * 255;
      d[i + 1] = mottle * 255;
      d[i + 2] = flecks[y * w + x] * 255;
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

/** Flow lines for jets and pouring sheets: bright streaks running along v, tiling in v. */
function paintFlow(ctx, w, h) {
  ctx.fillStyle = '#4a4a4a';
  ctx.fillRect(0, 0, w, h);
  paintBlotches(ctx, w, h, { seed: 5, count: 26, color: '#ffffff', alpha: 0.2, minR: 0.2, maxR: 0.6 });
  paintStreaks(ctx, w, h, { seed: 31, count: 70, color: '#ffffff', alpha: 0.5, direction: 'y', minLen: 0.3, maxLen: 0.95, width: 2.4, wobble: 3 });
  paintStreaks(ctx, w, h, { seed: 47, count: 60, color: '#000000', alpha: 0.4, direction: 'y', minLen: 0.2, maxLen: 0.7, width: 1.6, wobble: 2 });
  paintStreaks(ctx, w, h, { seed: 59, count: 90, color: '#ffffff', alpha: 0.35, direction: 'y', minLen: 0.1, maxLen: 0.4, width: 1, wobble: 2 });
  paintNoise(ctx, w, h, { seed: 9, strength: 0.05 });
}

export function rippleTexture() {
  return makeCanvasTexture('flood:ripple', RIPPLE_SIZE, RIPPLE_SIZE, paintRipple, { srgb: false });
}

export function foamTexture() {
  return makeCanvasTexture('flood:foam', FOAM_SIZE, FOAM_SIZE, paintFoam, { srgb: false });
}

export function flowTexture() {
  return makeCanvasTexture('flood:flow', 64, 256, paintFlow, { srgb: false });
}
