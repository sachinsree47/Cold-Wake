// Procedural textures for the staircase water (world/stair/water/). All painted once per owner with a seeded hash, owned
// by whoever calls the factory (NOT cached: the caller disposes them). Data masks are linear (no colour space).
//
//   noiseTexture()   RGBA 256x256, tiles: R large soft fbm, G fine fbm, B foam lace (an irregular network of thin white
//                    lines with torn holes, never round cells), A ridged fbm (stretched along the flow in the shader it
//                    gives streaks)
//   rippleTexture()  RGBA 256x256, tiles: RG the slope of a smooth wavelet height field (0.5 = flat), B the height
//   dropTexture()    RGBA 64x64: one soft droplet with a ragged edge (the spray quads stretch it along the motion
//                    into a streak; clusters of dots read as snowflakes)
//   mistTexture()    RGBA 128x128: a torn cloud puff with ragged edges (mist and spray clouds)

import * as THREE from 'three';
import { RNG } from '../../../core/mathx.js';

/** Integer hash on a tiling lattice -> [0, 1). */
function hash(ix, iy, seed) {
  let h = (ix * 374761393 + iy * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Tiling value noise: u, v in [0, 1), `period` lattice cells across. */
function vnoise(u, v, period, seed) {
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
  const a = hash(x0, y0, seed);
  const b = hash(x1, y0, seed);
  const c = hash(x0, y1, seed);
  const d = hash(x1, y1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

function fbm(u, v, period, octaves, seed) {
  let s = 0;
  let amp = 0.5;
  let norm = 0;
  let p = period;
  for (let o = 0; o < octaves; o++) {
    s += amp * vnoise(u, v, p, seed + o * 31);
    norm += amp;
    amp *= 0.5;
    p *= 2;
  }
  return s / norm;
}

/** Tiling cellular noise: returns F2 - F1 (0 on the cell borders). */
function cellEdge(u, v, period, seed) {
  const x = u * period;
  const y = v * period;
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  let f1 = 9;
  let f2 = 9;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const cx = xi + i;
      const cy = yi + j;
      const wx = ((cx % period) + period) % period;
      const wy = ((cy % period) + period) % period;
      const px = cx + 0.1 + 0.8 * hash(wx, wy, seed);
      const py = cy + 0.1 + 0.8 * hash(wx, wy, seed + 7);
      const d = Math.hypot(px - x, py - y);
      if (d < f1) {
        f2 = f1;
        f1 = d;
      } else if (d < f2) f2 = d;
    }
  }
  return f2 - f1;
}

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function dataTexture(data, size, mips = true) {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.generateMipmaps = mips;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

export function noiseTexture(seed = 5101) {
  const N = 256;
  const d = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const u = x / N;
      const v = y / N;
      const r = fbm(u, v, 4, 5, seed);
      const g = fbm(u, v, 16, 4, seed + 101);
      // foam lace: the borders of warped cells, thinned and torn by noise so it never reads as a grid of dots
      const wu = u + (fbm(u, v, 4, 3, seed + 211) - 0.5) * 0.09;
      const wv = v + (fbm(u, v, 4, 3, seed + 223) - 0.5) * 0.09;
      const e = cellEdge(((wu % 1) + 1) % 1, ((wv % 1) + 1) % 1, 10, seed + 307);
      const e2 = cellEdge(((wu * 2) % 1 + 1) % 1, ((wv * 2) % 1 + 1) % 1, 10, seed + 331);
      const tear = fbm(u, v, 8, 3, seed + 401);
      let lace = (1 - smooth(0.0, 0.16, e)) * 0.85 + (1 - smooth(0.0, 0.12, e2)) * 0.45;
      lace *= smooth(0.28, 0.62, tear);
      lace = Math.min(1, lace + smooth(0.62, 0.8, tear) * 0.5);
      const ridge = 1 - Math.abs(2 * fbm(u, v, 8, 4, seed + 503) - 1);
      const i = (y * N + x) * 4;
      d[i] = Math.round(r * 255);
      d[i + 1] = Math.round(g * 255);
      d[i + 2] = Math.round(lace * 255);
      d[i + 3] = Math.round(Math.pow(ridge, 1.6) * 255);
    }
  }
  const t = dataTexture(d, N);
  t.name = 'stairwater:noise';
  return t;
}

export function rippleTexture(seed = 7207) {
  const N = 256;
  const h = new Float32Array(N * N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const u = x / N;
      const v = y / N;
      // smooth rolling wavelets (no cells: those read as hammered metal under a light)
      h[y * N + x] = fbm(u, v, 4, 5, seed) * 0.75 + fbm(u, v, 16, 3, seed + 9) * 0.25;
    }
  }
  const d = new Uint8Array(N * N * 4);
  let steep = 1e-6;
  const gx = new Float32Array(N * N);
  const gy = new Float32Array(N * N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const i = y * N + x;
      gx[i] = h[y * N + ((x + 1) % N)] - h[y * N + ((x + N - 1) % N)];
      gy[i] = h[((y + 1) % N) * N + x] - h[((y + N - 1) % N) * N + x];
      steep = Math.max(steep, Math.abs(gx[i]), Math.abs(gy[i]));
    }
  }
  const k = 0.5 / steep;
  for (let i = 0; i < N * N; i++) {
    d[i * 4] = Math.round((0.5 + gx[i] * k) * 255);
    d[i * 4 + 1] = Math.round((0.5 + gy[i] * k) * 255);
    d[i * 4 + 2] = Math.round(Math.min(1, Math.max(0, h[i])) * 255);
    d[i * 4 + 3] = 255;
  }
  const t = dataTexture(d, N);
  t.name = 'stairwater:ripple';
  return t;
}

export function dropTexture(seed = 61) {
  const N = 64;
  const rng = new RNG(seed);
  const a = new Float32Array(N * N);
  // one soft droplet streak (the quad is stretched along the motion), its edge a little ragged
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const u = (x + 0.5) / N;
      const v = (y + 0.5) / N;
      const r = Math.hypot((u - 0.5) * 2, (v - 0.5) * 2);
      const n = fbm(u, v, 4, 3, seed);
      const s = Math.max(0, 1 - r * (0.85 + 0.3 * n)) ** 2.2;
      a[y * N + x] = Math.min(1, s * (0.75 + 0.25 * rng.range(0, 1)));
    }
  }
  const d = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 255;
    d[i * 4 + 3] = Math.round(a[i] * 255);
  }
  const t = dataTexture(d, N);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.name = 'stairwater:drop';
  return t;
}

export function mistTexture(seed = 83) {
  const N = 128;
  const d = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const u = (x + 0.5) / N;
      const v = (y + 0.5) / N;
      const r = Math.hypot(u - 0.5, v - 0.5) * 2;
      const n = fbm(u, v, 4, 5, seed);
      const n2 = fbm(u, v, 8, 3, seed + 17);
      // a ragged falloff: the edge radius wanders with the noise
      const edge = 0.55 + 0.45 * n;
      let s = Math.pow(1 - smooth(0, edge, r), 1.6);
      s *= 0.35 + 0.65 * smooth(0.25, 0.75, n * 0.6 + n2 * 0.5);
      const i = (y * N + x) * 4;
      d[i] = d[i + 1] = d[i + 2] = 255;
      d[i + 3] = Math.round(Math.min(1, s) * 255);
    }
  }
  const t = dataTexture(d, N);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.name = 'stairwater:mist';
  return t;
}
