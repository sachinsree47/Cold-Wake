// Canvas painters for the open-sea set (no image files). Under Node they return the 1x1 grey stand-in.

import { makeCanvasTexture, paintNoise, paintStreaks, paintBlotches } from '../../core/textures.js';
import { mulberry32 } from '../../core/mathx.js';

/** Atlas regions [u0, v0, u1, v1] of atlasTexture() (v up, as GeoBatch rects). */
export const ATLAS = {
  pine: [0, 0.5, 0.5, 1],
  mahogany: [0.5, 0.5, 1, 1],
  rope: [0, 0.25, 0.5, 0.5],
  plate: [0.5, 0.375, 0.75, 0.5],
  brass: [0.75, 0.375, 1, 0.5],
  cloth: [0, 0, 0.5, 0.25],
  white: [0.5, 0, 1, 0.25],
  dark: [0.5, 0.25, 0.75, 0.375],
  skin: [0.75, 0.25, 1, 0.375],
};

/** Wood grain into a rectangle of the canvas: base colour, long streaks, a few knots. */
function grain(ctx, x, y, w, h, { base, dark, light, seed, boards = 0, along = 'x' }) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = base;
  ctx.fillRect(x, y, w, h);
  const rnd = mulberry32(seed);
  const n = Math.round((w * h) / 90);
  for (let i = 0; i < n; i++) {
    ctx.globalAlpha = 0.05 + rnd() * 0.12;
    ctx.strokeStyle = rnd() < 0.6 ? dark : light;
    ctx.lineWidth = 0.6 + rnd() * 1.6;
    const a = x + rnd() * w;
    const b = y + rnd() * h;
    const len = (0.3 + rnd() * 0.7) * (along === 'x' ? w : h);
    const wob = (rnd() - 0.5) * 3;
    ctx.beginPath();
    if (along === 'x') {
      ctx.moveTo(a - len / 2, b);
      ctx.bezierCurveTo(a - len / 6, b + wob, a + len / 6, b - wob, a + len / 2, b + wob * 0.5);
    } else {
      ctx.moveTo(a, b - len / 2);
      ctx.bezierCurveTo(a + wob, b - len / 6, a - wob, b + len / 6, a + wob * 0.5, b + len / 2);
    }
    ctx.stroke();
  }
  for (let i = 0; i < 3; i++) {
    const kx = x + rnd() * w;
    const ky = y + rnd() * h;
    const g = ctx.createRadialGradient(kx, ky, 0, kx, ky, 4 + rnd() * 5);
    g.addColorStop(0, dark);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = g;
    ctx.fillRect(kx - 10, ky - 10, 20, 20);
  }
  if (boards > 0) {
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = dark;
    for (let i = 1; i < boards; i++) {
      if (along === 'x') ctx.fillRect(x, y + (h * i) / boards - 1, w, 2);
      else ctx.fillRect(x + (w * i) / boards - 1, y, 2, h);
    }
  }
  ctx.restore();
}

/** The poop's deck planking: teak strakes along u (4 m per tile), black caulked seams, staggered butts. */
export function planksTexture() {
  return makeCanvasTexture('opensea:planks', 512, 256, (ctx, w, h) => {
    const rnd = mulberry32(41);
    const strakes = 8;
    const sh = h / strakes;
    for (let i = 0; i < strakes; i++) {
      const tone = 0.85 + rnd() * 0.25;
      const c = (r, g, b) => `rgb(${Math.round(r * tone)},${Math.round(g * tone)},${Math.round(b * tone)})`;
      grain(ctx, 0, i * sh, w, sh, { base: c(112, 92, 68), dark: '#2e2216', light: '#b49a76', seed: 90 + i });
      // a butt joint somewhere along each strake
      const bx = ((i * 0.37 + 0.13) % 1) * w;
      ctx.fillStyle = '#16110c';
      ctx.fillRect(bx, i * sh, 2, sh);
      // the caulked seam
      ctx.fillStyle = '#0d0b09';
      ctx.fillRect(0, i * sh, w, 2.2);
    }
    paintBlotches(ctx, w, h, { seed: 7, count: 40, color: '#1d2a30', alpha: 0.09, minR: 0.05, maxR: 0.25 });
    paintNoise(ctx, w, h, { seed: 3, strength: 0.05 });
  });
}

/** Varnished teak, grain along u, 1 m per tile. */
export function teakTexture() {
  return makeCanvasTexture('opensea:teak', 256, 64, (ctx, w, h) => {
    grain(ctx, 0, 0, w, h, { base: '#7a5032', dark: '#2a160b', light: '#b07c4c', seed: 12 });
    paintNoise(ctx, w, h, { seed: 5, strength: 0.04 });
  });
}

/** Weathered paint: near-white with grime streaks and rust weeping, for vertex-coloured paintwork. */
export function grimeTexture() {
  return makeCanvasTexture('opensea:grime', 256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#e6e6e2';
    ctx.fillRect(0, 0, w, h);
    paintBlotches(ctx, w, h, { seed: 21, count: 26, color: '#6d6a60', alpha: 0.12, minR: 0.05, maxR: 0.3 });
    paintStreaks(ctx, w, h, { seed: 22, count: 70, color: '#5a4630', alpha: 0.1, direction: 'y', minLen: 0.1, maxLen: 0.5, width: 1.5 });
    paintNoise(ctx, w, h, { seed: 23, strength: 0.05 });
  });
}

/** The ensign: a red field with a pale canton, a little weathered. */
export function flagTexture() {
  return makeCanvasTexture('opensea:ensign', 128, 64, (ctx, w, h) => {
    ctx.fillStyle = '#9a2620';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#1f2f5a';
    ctx.fillRect(0, 0, w * 0.45, h * 0.5);
    ctx.fillStyle = '#e8e2d8';
    ctx.fillRect(w * 0.19, 0, w * 0.07, h * 0.5);
    ctx.fillRect(0, h * 0.21, w * 0.45, h * 0.08);
    paintNoise(ctx, w, h, { seed: 9, strength: 0.06 });
  }, { wrap: 'clamp' });
}

/** Everything small on one canvas (see ATLAS): wreckage, boats, people. 512 x 512. */
export function atlasTexture() {
  return makeCanvasTexture('opensea:atlas', 512, 512, (ctx, w, h) => {
    // canvas y runs down; ATLAS v runs up: region [u0, v0, u1, v1] -> canvas rect
    const R = (r) => [r[0] * w, (1 - r[3]) * h, (r[2] - r[0]) * w, (r[3] - r[1]) * h];
    const [px, py, pw, ph] = R(ATLAS.pine);
    grain(ctx, px, py, pw, ph, { base: '#8a7356', dark: '#3a2e22', light: '#b9a17d', seed: 31 });
    paintBlotches(ctx, pw, ph, { seed: 32, count: 14, color: '#2c3a3a', alpha: 0.12 });
    const [mx, my, mw, mh] = R(ATLAS.mahogany);
    grain(ctx, mx, my, mw, mh, { base: '#5a2a18', dark: '#1e0c06', light: '#8a4a2a', seed: 33 });
    const [rx, ry, rw, rh] = R(ATLAS.rope);
    ctx.fillStyle = '#8c7a58';
    ctx.fillRect(rx, ry, rw, rh);
    ctx.strokeStyle = '#4a3c26';
    ctx.lineWidth = 3;
    for (let i = -rh; i < rw + rh; i += 9) {
      ctx.beginPath();
      ctx.moveTo(rx + i, ry);
      ctx.lineTo(rx + i + rh * 0.6, ry + rh);
      ctx.stroke();
    }
    const [cx, cy, cw, ch] = R(ATLAS.cloth);
    ctx.fillStyle = '#e4e2da';
    ctx.fillRect(cx, cy, cw, ch);
    ctx.globalAlpha = 0.12;
    ctx.fillStyle = '#9a9a92';
    for (let i = 0; i < cw; i += 3) ctx.fillRect(cx + i, cy, 1, ch);
    for (let j = 0; j < ch; j += 3) ctx.fillRect(cx, cy + j, cw, 1);
    ctx.globalAlpha = 1;
    const [wx, wy, ww, wh] = R(ATLAS.white);
    ctx.fillStyle = '#ecebe6';
    ctx.fillRect(wx, wy, ww, wh);
    paintStreaks(ctx, ww, wh, { seed: 41, count: 0 });
    ctx.save();
    ctx.translate(wx, wy);
    paintBlotches(ctx, ww, wh, { seed: 42, count: 10, color: '#7a7a70', alpha: 0.08 });
    ctx.restore();
    const [dx, dy, dw, dh] = R(ATLAS.dark);
    ctx.fillStyle = '#d0d0d0';
    ctx.fillRect(dx, dy, dw, dh);
    const [sx, sy, sw, sh] = R(ATLAS.skin);
    ctx.fillStyle = '#f0f0f0';
    ctx.fillRect(sx, sy, sw, sh);
    // brass: a plate with the cabin number, and plain polished brass
    const [bx, by, bw, bh] = R(ATLAS.brass);
    const bg = ctx.createLinearGradient(bx, by, bx + bw, by + bh);
    bg.addColorStop(0, '#c9a24c');
    bg.addColorStop(0.5, '#f0d58a');
    bg.addColorStop(1, '#8a6a2a');
    ctx.fillStyle = bg;
    ctx.fillRect(bx, by, bw, bh);
    const [qx, qy, qw, qh] = R(ATLAS.plate);
    ctx.fillStyle = bg;
    ctx.fillRect(qx, qy, qw, qh);
    ctx.strokeStyle = '#6a4e1c';
    ctx.lineWidth = 3;
    ctx.strokeRect(qx + 4, qy + 4, qw - 8, qh - 8);
    ctx.fillStyle = '#3a2a0e';
    ctx.font = `bold ${Math.round(qh * 0.62)}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('47', qx + qw / 2, qy + qh / 2 + 2);
    paintNoise(ctx, w, h, { seed: 44, strength: 0.035 });
  });
}
