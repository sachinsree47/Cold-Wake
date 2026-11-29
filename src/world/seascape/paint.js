// Canvas-painted textures for the seascape: water ripples, sky noise, the moon, ice and waterline foam.
// Everything goes through core/textures.js (cached by key, 1x1 stand-ins under Node).

import { makeCanvasTexture, paintNoise, paintStreaks, rgbaCss } from '../../core/textures.js';
import { mulberry32, hash2, fbm2, clamp, smoothstep, lerp, TAU } from '../../core/mathx.js';

/** Ripple slopes are stored as 0.5 + 0.5 * slope / RIPPLE_RANGE with unit-variance slopes. */
export const RIPPLE_RANGE = 3.5;

const byte = (v) => Math.round(clamp(v, 0, 1) * 255);

/** Paint a data texture one pixel at a time: fn(x, y, out) writes 0..1 into out[0..2] (alpha stays opaque). */
function paintPixels(ctx, w, h, fn) {
  const img = ctx.createImageData(w, h);
  const d = img.data;
  const out = [0, 0, 0, 1];
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i += 4) {
      out[3] = 1;
      fn(x, y, out);
      d[i] = byte(out[0]);
      d[i + 1] = byte(out[1]);
      d[i + 2] = byte(out[2]);
      d[i + 3] = byte(out[3]);
    }
  }
  ctx.putImageData(img, 0, 0);
}

/** Tiling value noise: `period` lattice cells across the unit square. */
function periodicNoise(u, v, period, seed) {
  const x = u * period;
  const y = v * period;
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const sx = xf * xf * (3 - 2 * xf);
  const sy = yf * yf * (3 - 2 * yf);
  const x0 = ((xi % period) + period) % period;
  const y0 = ((yi % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y1 = (y0 + 1) % period;
  return lerp(
    lerp(hash2(x0, y0, seed), hash2(x1, y0, seed), sx),
    lerp(hash2(x0, y1, seed), hash2(x1, y1, seed), sx),
    sy,
  );
}

/** Tiling fractal noise in [0, 1]. */
function periodicFbm(u, v, basePeriod, octaves, seed) {
  let amp = 0.5;
  let sum = 0;
  let norm = 0;
  let period = basePeriod;
  for (let o = 0; o < octaves; o++) {
    sum += amp * periodicNoise(u, v, period, seed + o * 31);
    norm += amp;
    amp *= 0.5;
    period *= 2;
  }
  return sum / norm;
}

/**
 * Water ripples: RG = surface slope, B = height, all tiling. Built from a few dozen sinusoids with whole numbers of
 * cycles per tile, so the slopes are the exact gradient of the height and the tile repeats seamlessly.
 */
export function rippleTexture() {
  const size = 256;
  return makeCanvasTexture(
    'seascape:ripples',
    size,
    size,
    (ctx, w, h) => {
      const rnd = mulberry32(9127);
      const waves = [];
      while (waves.length < 44) {
        const mag = 3 * Math.pow(10, rnd()); // 3 .. 30 cycles per tile, log-uniform
        const ang = 0.4 + (rnd() + rnd() + rnd() - 1.5) * 1.5; // clustered round the wind direction
        const kx = Math.round(Math.cos(ang) * mag);
        const ky = Math.round(Math.sin(ang) * mag);
        const k = Math.hypot(kx, ky);
        if (k < 2.5) continue;
        waves.push({ kx, ky, amp: Math.pow(k, -1.45), phase: rnd() * TAU });
      }
      // per-wave tables: sin / cos along x (with the phase folded in) and along y
      const n = waves.length;
      const cx = new Float32Array(n * w);
      const sx = new Float32Array(n * w);
      const cy = new Float32Array(n * h);
      const sy = new Float32Array(n * h);
      waves.forEach((wv, i) => {
        for (let x = 0; x < w; x++) {
          const a = (TAU * wv.kx * x) / w + wv.phase;
          cx[i * w + x] = Math.cos(a);
          sx[i * w + x] = Math.sin(a);
        }
        for (let y = 0; y < h; y++) {
          const b = (TAU * wv.ky * y) / h;
          cy[i * h + y] = Math.cos(b);
          sy[i * h + y] = Math.sin(b);
        }
      });
      const gx = new Float32Array(w * h);
      const gy = new Float32Array(w * h);
      const hh = new Float32Array(w * h);
      let sumG = 0;
      let sumH = 0;
      for (let y = 0, p = 0; y < h; y++) {
        for (let x = 0; x < w; x++, p++) {
          let a = 0;
          let b = 0;
          let c = 0;
          for (let i = 0; i < n; i++) {
            const wv = waves[i];
            const sin = sx[i * w + x] * cy[i * h + y] + cx[i * w + x] * sy[i * h + y];
            const cos = cx[i * w + x] * cy[i * h + y] - sx[i * w + x] * sy[i * h + y];
            a += wv.amp * wv.kx * cos;
            b += wv.amp * wv.ky * cos;
            c += wv.amp * sin;
          }
          gx[p] = a;
          gy[p] = b;
          hh[p] = c;
          sumG += a * a + b * b;
          sumH += c * c;
        }
      }
      const sg = Math.sqrt(sumG / (2 * w * h)) * RIPPLE_RANGE;
      const sh = Math.sqrt(sumH / (w * h)) * 3;
      paintPixels(ctx, w, h, (x, y, out) => {
        const p = y * w + x;
        out[0] = 0.5 + (0.5 * gx[p]) / sg;
        out[1] = 0.5 - (0.5 * gy[p]) / sg; // canvas rows run downward, texture v runs upward
        out[2] = 0.5 + (0.5 * hh[p]) / sh;
      });
    },
    { srgb: false, anisotropy: 8 },
  );
}

/** Three independent tiling cloud noises (R, G, B) for the Milky Way and the horizon cloud streaks. */
export function skyNoiseTexture() {
  const size = 256;
  return makeCanvasTexture(
    'seascape:skynoise',
    size,
    size,
    (ctx, w, h) => {
      paintPixels(ctx, w, h, (x, y, out) => {
        const u = x / w;
        const v = y / h;
        out[0] = periodicFbm(u, v, 4, 5, 11);
        out[1] = periodicFbm(u, v, 3, 5, 57);
        out[2] = periodicFbm(u, v, 8, 4, 93);
      });
    },
    { srgb: false, anisotropy: 1 },
  );
}

/** Fraction of the moon texture's half-width covered by the disc (the rest is an empty margin for filtering). */
export const MOON_DISC = 0.88;

/**
 * The moon (data): R = brightness of the gibbous disc with maria, craters and a soft terminator, G = coverage
 * (the disc minus its unlit limb), B = maria amount. Kept as data so no alpha premultiplication fringes the edge.
 */
export function moonTexture() {
  const size = 256;
  return makeCanvasTexture(
    'seascape:moon',
    size,
    size,
    (ctx, w, h) => {
      // sunlight direction on the lunar sphere: 38 degrees off the line of sight -> about 90 % illuminated
      const phase = 38 * (Math.PI / 180);
      const tilt = -0.55;
      const lx = Math.sin(phase) * Math.cos(tilt);
      const ly = Math.sin(phase) * Math.sin(tilt);
      const lz = Math.cos(phase);
      const craters = [];
      const rnd = mulberry32(4411);
      for (let i = 0; i < 9; i++) craters.push([rnd() * 1.5 - 0.75, rnd() * 1.5 - 0.75, 0.03 + rnd() * 0.06]);
      const radius = MOON_DISC * 0.5 * w;
      paintPixels(ctx, w, h, (px, py, out) => {
        const x = (px + 0.5 - w / 2) / radius;
        const y = -(py + 0.5 - h / 2) / radius;
        const d = Math.hypot(x, y);
        if (d > 1.03) {
          out[0] = out[1] = out[2] = 0;
          return;
        }
        const z = Math.sqrt(Math.max(0, 1 - d * d));
        const maria = smoothstep(0.5, 0.66, fbm2(x * 1.5 + 3.1, y * 1.5 + 7.7, 4, 21));
        let albedo = lerp(0.98, 0.7, maria * 0.85);
        albedo += (fbm2(x * 6 + 1.3, y * 6 + 4.2, 3, 37) - 0.5) * 0.14;
        for (const [cx, cy, cr] of craters) {
          const cd = Math.hypot(x - cx, y - cy) / cr;
          if (cd < 1.6) albedo += 0.06 * smoothstep(1.6, 0.9, cd) - 0.08 * smoothstep(0.9, 0.2, cd);
        }
        const nl = x * lx + y * ly + z * lz;
        out[0] = clamp(albedo, 0.35, 1) * (0.86 + 0.14 * Math.sqrt(z)) * smoothstep(-0.03, 0.2, nl);
        out[1] = smoothstep(1.02, 0.97, d) * smoothstep(-0.06, 0.1, nl);
        out[2] = maria;
      });
    },
    { wrap: 'clamp', srgb: false, anisotropy: 1 },
  );
}

/** Pale glacier ice: soft blue blotches, veins, hairline cracks and frost grain. Tints multiply on top of it. */
export function iceTexture() {
  const size = 256;
  return makeCanvasTexture(
    'seascape:ice',
    size,
    size,
    (ctx, w, h) => {
      ctx.fillStyle = '#eef4f8';
      ctx.fillRect(0, 0, w, h);
      const rnd = mulberry32(733);
      // soft colour variation, drawn nine times so the tile wraps
      const blotch = (color, count, minR, maxR, alpha) => {
        for (let i = 0; i < count; i++) {
          const x = rnd() * w;
          const y = rnd() * h;
          const r = (minR + rnd() * (maxR - minR)) * w;
          const a = alpha * (0.5 + rnd() * 0.5);
          for (let ox = -1; ox <= 1; ox++) {
            for (let oy = -1; oy <= 1; oy++) {
              const g = ctx.createRadialGradient(x + ox * w, y + oy * h, 0, x + ox * w, y + oy * h, r);
              g.addColorStop(0, rgbaCss(color, a));
              g.addColorStop(1, rgbaCss(color, 0));
              ctx.fillStyle = g;
              ctx.fillRect(x + ox * w - r, y + oy * h - r, r * 2, r * 2);
            }
          }
        }
      };
      blotch(0x9cc6de, 26, 0.08, 0.3, 0.3);
      blotch(0xffffff, 22, 0.05, 0.2, 0.4);
      blotch(0x6fa4c4, 10, 0.04, 0.12, 0.25);
      // strata: a few broad pale layers and blue bands of clear ice (whole-tile wavy bands so the tile wraps),
      // then many fine streaks
      for (let i = 0; i < 9; i++) {
        const pale = i % 3 !== 2;
        const y0 = rnd() * h;
        const thick = pale ? 4 + rnd() * 12 : 2 + rnd() * 5;
        const amp = 2 + rnd() * 6;
        const k = 1 + Math.floor(rnd() * 3);
        const ph = rnd() * TAU;
        ctx.fillStyle = pale ? rgbaCss(0xffffff, 0.16 + rnd() * 0.14) : rgbaCss(0x4f86ad, 0.22 + rnd() * 0.12);
        for (const oy of [-h, 0, h]) {
          ctx.beginPath();
          for (let x = 0; x <= w; x += 8) ctx.lineTo(x, oy + y0 + Math.sin((x / w) * TAU * k + ph) * amp);
          for (let x = w; x >= 0; x -= 8) ctx.lineTo(x, oy + y0 + thick + Math.sin((x / w) * TAU * k + ph + 0.6) * amp);
          ctx.closePath();
          ctx.fill();
        }
      }
      paintStreaks(ctx, w, h, { seed: 41, count: 70, color: '#ffffff', alpha: 0.22, direction: 'x', minLen: 0.4, maxLen: 1, width: 2, wobble: 10 });
      paintStreaks(ctx, w, h, { seed: 43, count: 60, color: '#5b93b8', alpha: 0.2, direction: 'x', minLen: 0.3, maxLen: 0.9, width: 1.5, wobble: 14 });
      // hairline cracks: short random walks
      ctx.lineWidth = 1;
      for (let i = 0; i < 26; i++) {
        let x = rnd() * w;
        let y = rnd() * h;
        let a = rnd() * TAU;
        ctx.strokeStyle = rgbaCss(0x3f7396, 0.12 + rnd() * 0.16);
        ctx.beginPath();
        ctx.moveTo(x, y);
        const steps = 4 + Math.floor(rnd() * 7);
        for (let s = 0; s < steps; s++) {
          a += (rnd() - 0.5) * 1.3;
          x += Math.cos(a) * (5 + rnd() * 10);
          y += Math.sin(a) * (5 + rnd() * 10);
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      paintNoise(ctx, w, h, { seed: 5, strength: 0.035 });
    },
    { anisotropy: 4 },
  );
}

/**
 * Waterline foam (data, tiling): R = lacy net of foam lines, G = soft patchiness, B = scattered slush lumps.
 */
export function foamTexture() {
  const size = 256;
  return makeCanvasTexture(
    'seascape:foam',
    size,
    size,
    (ctx, w, h) => {
      const cells = 9;
      const px = new Float32Array(cells * cells);
      const py = new Float32Array(cells * cells);
      const rnd = mulberry32(2203);
      for (let i = 0; i < cells * cells; i++) {
        px[i] = 0.15 + rnd() * 0.7;
        py[i] = 0.15 + rnd() * 0.7;
      }
      paintPixels(ctx, w, h, (x, y, out) => {
        const u = (x / w) * cells;
        const v = (y / h) * cells;
        const ci = Math.floor(u);
        const cj = Math.floor(v);
        let f1 = 9;
        let f2 = 9;
        for (let dj = -1; dj <= 1; dj++) {
          for (let di = -1; di <= 1; di++) {
            const ii = (((ci + di) % cells) + cells) % cells;
            const jj = (((cj + dj) % cells) + cells) % cells;
            const d = Math.hypot(ci + di + px[jj * cells + ii] - u, cj + dj + py[jj * cells + ii] - v);
            if (d < f1) {
              f2 = f1;
              f1 = d;
            } else if (d < f2) f2 = d;
          }
        }
        const patch = periodicFbm(x / w, y / h, 4, 4, 71);
        out[0] = smoothstep(0.22, 0.02, f2 - f1) * (0.55 + 0.45 * patch);
        out[1] = patch;
        out[2] = smoothstep(0.3, 0.16, f1) * smoothstep(0.35, 0.6, periodicFbm(x / w, y / h, 8, 3, 15));
      });
    },
    { srgb: false, anisotropy: 4 },
  );
}
