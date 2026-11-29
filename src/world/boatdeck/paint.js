// Canvas painters for the Part 7 set (the boat deck). Every texture is drawn once at load time under a 'boatdeck:*'
// cache key (core/textures.js) and released by BoatDeck.dispose().
//
//   teak      wet caulked teak planking, planks along u (x). One tile = 4 m (u) x 2 m (v), 16 planks
//   wet       the specular map for it: where the wet shines (puddles bright, seams dull)
//   plate     cream-white riveted steel plating (deckhouse, ship's side). One tile = 2 m
//   hull      the dark navy hull plating: lapped strakes, butts, rivets, salt and rust. One tile = 4 m
//   wood      varnished teak (rails, benches, the locker, chairs). One tile = 1 m, grain along u
//   grime     neutral white grime for vertex-coloured paintwork (davits, vents, bitts, fittings). One tile = 2 m
//   funnel    red with a cream band and a black top; u around, v = 0 at the roof .. 1 at the top
//   clinker   the lifeboat's white strakes: v = 1 strake, a lap shadow under each
//   cloth     blanket / coat wool (tinted by vertex colour)
//   rope      laid hemp, u along its length
//   foam      lace of foam on transparent (alpha)
//   noise     tileable value noise (linear, for the water shaders)
//   atlas     lettering, signs, the lit window, the ensign, the skylight glass (see ATLAS / atlasRect)

import { makeCanvasTexture, paintNoise, paintStreaks, paintBlotches } from '../../core/textures.js';
import { RNG, mulberry32, fbm2 } from '../../core/mathx.js';

const T = (key, w, h, fn, opts) => makeCanvasTexture(`boatdeck:${key}`, w, h, fn, opts);

// ------------------------------------------------------------------------------------------------ the deck
export const TEAK_TILE = [4, 2];
const PLANKS = 16;

function paintTeak(ctx, w, h) {
  const rng = new RNG(7101);
  const ph = h / PLANKS;
  ctx.fillStyle = '#5a3c24';
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < PLANKS; i++) {
    // one butt joint per plank per tile, staggered like a real deck (every fourth plank shares a frame)
    const butt = (((i * 5) % 8) / 8) * w + rng.range(-6, 6);
    for (const [x0, x1] of [
      [butt - w, butt],
      [butt, butt + w],
    ]) {
      const t = rng.range(-16, 14);
      const r = 120 + t;
      const g = 84 + t * 0.8;
      const b = 52 + t * 0.55;
      ctx.fillStyle = `rgb(${r | 0},${g | 0},${b | 0})`;
      ctx.fillRect(x0, i * ph, x1 - x0, ph);
      // a little darker toward the plank's edges (worn proud in the middle)
      const gr = ctx.createLinearGradient(0, i * ph, 0, (i + 1) * ph);
      gr.addColorStop(0, 'rgba(30,18,8,0.28)');
      gr.addColorStop(0.25, 'rgba(30,18,8,0)');
      gr.addColorStop(0.75, 'rgba(30,18,8,0)');
      gr.addColorStop(1, 'rgba(30,18,8,0.3)');
      ctx.fillStyle = gr;
      ctx.fillRect(x0, i * ph, x1 - x0, ph);
    }
    // the butt: a caulked seam across the plank, with two trenail plugs either side
    ctx.fillStyle = 'rgba(12,8,4,0.9)';
    ctx.fillRect(butt, i * ph, 2, ph);
    ctx.fillStyle = 'rgba(70,46,24,0.8)';
    for (const dx of [-6, 6]) {
      ctx.beginPath();
      ctx.arc(butt + dx, i * ph + ph * 0.5, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  paintStreaks(ctx, w, h, { seed: 7102, count: 900, color: '#2a1608', alpha: 0.18, direction: 'x', minLen: 0.05, maxLen: 0.5, width: 1 });
  paintStreaks(ctx, w, h, { seed: 7103, count: 300, color: '#b08860', alpha: 0.1, direction: 'x', minLen: 0.04, maxLen: 0.3, width: 1 });
  paintBlotches(ctx, w, h, { seed: 7104, count: 40, color: '#1a1008', alpha: 0.14, minR: 0.03, maxR: 0.16 });
  // the caulking: black pitch in every seam
  for (let i = 0; i <= PLANKS; i++) {
    ctx.fillStyle = 'rgba(8,6,4,0.95)';
    ctx.fillRect(0, i * ph - 1, w, 2);
    ctx.fillStyle = 'rgba(160,130,100,0.12)';
    ctx.fillRect(0, i * ph + 1, w, 1);
  }
  paintNoise(ctx, w, h, { seed: 7105, strength: 0.04 });
}

function paintWet(ctx, w, h) {
  ctx.fillStyle = '#6a6a6a';
  ctx.fillRect(0, 0, w, h);
  paintBlotches(ctx, w, h, { seed: 7201, count: 26, color: '#ffffff', alpha: 0.5, minR: 0.05, maxR: 0.22 });
  paintBlotches(ctx, w, h, { seed: 7202, count: 30, color: '#202020', alpha: 0.35, minR: 0.04, maxR: 0.14 });
  paintStreaks(ctx, w, h, { seed: 7203, count: 200, color: '#ffffff', alpha: 0.12, direction: 'x', minLen: 0.1, maxLen: 0.6, width: 2 });
  const ph = h / PLANKS;
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  for (let i = 0; i <= PLANKS; i++) ctx.fillRect(0, i * ph - 1, w, 2); // water stands in the seams
  paintNoise(ctx, w, h, { seed: 7204, strength: 0.06 });
}

export const teakTexture = () => T('teak', 512, 256, paintTeak);
export const wetTexture = () => T('wet', 256, 128, paintWet, { srgb: false });

// ------------------------------------------------------------------------------------------------ plating
function rivetRow(ctx, x0, y0, x1, y1, step, c = 'rgba(60,56,46,0.45)', hi = 'rgba(255,255,255,0.35)') {
  const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / step));
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    const y = y0 + ((y1 - y0) * i) / n;
    ctx.fillStyle = c;
    ctx.fillRect(x, y + 0.6, 1.6, 1.6);
    ctx.fillStyle = hi;
    ctx.fillRect(x - 0.4, y - 0.2, 1.1, 1.1);
  }
}

function paintPlate(ctx, w, h) {
  ctx.fillStyle = '#e6e0cf';
  ctx.fillRect(0, 0, w, h);
  paintBlotches(ctx, w, h, { seed: 7301, count: 50, color: '#8a8270', alpha: 0.09, minR: 0.06, maxR: 0.3 });
  // plates 1 m wide, 1 m high: a joint at u = 0 and at mid height, rivets either side of every joint
  for (const x of [1, w / 2 + 1]) {
    ctx.fillStyle = 'rgba(70,64,50,0.35)';
    ctx.fillRect(x, 0, 1.5, h);
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.fillRect(x + 1.5, 0, 1, h);
    rivetRow(ctx, x - 4, 3, x - 4, h, 7);
    rivetRow(ctx, x + 6, 3, x + 6, h, 7);
  }
  for (const y of [1, h / 2 + 1]) {
    ctx.fillStyle = 'rgba(70,64,50,0.3)';
    ctx.fillRect(0, y, w, 1.5);
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.fillRect(0, y + 1.5, w, 1);
    rivetRow(ctx, 3, y + 5, w, y + 5, 7);
  }
  // rust weeping from rivets, soot and rain runs
  const rng = new RNG(7302);
  for (let i = 0; i < 26; i++) {
    const x = rng.range(0, w);
    const y = rng.range(0, h * 0.9);
    const g = ctx.createLinearGradient(0, y, 0, y + rng.range(10, 60));
    g.addColorStop(0, 'rgba(120,64,28,0.28)');
    g.addColorStop(1, 'rgba(120,64,28,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, rng.range(1, 2.5), 60);
  }
  paintStreaks(ctx, w, h, { seed: 7303, count: 110, color: '#6c665a', alpha: 0.07, direction: 'y', minLen: 0.1, maxLen: 0.7 });
  paintNoise(ctx, w, h, { seed: 7304, strength: 0.03 });
}

function paintHull(ctx, w, h) {
  // 4 m tile: three strakes of 1.33 m, plates 4 m long staggered by half
  ctx.fillStyle = '#18202c';
  ctx.fillRect(0, 0, w, h);
  const rng = new RNG(7401);
  const sh = h / 3;
  for (let s = 0; s < 3; s++) {
    const off = (s % 2) * (w / 2);
    for (const x of [off - w, off]) {
      const t = rng.range(-0.06, 0.08);
      ctx.fillStyle = t > 0 ? `rgba(110,135,170,${t})` : `rgba(0,0,0,${-t * 1.8})`;
      ctx.fillRect(x, s * sh, w, sh);
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.fillRect(x + w - 1, s * sh, 2, sh);
      rivetRow(ctx, x + w - 6, s * sh + 4, x + w - 6, (s + 1) * sh, 6, 'rgba(0,0,0,0.4)', 'rgba(150,175,210,0.22)');
    }
    // the lap: a hard shadow under the upper strake's edge, a highlight on it
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(0, s * sh, w, 3);
    ctx.fillStyle = 'rgba(160,185,220,0.2)';
    ctx.fillRect(0, s * sh + 3, w, 1.5);
    rivetRow(ctx, 2, s * sh + 7, w, s * sh + 7, 6, 'rgba(0,0,0,0.35)', 'rgba(150,175,210,0.2)');
  }
  paintStreaks(ctx, w, h, { seed: 7402, count: 260, color: '#a8b4c0', alpha: 0.05, direction: 'y', minLen: 0.05, maxLen: 0.4, width: 1.5 });
  paintStreaks(ctx, w, h, { seed: 7403, count: 120, color: '#7a3c1c', alpha: 0.09, direction: 'y', minLen: 0.03, maxLen: 0.2, width: 1 });
  paintBlotches(ctx, w, h, { seed: 7404, count: 50, color: '#000', alpha: 0.14, minR: 0.03, maxR: 0.12 });
  paintNoise(ctx, w, h, { seed: 7405, strength: 0.03 });
}

export const plateTexture = () => T('plate', 256, 256, paintPlate);
export const hullTexture = () => T('hull', 256, 256, paintHull);

// ------------------------------------------------------------------------------------------------ wood, grime
export const woodTexture = () =>
  T('wood', 128, 64, (ctx, w, h) => {
    ctx.fillStyle = '#7c4c28';
    ctx.fillRect(0, 0, w, h);
    paintStreaks(ctx, w, h, { seed: 7501, count: 170, color: '#3a1c0a', alpha: 0.26, direction: 'x', minLen: 0.3, maxLen: 1, wobble: 3 });
    paintStreaks(ctx, w, h, { seed: 7502, count: 70, color: '#c89050', alpha: 0.16, direction: 'x', minLen: 0.2, maxLen: 0.8, wobble: 2 });
    paintNoise(ctx, w, h, { seed: 7503, strength: 0.04 });
  });

export const grimeTexture = () =>
  T('grime', 128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#f0f0f0';
    ctx.fillRect(0, 0, w, h);
    paintBlotches(ctx, w, h, { seed: 7601, count: 34, color: '#707070', alpha: 0.13, minR: 0.08, maxR: 0.35 });
    paintStreaks(ctx, w, h, { seed: 7602, count: 60, color: '#505050', alpha: 0.08, direction: 'y', minLen: 0.1, maxLen: 0.5 });
    paintStreaks(ctx, w, h, { seed: 7603, count: 30, color: '#7a4a2a', alpha: 0.08, direction: 'y', minLen: 0.05, maxLen: 0.3 });
    paintNoise(ctx, w, h, { seed: 7604, strength: 0.05 });
  });

export const funnelTexture = () =>
  T('funnel', 128, 512, (ctx, w, h) => {
    const V = (v) => (1 - v) * h;
    ctx.fillStyle = '#9c2f2a';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#e8e2d0';
    ctx.fillRect(0, V(0.83), w, V(0.77) - V(0.83));
    ctx.fillStyle = '#101010';
    ctx.fillRect(0, 0, w, V(0.855));
    for (let v = 0.05; v < 0.85; v += 0.06) {
      ctx.fillStyle = 'rgba(40,0,0,0.35)';
      ctx.fillRect(0, V(v), w, 1.5);
      ctx.fillStyle = 'rgba(255,200,180,0.12)';
      ctx.fillRect(0, V(v) + 1.5, w, 1);
      ctx.fillStyle = 'rgba(30,0,0,0.3)';
      for (let x = 2; x < w; x += 5) ctx.fillRect(x, V(v) - 3, 1, 1);
    }
    const soot = ctx.createLinearGradient(0, V(1), 0, V(0.5));
    soot.addColorStop(0, 'rgba(10,8,8,0.55)');
    soot.addColorStop(1, 'rgba(10,8,8,0)');
    ctx.fillStyle = soot;
    ctx.fillRect(0, V(0.86), w, V(0.5) - V(0.86));
    paintStreaks(ctx, w, h, { seed: 7701, count: 90, color: '#100808', alpha: 0.18, direction: 'y', minLen: 0.05, maxLen: 0.35 });
    paintNoise(ctx, w, h, { seed: 7702, strength: 0.04 });
  });

// ------------------------------------------------------------------------------------------------ the boat, people
export const clinkerTexture = () =>
  T('clinker', 256, 64, (ctx, w, h) => {
    ctx.fillStyle = '#ece8dc';
    ctx.fillRect(0, 0, w, h);
    // one strake: lit at its top, a lap shadow at its bottom where it overlaps the one below
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(255,255,255,0.25)');
    g.addColorStop(0.6, 'rgba(0,0,0,0)');
    g.addColorStop(0.86, 'rgba(40,40,40,0.18)');
    g.addColorStop(0.94, 'rgba(20,20,20,0.55)');
    g.addColorStop(1, 'rgba(10,10,10,0.7)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // copper clench nails along the lap, scuffs and rust tears
    ctx.fillStyle = 'rgba(110,70,40,0.6)';
    for (let x = 4; x < w; x += 16) ctx.fillRect(x, h - 9, 2, 2);
    paintStreaks(ctx, w, h, { seed: 7801, count: 40, color: '#606060', alpha: 0.12, direction: 'x', minLen: 0.05, maxLen: 0.3 });
    paintBlotches(ctx, w, h, { seed: 7802, count: 12, color: '#6a5a40', alpha: 0.1, minR: 0.1, maxR: 0.3 });
    paintNoise(ctx, w, h, { seed: 7803, strength: 0.035 });
  });

export const clothTexture = () =>
  T('cloth', 128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#dcdcdc';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    for (let i = 0; i < w; i += 2) ctx.fillRect(i, 0, 1, h);
    for (let j = 0; j < h; j += 2) ctx.fillRect(0, j, w, 1);
    // a darker stripe near one edge (blanket borders read as folds once it is wrapped round a figure)
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(0, h * 0.82, w, 6);
    ctx.fillRect(0, h * 0.88, w, 3);
    paintBlotches(ctx, w, h, { seed: 7901, count: 30, color: '#000', alpha: 0.1, minR: 0.05, maxR: 0.3 });
    paintNoise(ctx, w, h, { seed: 7902, strength: 0.07 });
  });

export const ropeTexture = () =>
  T('rope', 64, 32, (ctx, w, h) => {
    ctx.fillStyle = '#b8a582';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(40,30,15,0.55)';
    ctx.lineWidth = 2.5;
    for (let i = -h; i < w + h; i += 8) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + h * 0.8, h);
      ctx.stroke();
    }
    paintNoise(ctx, w, h, { seed: 8001, strength: 0.08 });
  });

// ------------------------------------------------------------------------------------------------ water
export const foamTexture = () =>
  T('foam', 256, 256, (ctx, w, h) => {
    const img = ctx.createImageData(w, h);
    const d = img.data;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        // tileable: sample the noise on a torus-ish wrap by blending the four corners
        const u = x / w;
        const v = y / h;
        const n = (a, b) => fbm2(a * 8, b * 8, 4, 31) * 0.6 + fbm2(a * 22, b * 22, 3, 57) * 0.4;
        const f = n(u, v) * (1 - u) * (1 - v) + n(u - 1, v) * u * (1 - v) + n(u, v - 1) * (1 - u) * v + n(u - 1, v - 1) * u * v;
        // lace: thin bright threads where the noise crosses its middle, a few clots where it peaks, clear elsewhere
        const lace = Math.max(0, 1 - Math.abs(f - 0.5) * 26);
        const a = Math.min(1, lace * lace * 1.2 + Math.max(0, f - 0.64) * 5);
        const i = (y * w + x) * 4;
        d[i] = d[i + 1] = d[i + 2] = 255;
        d[i + 3] = Math.round(a * 255);
      }
    }
    ctx.putImageData(img, 0, 0);
  });

export const noiseTexture = () =>
  T(
    'noise',
    128,
    128,
    (ctx, w, h) => {
      const img = ctx.createImageData(w, h);
      const d = img.data;
      const rnd = mulberry32(8101);
      void rnd;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const u = x / w;
          const v = y / h;
          const n = (a, b, s) => fbm2(a * 6, b * 6, 4, s);
          const blend = (s) => n(u, v, s) * (1 - u) * (1 - v) + n(u - 1, v, s) * u * (1 - v) + n(u, v - 1, s) * (1 - u) * v + n(u - 1, v - 1, s) * u * v;
          const i = (y * w + x) * 4;
          d[i] = Math.round(blend(11) * 255);
          d[i + 1] = Math.round(blend(23) * 255);
          d[i + 2] = Math.round(blend(37) * 255);
          d[i + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
    },
    { srgb: false },
  );

// ------------------------------------------------------------------------------------------------ the atlas
export const ATLAS = {
  size: 512,
  lifebelts: [0, 0, 512, 72],
  stairs: [0, 72, 256, 136],
  keepClear: [256, 72, 512, 136],
  boatName: [0, 136, 384, 200],
  boatNo: [384, 136, 512, 200],
  window: [0, 200, 128, 328],
  ensign: [128, 200, 384, 328],
  fire: [384, 200, 512, 264],
  skylight: [384, 264, 512, 392],
  signals: [0, 328, 256, 392],
  lampLit: [256, 328, 320, 392],
  lampDead: [320, 328, 384, 392],
  porthole: [0, 392, 128, 512],
  plaque: [128, 392, 384, 456],
};

/** uv rectangle [u0, v0, u1, v1] of an atlas entry (inset by `inset` pixels). */
export function atlasRect(name, inset = 1) {
  const [x0, y0, x1, y1] = ATLAS[name];
  const S = ATLAS.size;
  return [(x0 + inset) / S, 1 - (y1 - inset) / S, (x1 - inset) / S, 1 - (y0 + inset) / S];
}

function stencil(ctx, text, [x0, y0, x1, y1], { color = '#f2efe6', font = 'bold', size = 0.62, spacing = 6, bg = null, border = null } = {}) {
  const w = x1 - x0;
  const h = y1 - y0;
  if (bg) {
    ctx.fillStyle = bg;
    ctx.fillRect(x0, y0, w, h);
  }
  if (border) {
    ctx.strokeStyle = border;
    ctx.lineWidth = 3;
    ctx.strokeRect(x0 + 4, y0 + 4, w - 8, h - 8);
  }
  ctx.save();
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let px = Math.floor(h * size);
  ctx.font = `${font} ${px}px "Arial Narrow", Arial, sans-serif`;
  const fit = () => ctx.measureText(text).width + spacing * (text.length - 1);
  while (fit() > w * 0.92 && px > 8) {
    px -= 2;
    ctx.font = `${font} ${px}px "Arial Narrow", Arial, sans-serif`;
  }
  // letter by letter, with stencil breaks across each glyph
  const total = fit();
  let x = x0 + (w - total) / 2;
  for (const ch of text) {
    const cw = ctx.measureText(ch).width;
    ctx.fillText(ch, x + cw / 2, y0 + h / 2 + 1);
    x += cw + spacing;
  }
  ctx.restore();
}

function paintAtlas(ctx, W, H) {
  ctx.clearRect(0, 0, W, H);
  const A = ATLAS;
  stencil(ctx, 'LIFEBELTS', A.lifebelts, { color: '#f4f0e4', spacing: 10 });
  // the brass plate over the stair door
  stencil(ctx, 'STAIRS  TO  A  DECK', A.stairs, { color: '#2a1c0c', bg: '#a8884a', border: '#5a4420', size: 0.34, spacing: 2 });
  stencil(ctx, 'KEEP  CLEAR', A.keepClear, { color: '#f0ece0', size: 0.5, spacing: 4 });
  stencil(ctx, 'MERIDIAN', A.boatName, { color: '#1a1a1a', size: 0.6, spacing: 8 });
  stencil(ctx, '15', A.boatNo, { color: '#1a1a1a', size: 0.7, spacing: 4 });
  stencil(ctx, 'FIRE', A.fire, { color: '#f0ece0', size: 0.55, spacing: 3 });
  stencil(ctx, 'DISTRESS SIGNALS', A.signals, { color: '#1a120a', size: 0.4, spacing: 2 });
  stencil(ctx, 'S.S. MERIDIAN  -  LIVERPOOL', A.plaque, { color: '#2a1c0c', bg: '#a8884a', border: '#5a4420', size: 0.32, spacing: 1 });
  // a lit window: warm room light, curtains half drawn, the frame's muntin
  {
    const [x0, y0, x1, y1] = A.window;
    const w = x1 - x0;
    const h = y1 - y0;
    const g = ctx.createRadialGradient(x0 + w * 0.5, y0 + h * 0.4, 4, x0 + w * 0.5, y0 + h * 0.5, w * 0.7);
    g.addColorStop(0, '#fff2d0');
    g.addColorStop(0.55, '#e0b878');
    g.addColorStop(1, '#7a5430');
    ctx.fillStyle = g;
    ctx.fillRect(x0, y0, w, h);
    for (const side of [0, 1]) {
      const cx = side ? x1 - 30 : x0;
      const cg = ctx.createLinearGradient(cx, 0, cx + 30, 0);
      cg.addColorStop(side ? 1 : 0, 'rgba(120,40,30,0.95)');
      cg.addColorStop(side ? 0 : 1, 'rgba(120,40,30,0.25)');
      ctx.fillStyle = cg;
      ctx.fillRect(cx, y0, 30, h);
    }
    ctx.fillStyle = 'rgba(40,30,20,0.9)';
    ctx.fillRect(x0 + w / 2 - 2, y0, 4, h);
    ctx.fillRect(x0, y0 + h * 0.45, w, 4);
  }
  // the red ensign: red field, the union in the canton (simplified), a little dirty
  {
    const [x0, y0, x1, y1] = A.ensign;
    const w = x1 - x0;
    const h = y1 - y0;
    ctx.fillStyle = '#a3241e';
    ctx.fillRect(x0, y0, w, h);
    const cw = w * 0.5;
    const ch = h * 0.5;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, y0, cw, ch);
    ctx.clip();
    ctx.fillStyle = '#1c2c5c';
    ctx.fillRect(x0, y0, cw, ch);
    ctx.strokeStyle = '#eeeeee';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x0 + cw, y0 + ch);
    ctx.moveTo(x0 + cw, y0);
    ctx.lineTo(x0, y0 + ch);
    ctx.stroke();
    ctx.strokeStyle = '#b02020';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = '#eeeeee';
    ctx.fillRect(x0 + cw / 2 - 9, y0, 18, ch);
    ctx.fillRect(x0, y0 + ch / 2 - 9, cw, 18);
    ctx.fillStyle = '#b02020';
    ctx.fillRect(x0 + cw / 2 - 5, y0, 10, ch);
    ctx.fillRect(x0, y0 + ch / 2 - 5, cw, 10);
    ctx.restore();
    paintBlotchesIn(ctx, A.ensign, 8102);
  }
  // the skylight's glazing: light from the saloon below through ribbed glass
  {
    const [x0, y0, x1, y1] = A.skylight;
    const w = x1 - x0;
    const h = y1 - y0;
    const g = ctx.createLinearGradient(x0, y0, x0, y1);
    g.addColorStop(0, '#f0d49a');
    g.addColorStop(1, '#b08048');
    ctx.fillStyle = g;
    ctx.fillRect(x0, y0, w, h);
    ctx.fillStyle = 'rgba(60,40,20,0.35)';
    for (let x = x0; x < x1; x += 6) ctx.fillRect(x, y0, 2, h);
  }
  // lamp glass: lit and dead
  {
    const [x0, y0, x1, y1] = A.lampLit;
    const g = ctx.createRadialGradient((x0 + x1) / 2, (y0 + y1) / 2, 2, (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2);
    g.addColorStop(0, '#fffaf0');
    g.addColorStop(0.5, '#ffd890');
    g.addColorStop(1, '#c08040');
    ctx.fillStyle = g;
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    const [d0, e0, d1, e1] = A.lampDead;
    const gd = ctx.createRadialGradient((d0 + d1) / 2, (e0 + e1) / 2, 2, (d0 + d1) / 2, (e0 + e1) / 2, (d1 - d0) / 2);
    gd.addColorStop(0, '#6a6458');
    gd.addColorStop(1, '#2a2824');
    ctx.fillStyle = gd;
    ctx.fillRect(d0, e0, d1 - d0, e1 - e0);
  }
  // a porthole's glass from outside: dark, a glint (the lit ones are lit by the material's emissive)
  {
    const [x0, y0, x1, y1] = A.porthole;
    const g = ctx.createRadialGradient(x0 + 44, y0 + 40, 4, (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2);
    g.addColorStop(0, '#fff4dc');
    g.addColorStop(0.6, '#e0b070');
    g.addColorStop(1, '#8a5a30');
    ctx.fillStyle = g;
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  }
}

function paintBlotchesIn(ctx, [x0, y0, x1, y1], seed) {
  const rng = new RNG(seed);
  ctx.save();
  for (let i = 0; i < 14; i++) {
    const x = rng.range(x0, x1);
    const y = rng.range(y0, y1);
    const r = rng.range(6, 24);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(0,0,0,0.25)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.restore();
}

export const atlasTexture = () => T('atlas', ATLAS.size, ATLAS.size, paintAtlas, { wrap: 'clamp' });
