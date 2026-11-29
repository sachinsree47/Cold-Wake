// Procedural texture helpers. Every texture in the game is painted on a 2D canvas at load time -
// there are no image files. In Node (smoke tests) the painters are skipped and a 1x1 grey texture is returned.

import * as THREE from 'three';
import { mulberry32 } from './mathx.js';

export const HAS_DOM = typeof document !== 'undefined';

const cache = new Map();
let defaultAnisotropy = 4;

/** Called once by Game with renderer.capabilities.getMaxAnisotropy(). */
export function setDefaultAnisotropy(n) {
  defaultAnisotropy = Math.max(1, Math.min(8, n | 0));
}

/**
 * Create (or fetch from cache) a canvas-painted texture.
 *
 * @param {string|null} key   cache key; pass null for an uncached one-off. Textures with the same key are SHARED:
 *                            clone() before changing repeat/offset on a cached texture.
 * @param {number} width      power of two recommended (64-512 keeps the early-2000s look)
 * @param {number} height
 * @param {(ctx: CanvasRenderingContext2D, w: number, h: number) => void} draw
 * @param {{ repeat?: [number, number], wrap?: 'repeat'|'clamp'|'mirror', filter?: 'linear'|'nearest',
 *           mipmaps?: boolean, srgb?: boolean, anisotropy?: number }} [opts]
 * @returns {THREE.Texture}
 */
export function makeCanvasTexture(key, width, height, draw, opts = {}) {
  if (key && cache.has(key)) return cache.get(key);

  let tex;
  if (HAS_DOM) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    // Painters read pixels back (paintNoise), so ask for a CPU-backed canvas up front; Chrome warns otherwise.
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    draw(ctx, width, height);
    tex = new THREE.CanvasTexture(canvas);
  } else {
    tex = new THREE.DataTexture(new Uint8Array([150, 150, 150, 255]), 1, 1);
    tex.needsUpdate = true;
  }

  tex.name = key || 'canvas-texture';
  tex.colorSpace = opts.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  const wrap =
    opts.wrap === 'clamp'
      ? THREE.ClampToEdgeWrapping
      : opts.wrap === 'mirror'
        ? THREE.MirroredRepeatWrapping
        : THREE.RepeatWrapping;
  tex.wrapS = tex.wrapT = wrap;
  if (opts.repeat) tex.repeat.set(opts.repeat[0], opts.repeat[1]);
  if (HAS_DOM) {
    const mip = opts.mipmaps !== false;
    tex.generateMipmaps = mip;
    if (opts.filter === 'nearest') {
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = mip ? THREE.NearestMipmapLinearFilter : THREE.NearestFilter;
    } else {
      tex.magFilter = THREE.LinearFilter;
      tex.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
    }
    tex.anisotropy = opts.anisotropy ?? defaultAnisotropy;
  }

  if (key) cache.set(key, tex);
  return tex;
}

/** Drop every cached texture (frees GPU memory). */
export function disposeTextureCache() {
  for (const tex of cache.values()) tex.dispose();
  cache.clear();
}

// ------------------------------------------------------------------------------------------- painters
// Small building blocks for canvas painters. All take a seed so results are repeatable.

/** Per-pixel brightness noise over the whole canvas. strength 0..1 (0.08 = subtle grain). */
export function paintNoise(ctx, w, h, { seed = 1, strength = 0.08, mono = true } = {}) {
  const rnd = mulberry32(seed);
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const amp = strength * 255;
  for (let i = 0; i < d.length; i += 4) {
    if (mono) {
      const n = (rnd() - 0.5) * 2 * amp;
      d[i] += n;
      d[i + 1] += n;
      d[i + 2] += n;
    } else {
      d[i] += (rnd() - 0.5) * 2 * amp;
      d[i + 1] += (rnd() - 0.5) * 2 * amp;
      d[i + 2] += (rnd() - 0.5) * 2 * amp;
    }
  }
  ctx.putImageData(img, 0, 0);
}

/** Many thin semi-transparent streaks - wood grain, brushed metal, fabric weave. */
export function paintStreaks(
  ctx,
  w,
  h,
  { seed = 1, count = 200, color = '#000', alpha = 0.08, direction = 'x', minLen = 0.2, maxLen = 1, width = 1, wobble = 0 } = {},
) {
  const rnd = mulberry32(seed);
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  for (let i = 0; i < count; i++) {
    ctx.globalAlpha = alpha * (0.4 + rnd() * 0.6);
    const len = (minLen + rnd() * (maxLen - minLen)) * (direction === 'x' ? w : h);
    const a = rnd() * (direction === 'x' ? w : h);
    const b = rnd() * (direction === 'x' ? h : w);
    const off = (rnd() - 0.5) * wobble;
    ctx.beginPath();
    if (direction === 'x') {
      ctx.moveTo(a, b);
      ctx.lineTo(a + len, b + off);
      // wrap so the texture tiles
      ctx.moveTo(a - w, b);
      ctx.lineTo(a - w + len, b + off);
    } else {
      ctx.moveTo(b, a);
      ctx.lineTo(b + off, a + len);
      ctx.moveTo(b, a - h);
      ctx.lineTo(b + off, a - h + len);
    }
    ctx.stroke();
  }
  ctx.restore();
}

/** Soft blotches (stains, cloud-like variation). */
export function paintBlotches(ctx, w, h, { seed = 1, count = 30, color = '#000', alpha = 0.06, minR = 0.05, maxR = 0.25 } = {}) {
  const rnd = mulberry32(seed);
  ctx.save();
  for (let i = 0; i < count; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    const r = (minR + rnd() * (maxR - minR)) * Math.min(w, h);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = alpha * (0.5 + rnd() * 0.5);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.restore();
}

/** '#rrggbb' from a 0xRRGGBB number (handy for using PALETTE values in canvas painters). */
export function hexCss(hex) {
  return '#' + (hex >>> 0).toString(16).padStart(6, '0').slice(-6);
}

/** rgba() css string from a 0xRRGGBB number. */
export function rgbaCss(hex, alpha = 1) {
  return `rgba(${(hex >> 16) & 255},${(hex >> 8) & 255},${hex & 255},${alpha})`;
}

// ------------------------------------------------------------------------------------------- sprites
// White, alpha-shaped sprites for particles and glows. Tint them with particle / material colour.

/**
 * @param {'soft'|'smoke'|'spark'|'ring'|'drop'|'flare'} kind
 * @returns {THREE.Texture}
 */
export function spriteTexture(kind = 'soft') {
  const size = kind === 'smoke' ? 128 : 64;
  return makeCanvasTexture(
    `sprite:${kind}`,
    size,
    size,
    (ctx, w, h) => {
      const cx = w / 2;
      const cy = h / 2;
      const R = w / 2;
      ctx.clearRect(0, 0, w, h);
      const radial = (x, y, r, stops) => {
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        for (const [o, a] of stops) g.addColorStop(o, `rgba(255,255,255,${a})`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      };
      if (kind === 'soft') {
        radial(cx, cy, R, [
          [0, 1],
          [0.35, 0.6],
          [1, 0],
        ]);
      } else if (kind === 'smoke') {
        const rnd = mulberry32(7);
        for (let i = 0; i < 14; i++) {
          const a = rnd() * Math.PI * 2;
          const d = rnd() * R * 0.42;
          radial(cx + Math.cos(a) * d, cy + Math.sin(a) * d, R * (0.3 + rnd() * 0.25), [
            [0, 0.22],
            [0.6, 0.1],
            [1, 0],
          ]);
        }
      } else if (kind === 'spark') {
        radial(cx, cy, R, [
          [0, 1],
          [0.12, 0.9],
          [0.3, 0.25],
          [1, 0],
        ]);
      } else if (kind === 'flare') {
        radial(cx, cy, R, [
          [0, 1],
          [0.08, 0.8],
          [0.25, 0.22],
          [0.6, 0.06],
          [1, 0],
        ]);
      } else if (kind === 'ring') {
        const g = ctx.createRadialGradient(cx, cy, R * 0.55, cx, cy, R);
        g.addColorStop(0, 'rgba(255,255,255,0)');
        g.addColorStop(0.55, 'rgba(255,255,255,0.9)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      } else if (kind === 'drop') {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(0.45, 1);
        radial(0, 0, R, [
          [0, 1],
          [0.5, 0.7],
          [1, 0],
        ]);
        ctx.restore();
      }
    },
    { wrap: 'clamp', anisotropy: 1 },
  );
}
