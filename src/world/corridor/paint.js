// Canvas painters for the chapter 2 corridor set (world/corridor). Every function has the makeCanvasTexture
// signature (ctx, w, h). The tiling surfaces of the passage itself (panelling, lino, runner, ceiling, paint,
// metal, the cabin door sheet and the cabin prop atlas) are the cabin's own painters, shared through the same
// texture cache keys; this file only adds what chapter 1 never needed:
//   paintCorridorAtlas   1024 x 1024 sheet: brass number plates C-38..C-51, the steward's chalk on every door, the
//                        chalk on the sealed door and the tally by the stairs, the fire-door leaf, the transom sign,
//                        rust and water-stain decals and a few flat swatches (brass, grey steel, canvas, rubber...)
//   paintSteel           grey-painted steel plate with rust streaks, for the watertight bulkhead and its door
// Everything is seeded, so the set looks the same on every run. Only ever executed in the browser.

import { mulberry32 } from '../../core/mathx.js';
import { paintStreaks, paintBlotches } from '../../core/textures.js';

// ------------------------------------------------------------------------------------------ the atlas

/** Every cabin number in the corridor, bow to stern on each side (plates and chalk exist for each). */
export const CABIN_NUMBERS = [38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51];

/**
 * Pixel rectangles [x, y, w, h] in the 1024 x 1024 corridor atlas. Regions marked (a) are decals with transparent
 * surroundings (the atlas material uses alphaTest).
 */
export const CATLAS = (() => {
  const A = { size: 1024 };
  CABIN_NUMBERS.forEach((n, i) => {
    A[`plate${n}`] = [(i % 8) * 128, Math.floor(i / 8) * 74, 128, 74];
    A[`chalk${n}`] = [(i % 5) * 204, 150 + Math.floor(i / 5) * 90, 200, 88]; // (a)
  });
  Object.assign(A, {
    sealed: [0, 422, 400, 300], // (a) FLOODED. DO NOT OPEN. A.P.
    tally: [404, 422, 420, 300], // (a) thirty-one marks and C DECK CLEAR, A.P.
    fireLeaf: [840, 422, 128, 340], // one leaf of the fire doors, both faces
    brass: [968, 422, 56, 56],
    steel: [968, 480, 56, 56],
    canvas: [968, 538, 56, 56],
    white: [968, 596, 56, 56],
    black: [968, 654, 56, 56],
    rubber: [968, 712, 56, 56],
    transom: [0, 726, 400, 90], // FIRE DOOR - KEEP CLOSED
    stairSign: [404, 726, 420, 90], // AFT STAIRS - B DECK
    rust: [0, 820, 200, 200], // (a) rust run from a seam
    stain: [204, 820, 200, 200], // (a) a damp patch, darker at its edge
    wiredGlass: [408, 820, 128, 128],
    hoseCanvas: [540, 820, 128, 64],
    reel: [540, 888, 128, 128], // the hose reel's drum face
    scorch: [672, 820, 160, 160], // (a) the scalded, blistered paint round the burst pipe
  });
  return A;
})();

/** UV rectangle [u0, v0, u1, v1] of a corridor atlas region (canvas textures are flipped, so v runs upward). */
export function catlasRect(name, inset = 1) {
  const [x, y, w, h] = CATLAS[name];
  const S = CATLAS.size;
  return [(x + inset) / S, 1 - (y + h - inset) / S, (x + w - inset) / S, 1 - (y + inset) / S];
}

function region(ctx, name, fn) {
  const [x, y, w, h] = CATLAS[name];
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.translate(x, y);
  fn(w, h);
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
    let cx = align === 'center' ? x - total / 2 : x;
    ctx.textAlign = 'left';
    chars.forEach((c, i) => {
      ctx.fillText(c, cx, y);
      cx += widths[i];
    });
  } else ctx.fillText(str, x, y);
  ctx.restore();
}

const CHALK_FONT = '"Segoe Print", "Bradley Hand", "Comic Sans MS", "Chalkboard SE", cursive';
const chalkColor = (a) => `rgba(246,243,232,${a})`;

/** Chalk on paint: each stroke twice a hair apart (a soft double edge), then holes knocked out where it skipped. */
function chalkLines(ctx, w, h, lines, seed, { holes = 900 } = {}) {
  const rnd = mulberry32(seed);
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.rotate((rnd() - 0.5) * 0.07);
  // never wider than the region: shrink a line's font until it fits
  const sized = lines.map((L) => {
    let size = L.size;
    for (let i = 0; i < 20; i++) {
      ctx.font = `bold ${size}px ${CHALK_FONT}`;
      if (ctx.measureText(L.str).width + Math.abs(L.x) * 2 <= w * 0.9) break;
      size *= 0.93;
    }
    return { ...L, size };
  });
  for (const [dx, dy, a] of [[0, 0, 1], [1.3, 0.9, 0.75]]) { // prettier-ignore
    for (const L of sized) text(ctx, L.str, L.x + dx, L.y + dy, { size: L.size, font: CHALK_FONT, color: chalkColor(a) });
  }
  ctx.restore();
  return rnd;
}

function chalkHoles(ctx, w, h, rnd, n) {
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < n; i++) {
    ctx.globalAlpha = 0.35 + rnd() * 0.65;
    ctx.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2.2, 1 + rnd() * 1.2);
  }
  ctx.restore();
}

function chalkStroke(ctx, rnd, x0, y0, x1, y1, width = 4) {
  ctx.strokeStyle = chalkColor(0.95);
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  const mx = (x0 + x1) / 2 + (rnd() - 0.5) * 3;
  const my = (y0 + y1) / 2 + (rnd() - 0.5) * 3;
  ctx.quadraticCurveTo(mx, my, x1, y1);
  ctx.stroke();
  ctx.strokeStyle = chalkColor(0.55);
  ctx.lineWidth = width * 0.6;
  ctx.beginPath();
  ctx.moveTo(x0 + 1.2, y0 + 0.8);
  ctx.quadraticCurveTo(mx + 1.2, my + 0.8, x1 + 1.2, y1 + 0.8);
  ctx.stroke();
}

/** "C-45 CLEAR / A.P." written fast on a door (the same hand as chapter 1's). */
function paintDoorChalk(ctx, w, h, n, seed) {
  const rnd = chalkLines(ctx, w, h, [
    { str: `C-${n} CLEAR`, x: -2, y: -17, size: 30 },
    { str: 'A.P.', x: 38, y: 22, size: 27 },
  ], seed);
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.strokeStyle = chalkColor(0.95);
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-w * 0.4, 2 + rnd() * 2);
  ctx.quadraticCurveTo(0, 5 + rnd() * 3, w * 0.36, 1 + rnd() * 2);
  ctx.stroke();
  ctx.restore();
  chalkHoles(ctx, w, h, rnd, 900);
}

/** The sealed door: big, hurried capitals, underlined twice. */
function paintSealedChalk(ctx, w, h) {
  const rnd = chalkLines(ctx, w, h, [
    { str: 'FLOODED.', x: -6, y: -92, size: 64 },
    { str: 'DO NOT OPEN.', x: 4, y: -10, size: 56 },
    { str: 'A.P.', x: 96, y: 78, size: 46 },
  ], 4101);
  ctx.save();
  ctx.translate(w / 2, h / 2);
  chalkStroke(ctx, rnd, -150, 30, 158, 24, 5);
  chalkStroke(ctx, rnd, -140, 40, 150, 37, 3.5);
  ctx.restore();
  chalkHoles(ctx, w, h, rnd, 2600);
}

/** Thirty-one tally marks in five-bar gates, then "C DECK CLEAR, A.P." */
function paintTally(ctx, w, h) {
  ctx.clearRect(0, 0, w, h);
  const rnd = mulberry32(4202);
  const top = 26;
  const markH = 66;
  const rowGap = 92;
  let count = 0;
  // white chalk on a cream wall: a dark, grimy edge under every stroke keeps it readable in the red light
  ctx.save();
  ctx.shadowColor = 'rgba(60,48,36,0.95)';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetX = 2;
  ctx.shadowOffsetY = 2;
  const gates = [];
  for (let g = 0; g < 7; g++) gates.push(g < 6 ? 5 : 1);
  gates.forEach((n, g) => {
    const row = g < 4 ? 0 : 1;
    const col = g < 4 ? g : g - 4;
    const gx = 26 + col * 98 + (row ? 16 : 0);
    const gy = top + row * rowGap + (rnd() - 0.5) * 6;
    const xs = [];
    for (let i = 0; i < Math.min(n, 4); i++) {
      const x = gx + i * 17 + (rnd() - 0.5) * 3;
      xs.push(x);
      chalkStroke(ctx, rnd, x, gy + (rnd() - 0.5) * 4, x + (rnd() - 0.5) * 6, gy + markH + (rnd() - 0.5) * 5, 5.5);
      count++;
    }
    if (n === 5) {
      chalkStroke(ctx, rnd, gx - 10, gy + markH - 8, xs[3] + 12, gy + 10, 5.5);
      count++;
    }
  });
  // count === 31
  ctx.save();
  ctx.translate(w / 2, h - 52);
  ctx.rotate(-0.025);
  let size = 40;
  for (let i = 0; i < 20; i++) {
    ctx.font = `bold ${size}px ${CHALK_FONT}`;
    if (ctx.measureText('C DECK CLEAR, A.P.').width <= w * 0.9) break;
    size *= 0.93;
  }
  for (const [dx, dy, a] of [[0, 0, 1], [1.3, 0.9, 0.75]]) { // prettier-ignore
    text(ctx, 'C DECK CLEAR, A.P.', dx, dy, { size, font: CHALK_FONT, color: chalkColor(a) });
  }
  ctx.restore();
  ctx.restore();
  chalkHoles(ctx, w, h, rnd, 1400);
  return count;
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

/** One fire-door leaf (0.765 x 2.03 m): painted steel, a wired-glass vision panel, a kick plate, the stencil. */
function paintFireLeaf(ctx, w, h) {
  const my = (m) => h - (m / 2.03) * h;
  const mx = (m) => (m / 0.765) * w;
  const g = ctx.createLinearGradient(0, 0, w, 0);
  g.addColorStop(0, '#6c7468');
  g.addColorStop(1, '#5e675c');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  paintBlotches(ctx, w, h, { seed: 4301, count: 18, color: 'rgba(40,44,38,1)', alpha: 0.12, minR: 0.1, maxR: 0.4 });
  // pressed panel lines
  ctx.strokeStyle = 'rgba(25,28,24,0.55)';
  ctx.lineWidth = 2;
  ctx.strokeRect(mx(0.08), my(1.9), mx(0.605), my(0.3) - my(1.9));
  ctx.strokeStyle = 'rgba(200,210,196,0.25)';
  ctx.strokeRect(mx(0.08) + 2, my(1.9) + 2, mx(0.605), my(0.3) - my(1.9));
  // vision panel: dark wired glass in a steel bead
  const gx = mx(0.2);
  const gw = mx(0.365);
  const gy = my(1.78);
  const gh = my(1.34) - gy;
  ctx.fillStyle = '#2a2e2c';
  ctx.fillRect(gx - 4, gy - 4, gw + 8, gh + 8);
  const gg = ctx.createLinearGradient(gx, gy, gx + gw, gy + gh);
  gg.addColorStop(0, '#26302f');
  gg.addColorStop(0.45, '#3c4a48');
  gg.addColorStop(1, '#151a1a');
  ctx.fillStyle = gg;
  ctx.fillRect(gx, gy, gw, gh);
  ctx.strokeStyle = 'rgba(150,160,150,0.45)';
  ctx.lineWidth = 1;
  for (let i = -gh; i < gw + gh; i += 9) {
    ctx.beginPath();
    ctx.moveTo(gx + i, gy);
    ctx.lineTo(gx + i + gh, gy + gh);
    ctx.moveTo(gx + i + gh, gy);
    ctx.lineTo(gx + i, gy + gh);
    ctx.stroke();
  }
  // stencil
  text(ctx, 'FIRE', w / 2, my(1.05), { size: 22, font: 'Impact, "Arial Black", sans-serif', weight: 'normal', color: 'rgba(214,206,170,0.85)', spacing: 3 });
  text(ctx, 'DOOR', w / 2, my(0.92), { size: 22, font: 'Impact, "Arial Black", sans-serif', weight: 'normal', color: 'rgba(214,206,170,0.85)', spacing: 3 });
  // kick plate
  const kg = ctx.createLinearGradient(0, my(0.22), 0, h);
  kg.addColorStop(0, '#9a9a92');
  kg.addColorStop(1, '#5a5a54');
  ctx.fillStyle = kg;
  ctx.fillRect(mx(0.03), my(0.22), w - mx(0.06), my(0.02) - my(0.22));
  // scuffs and rust at the foot
  paintStreaks(ctx, w, h, { seed: 4302, count: 26, color: '#4a2a14', alpha: 0.18, direction: 'y', minLen: 0.04, maxLen: 0.16 });
  ctx.strokeStyle = 'rgba(10,10,8,0.7)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, w - 2, h - 2);
}

function paintTransom(ctx, w, h) {
  ctx.fillStyle = '#7a1c14';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#e8dcc0';
  ctx.fillRect(6, 6, w - 12, h - 12);
  text(ctx, 'FIRE DOOR', w / 2, h * 0.36, { size: 34, font: 'Impact, "Arial Black", sans-serif', weight: 'normal', color: '#7a1c14', spacing: 4 });
  text(ctx, 'KEEP CLOSED', w / 2, h * 0.72, { size: 22, color: '#2a2018', spacing: 3 });
  paintBlotches(ctx, w, h, { seed: 4401, count: 8, color: 'rgba(90,70,40,1)', alpha: 0.14 });
}

function paintStairSign(ctx, w, h) {
  ctx.fillStyle = '#2a2420';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#efe7d4';
  ctx.fillRect(5, 5, w - 10, h - 10);
  ctx.strokeStyle = '#7a1c14';
  ctx.lineWidth = 3;
  ctx.strokeRect(11, 11, w - 22, h - 22);
  text(ctx, 'AFT STAIRS', w * 0.4, h * 0.38, { size: 32, color: '#1c1612', spacing: 3 });
  text(ctx, 'B DECK  .  BOAT DECK', w * 0.4, h * 0.72, { size: 17, color: '#3a2a1a', spacing: 1 });
  // arrow pointing left (toward the stern on the starboard wall)
  ctx.fillStyle = '#7a1c14';
  const ax = w * 0.9;
  const ay = h / 2;
  ctx.beginPath();
  ctx.moveTo(ax, ay - 9);
  ctx.lineTo(ax - 28, ay - 9);
  ctx.lineTo(ax - 28, ay - 22);
  ctx.lineTo(ax - 54, ay);
  ctx.lineTo(ax - 28, ay + 22);
  ctx.lineTo(ax - 28, ay + 9);
  ctx.lineTo(ax, ay + 9);
  ctx.closePath();
  ctx.fill();
  paintBlotches(ctx, w, h, { seed: 4402, count: 8, color: 'rgba(90,70,40,1)', alpha: 0.12 });
}

/** A rust run: a dark stain at the top that bleeds into thin streaks downward. (a) */
function paintRust(ctx, w, h, seed) {
  ctx.clearRect(0, 0, w, h);
  const rnd = mulberry32(seed);
  for (let i = 0; i < 40; i++) {
    const x = w * (0.3 + rnd() * 0.4);
    const len = h * (0.3 + rnd() * 0.65);
    const g = ctx.createLinearGradient(0, 0, 0, len);
    const a = 0.6 + rnd() * 0.4;
    g.addColorStop(0, `rgba(58,36,22,${a})`);
    g.addColorStop(0.55, `rgba(72,46,28,${a * 0.85})`);
    g.addColorStop(1, 'rgba(72,46,28,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, 1 + rnd() * 4, len);
  }
  const g = ctx.createRadialGradient(w / 2, 6, 2, w / 2, 6, w * 0.3);
  g.addColorStop(0, 'rgba(48,30,18,0.95)');
  g.addColorStop(1, 'rgba(48,30,18,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h * 0.4);
}

function paintStain(ctx, w, h) {
  ctx.clearRect(0, 0, w, h);
  // tide lines where wet paint dried, and thin runs below them (drawn opaque enough for the alpha test)
  const rnd = mulberry32(4501);
  ctx.lineCap = 'round';
  for (let i = 0; i < 7; i++) {
    const cx = w * (0.5 + (rnd() - 0.5) * 0.2);
    const cy = h * (0.45 + (rnd() - 0.5) * 0.2);
    const rx = w * (0.18 + rnd() * 0.24);
    const ry = h * (0.14 + rnd() * 0.2);
    ctx.strokeStyle = `rgba(120,100,74,${0.55 + rnd() * 0.3})`;
    ctx.lineWidth = 1.5 + rnd() * 2;
    ctx.beginPath();
    for (let a = 0; a <= 40; a++) {
      const t = (a / 40) * Math.PI * 2;
      const wob = 1 + (rnd() - 0.5) * 0.12;
      const x = cx + Math.cos(t) * rx * wob;
      const y = cy + Math.sin(t) * ry * wob;
      if (a === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  for (let i = 0; i < 16; i++) {
    const x = w * (0.28 + rnd() * 0.44);
    const y = h * (0.5 + rnd() * 0.15);
    ctx.fillStyle = `rgba(110,92,68,${0.55 + rnd() * 0.3})`;
    ctx.fillRect(x, y, 1 + rnd() * 2, h * (0.08 + rnd() * 0.3));
  }
}

function paintScorch(ctx, w, h) {
  ctx.clearRect(0, 0, w, h);
  const rnd = mulberry32(4601);
  const g = ctx.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2);
  g.addColorStop(0, 'rgba(30,26,20,0.85)');
  g.addColorStop(0.45, 'rgba(70,60,40,0.55)');
  g.addColorStop(1, 'rgba(90,80,60,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // blistered paint: pale rings
  for (let i = 0; i < 26; i++) {
    const a = rnd() * Math.PI * 2;
    const d = rnd() * w * 0.36;
    const x = w / 2 + Math.cos(a) * d;
    const y = h / 2 + Math.sin(a) * d;
    ctx.strokeStyle = `rgba(230,224,200,${0.3 + rnd() * 0.4})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, y, 2 + rnd() * 6, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function swatch(ctx, w, h, base, seed, k = 0.12) {
  const rnd = mulberry32(seed);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 60; i++) {
    ctx.fillStyle = `rgba(${rnd() < 0.5 ? '0,0,0' : '255,255,255'},${rnd() * k})`;
    ctx.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 10, 2 + rnd() * 10);
  }
}

export function paintCorridorAtlas(ctx, W, H) {
  ctx.clearRect(0, 0, W, H);
  CABIN_NUMBERS.forEach((n, i) => {
    region(ctx, `plate${n}`, (w, h) => paintPlate(ctx, w, h, `C-${n}`));
    region(ctx, `chalk${n}`, (w, h) => paintDoorChalk(ctx, w, h, n, 5100 + i * 7));
  });
  region(ctx, 'sealed', (w, h) => paintSealedChalk(ctx, w, h));
  region(ctx, 'tally', (w, h) => paintTally(ctx, w, h));
  region(ctx, 'fireLeaf', (w, h) => paintFireLeaf(ctx, w, h));
  region(ctx, 'brass', (w, h) => {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#f2d27a');
    g.addColorStop(1, '#a07428');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
  region(ctx, 'steel', (w, h) => swatch(ctx, w, h, '#a8aca8', 4701));
  region(ctx, 'canvas', (w, h) => swatch(ctx, w, h, '#e2dccb', 4702, 0.08));
  region(ctx, 'white', (w, h) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
  });
  region(ctx, 'black', (w, h) => {
    ctx.fillStyle = '#0a0806';
    ctx.fillRect(0, 0, w, h);
  });
  region(ctx, 'rubber', (w, h) => swatch(ctx, w, h, '#26241f', 4703, 0.1));
  region(ctx, 'transom', (w, h) => paintTransom(ctx, w, h));
  region(ctx, 'stairSign', (w, h) => paintStairSign(ctx, w, h));
  region(ctx, 'rust', (w, h) => paintRust(ctx, w, h, 4801));
  region(ctx, 'stain', (w, h) => paintStain(ctx, w, h));
  region(ctx, 'wiredGlass', (w, h) => {
    ctx.fillStyle = '#22292a';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(150,160,150,0.4)';
    for (let i = -h; i < w + h; i += 10) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + h, h);
      ctx.moveTo(i + h, 0);
      ctx.lineTo(i, h);
      ctx.stroke();
    }
  });
  region(ctx, 'hoseCanvas', (w, h) => {
    swatch(ctx, w, h, '#d8cfb2', 4901, 0.06);
    ctx.strokeStyle = 'rgba(110,90,50,0.35)';
    for (let x = 0; x < w; x += 4) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(150,40,30,0.7)';
    ctx.fillRect(0, h * 0.42, w, h * 0.12);
  });
  region(ctx, 'reel', (w, h) => {
    ctx.fillStyle = '#8a1e14';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(30,8,4,0.7)';
    ctx.lineWidth = 3;
    for (let r = 14; r < w / 2; r += 12) {
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = '#c9a24a';
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 12, 0, Math.PI * 2);
    ctx.fill();
  });
  region(ctx, 'scorch', (w, h) => paintScorch(ctx, w, h));
}

// ------------------------------------------------------------------------------------------ steel

/** Grey-painted riveted steel with chips and rust runs. 512 px = 1 m (tiles). */
export function paintSteel(ctx, w, h) {
  const img = ctx.createImageData(w, h);
  const d = img.data;
  const rnd = mulberry32(4991);
  const cells = new Float32Array(64 * 64);
  for (let i = 0; i < cells.length; i++) cells[i] = rnd();
  const cell = (x, y) => cells[(((y % 64) + 64) % 64) * 64 + (((x % 64) + 64) % 64)];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const cx = (x / w) * 16;
      const cy = (y / h) * 16;
      const xi = Math.floor(cx);
      const yi = Math.floor(cy);
      const u = cx - xi;
      const v = cy - yi;
      const n = (cell(xi, yi) * (1 - u) + cell(xi + 1, yi) * u) * (1 - v) + (cell(xi, yi + 1) * (1 - u) + cell(xi + 1, yi + 1) * u) * v;
      const k = 0.9 + n * 0.12;
      const i = (y * w + x) * 4;
      d[i] = 132 * k;
      d[i + 1] = 138 * k;
      d[i + 2] = 136 * k;
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  // paint chips with rust in them
  for (let i = 0; i < 70; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    const r = 1 + rnd() * 4;
    ctx.fillStyle = `rgba(110,52,20,${0.4 + rnd() * 0.4})`;
    ctx.beginPath();
    ctx.ellipse(x, y, r * 1.4, r, rnd() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  // rust runs bleeding down (wrapping so the tile repeats)
  for (let i = 0; i < 26; i++) {
    const x = rnd() * w;
    const y0 = rnd() * h;
    const len = h * (0.1 + rnd() * 0.5);
    const a = 0.12 + rnd() * 0.3;
    for (const off of [0, -h]) {
      const g = ctx.createLinearGradient(0, y0 + off, 0, y0 + off + len);
      g.addColorStop(0, `rgba(100,44,16,${a})`);
      g.addColorStop(1, 'rgba(100,44,16,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x, y0 + off, 1 + rnd() * 3, len);
    }
  }
  paintStreaks(ctx, w, h, { seed: 4993, count: 120, color: '#2a2a28', alpha: 0.08, direction: 'y', minLen: 0.05, maxLen: 0.3 });
  paintBlotches(ctx, w, h, { seed: 4994, count: 14, color: 'rgba(60,50,40,1)', alpha: 0.1, minR: 0.08, maxR: 0.3 });
}
