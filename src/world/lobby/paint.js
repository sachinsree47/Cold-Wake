// Canvas painters for the Part 3 lift lobby set (world/lobby). Every function has the makeCanvasTexture signature
// (ctx, w, h). The tiling surfaces (wainscot, wallpaper, ceiling boards, carpet, the runner used as the floor's
// border, cloth, metal, paint, mahogany) are the cabin's own painters, shared through the cabin's cache keys; the
// shaft's steel is the corridor's. This file adds the lobby atlas and one tiling texture:
//   paintLobbyAtlas   1024 x 1024 sheet: the brass B DECK plate, the fire-axe case's IN CASE OF FIRE / BREAK GLASS
//                     header, the GRAND STAIRCASE board, the call-button plate, the floor indicator dial (A B C D), the
//                     wall clock stopped at 11:52, the framed B deck plan, a BOAT STATIONS notice, a small seascape,
//                     the staircase hall's glow seen through the glass, a soft spill of that glow, and decals with
//                     transparent surroundings (a): the openwork frieze of the lift car, a palm frond, a ceiling water
//                     stain, A.P.'s chalk on the staircase doors (WATER BEYOND. DO NOT OPEN. A.P.), the stencilled
//                     deck letters and DANGER LIFT WELL in the well, a wet seep. Plus flat swatches.
//   paintRust         128 x 128 tiling: steel eaten through with rust (the rotten rungs of the well's ladder)
// Everything is seeded, so the set looks the same on every run. Only ever executed in the browser.

import { mulberry32 } from '../../core/mathx.js';
import { paintStreaks, paintBlotches } from '../../core/textures.js';

/** Pixel rectangles [x, y, w, h] in the 1024 x 1024 lobby atlas. (a) = decal with transparent surroundings. */
export const LATLAS = {
  size: 1024,
  bDeck: [0, 0, 256, 96],
  fireSign: [256, 0, 320, 128], // IN CASE OF FIRE / BREAK GLASS
  liftWell: [576, 0, 256, 64], // DANGER  LIFT WELL (stencil on the shaft walls)
  brass: [576, 64, 64, 64],
  iron: [640, 64, 64, 64],
  black: [704, 64, 64, 64],
  white: [768, 64, 64, 64],
  clock: [832, 0, 192, 192],
  staircase: [0, 128, 512, 96],
  callPlate: [512, 128, 64, 128],
  soil: [576, 128, 64, 64],
  dial: [640, 192, 192, 112],
  deckPlan: [0, 320, 384, 256],
  hallGlow: [384, 320, 256, 320],
  frieze: [640, 320, 384, 96], // (a)
  notice: [640, 416, 192, 240],
  painting: [832, 416, 192, 128],
  spill: [832, 544, 128, 128],
  frond: [0, 656, 384, 256], // (a)
  stain: [384, 656, 256, 256], // (a)
  chalk: [640, 672, 384, 192], // (a) WATER BEYOND. / DO NOT OPEN. A.P. across both leaves of the exit
  deckA: [0, 912, 128, 112], // (a) stencilled deck letters in the well, beside each landing
  deckB: [128, 912, 128, 112], // (a)
  deckC: [256, 912, 128, 112], // (a)
  seep: [384, 912, 256, 112], // (a) a wet stain running down from a seam
};

/** The dial's pivot and scale inside its region (pixels), shared with the needle builder. */
export const DIAL_PX = { cx: 96, cy: 100, r: 86, letterR: 64, angles: { A: -60, B: -20, C: 20, D: 60 } };

/** UV rectangle [u0, v0, u1, v1] of a lobby atlas region (canvas textures are flipped, so v runs upward). */
export function latlasRect(name, inset = 1) {
  const [x, y, w, h] = LATLAS[name];
  const S = LATLAS.size;
  return [(x + inset) / S, 1 - (y + h - inset) / S, (x + w - inset) / S, 1 - (y + inset) / S];
}

function region(ctx, name, fn) {
  const [x, y, w, h] = LATLAS[name];
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.translate(x, y);
  fn(w, h);
  ctx.restore();
}

function text(ctx, str, x, y, { size = 20, font = 'Georgia, "Times New Roman", serif', weight = 'bold', color = '#222', align = 'center', spacing = 0, maxW = 0 } = {}) {
  ctx.save();
  let s = size;
  const measure = () => {
    ctx.font = `${weight} ${s}px ${font}`;
    const chars = [...str];
    return chars.reduce((a, c) => a + ctx.measureText(c).width + spacing, 0) - spacing;
  };
  if (maxW) for (let i = 0; i < 24 && measure() > maxW; i++) s *= 0.94;
  ctx.font = `${weight} ${s}px ${font}`;
  ctx.fillStyle = color;
  ctx.textBaseline = 'middle';
  if (spacing) {
    const chars = [...str];
    const widths = chars.map((c) => ctx.measureText(c).width + spacing);
    const total = widths.reduce((a, b) => a + b, 0) - spacing;
    let cx = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
    ctx.textAlign = 'left';
    chars.forEach((c, i) => {
      ctx.fillText(c, cx, y);
      cx += widths[i];
    });
  } else {
    ctx.textAlign = align;
    ctx.fillText(str, x, y);
  }
  ctx.restore();
}

/** Engraved letters on brass: a dark cut with a light lower lip. */
function engraved(ctx, str, x, y, o) {
  text(ctx, str, x + 1, y + 1.5, { ...o, color: 'rgba(255,240,190,0.55)' });
  text(ctx, str, x, y, { ...o, color: o.color || '#24160a' });
}

function brassField(ctx, w, h, seed = 1) {
  const g = ctx.createLinearGradient(0, 0, w * 0.3, h);
  g.addColorStop(0, '#f3d683');
  g.addColorStop(0.45, '#c99b3e');
  g.addColorStop(1, '#8a5f1c');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  paintStreaks(ctx, w, h, { seed, count: 60, color: '#fff3c8', alpha: 0.12, direction: 'x', minLen: 0.3, maxLen: 1 });
  paintBlotches(ctx, w, h, { seed: seed + 1, count: 6, color: 'rgba(70,40,10,1)', alpha: 0.18, minR: 0.1, maxR: 0.35 });
}

function screw(ctx, x, y, r = 4) {
  const g = ctx.createRadialGradient(x - 1, y - 1, 0.5, x, y, r);
  g.addColorStop(0, '#f8e8b0');
  g.addColorStop(1, '#5a3a10');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(40,24,6,0.9)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(x - r * 0.7, y + r * 0.2);
  ctx.lineTo(x + r * 0.7, y - r * 0.2);
  ctx.stroke();
}

function plate(ctx, w, h, seed) {
  brassField(ctx, w, h, seed);
  ctx.strokeStyle = 'rgba(60,36,8,0.9)';
  ctx.lineWidth = 3;
  ctx.strokeRect(4, 4, w - 8, h - 8);
  ctx.strokeStyle = 'rgba(255,236,170,0.5)';
  ctx.lineWidth = 1;
  ctx.strokeRect(7, 7, w - 14, h - 14);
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

// ------------------------------------------------------------------------------------------ plates and signs

function paintBDeck(ctx, w, h) {
  plate(ctx, w, h, 6101);
  engraved(ctx, 'B DECK', w / 2, h / 2 + 3, { size: 52, spacing: 6, maxW: w - 40 });
  for (const [x, y] of [[16, 16], [w - 16, 16], [16, h - 16], [w - 16, h - 16]]) screw(ctx, x, y); // prettier-ignore
}

/** The fire-axe case's header: white letters on signal red, the period's plain sans capitals. */
function paintFireSign(ctx, w, h) {
  ctx.fillStyle = '#b3160f';
  ctx.fillRect(0, 0, w, h);
  paintBlotches(ctx, w, h, { seed: 6102, count: 12, color: 'rgba(40,0,0,1)', alpha: 0.18 });
  ctx.strokeStyle = '#f4ece0';
  ctx.lineWidth = 4;
  ctx.strokeRect(9, 9, w - 18, h - 18);
  const font = 'Arial, Helvetica, sans-serif';
  text(ctx, 'IN CASE OF FIRE', w / 2, h * 0.34, { size: 34, font, color: '#f6efe4', spacing: 2, maxW: w - 44 });
  text(ctx, 'BREAK GLASS', w / 2, h * 0.7, { size: 42, font, color: '#f6efe4', spacing: 3, maxW: w - 44 });
}

/** DANGER - LIFT WELL, a stencil in white paint gone grey. */
function paintLiftWell(ctx, w, h) {
  ctx.clearRect(0, 0, w, h);
  const font = 'Arial Black, Arial, sans-serif';
  text(ctx, 'DANGER  LIFT WELL', w / 2, h / 2 + 2, { size: 30, font, color: 'rgba(226,222,210,0.85)', spacing: 3, maxW: w - 16 });
  stencilHoles(ctx, w, h, 6103, 500);
}

function stencilHoles(ctx, w, h, seed, n) {
  const rnd = mulberry32(seed);
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < n; i++) {
    ctx.globalAlpha = 0.3 + rnd() * 0.7;
    ctx.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 3, 1 + rnd() * 2);
  }
  ctx.restore();
}

/** A big stencilled deck letter (the well's landing marks). */
function paintDeckLetter(ctx, w, h, letter, seed) {
  ctx.clearRect(0, 0, w, h);
  text(ctx, letter, w / 2, h / 2 + 4, { size: 96, font: 'Arial Black, Arial, sans-serif', color: 'rgba(232,226,208,0.9)' });
  stencilHoles(ctx, w, h, seed, 260);
}

/** A wet stain down a wall from a seam: dark at the top, in runs. */
function paintSeep(ctx, w, h) {
  ctx.clearRect(0, 0, w, h);
  const rnd = mulberry32(6104);
  for (let i = 0; i < 26; i++) {
    const x = w * (0.1 + rnd() * 0.8);
    const len = h * (0.35 + rnd() * 0.65);
    const g = ctx.createLinearGradient(0, 0, 0, len);
    g.addColorStop(0, 'rgba(10,8,6,0.75)');
    g.addColorStop(1, 'rgba(10,8,6,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, 3 + rnd() * 9, len);
  }
}

// ------------------------------------------------------------------------------------------ the steward's chalk
// The same hand as A.P.'s chalk in the corridor set (world/corridor/paint.js): big hurried capitals in a print hand,
// each stroke twice a hair apart, holes knocked out where the chalk skipped.

const CHALK_FONT = '"Segoe Print", "Bradley Hand", "Comic Sans MS", "Chalkboard SE", cursive';
const chalkColor = (a) => `rgba(246,243,232,${a})`;

function chalkLines(ctx, w, h, lines, seed) {
  const rnd = mulberry32(seed);
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.rotate((rnd() - 0.5) * 0.07);
  const sized = lines.map((L) => {
    let size = L.size;
    for (let i = 0; i < 20; i++) {
      ctx.font = `bold ${size}px ${CHALK_FONT}`;
      if (ctx.measureText(L.str).width + Math.abs(L.x) * 2 <= w * 0.92) break;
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

function chalkStroke(ctx, rnd, x0, y0, x1, y1, width = 4) {
  const mx = (x0 + x1) / 2 + (rnd() - 0.5) * 3;
  const my = (y0 + y1) / 2 + (rnd() - 0.5) * 3;
  ctx.lineCap = 'round';
  for (const [d, a, k] of [[0, 0.95, 1], [1.2, 0.55, 0.6]]) { // prettier-ignore
    ctx.strokeStyle = chalkColor(a);
    ctx.lineWidth = width * k;
    ctx.beginPath();
    ctx.moveTo(x0 + d, y0 + d * 0.7);
    ctx.quadraticCurveTo(mx + d, my + d * 0.7, x1 + d, y1 + d * 0.7);
    ctx.stroke();
  }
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

/** Across both leaves of the staircase doors: "WATER BEYOND." and under it "DO NOT OPEN. A.P.", underlined. */
function paintExitChalk(ctx, w, h) {
  const rnd = chalkLines(ctx, w, h, [
    { str: 'WATER BEYOND.', x: -4, y: -46, size: 58 },
    { str: 'DO NOT OPEN.', x: -22, y: 24, size: 44 },
    { str: 'A.P.', x: 122, y: 70, size: 38 },
  ], 4111); // prettier-ignore
  ctx.save();
  ctx.translate(w / 2, h / 2);
  chalkStroke(ctx, rnd, -170, -10, 168, -16, 5);
  chalkStroke(ctx, rnd, -150, 52, 70, 50, 3.5);
  ctx.restore();
  chalkHoles(ctx, w, h, rnd, 2200);
}

function paintStaircase(ctx, w, h) {
  ctx.fillStyle = '#1c1410';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#efe4c8';
  ctx.fillRect(6, 6, w - 12, h - 12);
  ctx.strokeStyle = '#8a6a2a';
  ctx.lineWidth = 3;
  ctx.strokeRect(13, 13, w - 26, h - 26);
  text(ctx, 'GRAND STAIRCASE', w / 2 - 18, h * 0.42, { size: 40, color: '#1a120c', spacing: 4, maxW: w - 120 });
  text(ctx, 'A DECK  .  PROMENADE  .  BOAT DECK', w / 2 - 18, h * 0.76, { size: 15, color: '#5a3a1a', spacing: 2, maxW: w - 130 });
  // an arrow straight ahead (up)
  ctx.fillStyle = '#7a1c14';
  const ax = w - 46;
  const ay = h / 2;
  ctx.beginPath();
  ctx.moveTo(ax, ay - 30);
  ctx.lineTo(ax + 20, ay - 6);
  ctx.lineTo(ax + 8, ay - 6);
  ctx.lineTo(ax + 8, ay + 28);
  ctx.lineTo(ax - 8, ay + 28);
  ctx.lineTo(ax - 8, ay - 6);
  ctx.lineTo(ax - 20, ay - 6);
  ctx.closePath();
  ctx.fill();
  paintBlotches(ctx, w, h, { seed: 6104, count: 10, color: 'rgba(90,70,40,1)', alpha: 0.12 });
}

function paintCallPlate(ctx, w, h) {
  plate(ctx, w, h, 6105);
  engraved(ctx, 'LIFT', w / 2, 22, { size: 18, spacing: 2 });
  // the bezel the button sits in
  const g = ctx.createRadialGradient(w / 2, h * 0.58, 4, w / 2, h * 0.58, 22);
  g.addColorStop(0, '#2a1c0c');
  g.addColorStop(0.7, '#6a4a1a');
  g.addColorStop(1, '#e8c878');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(w / 2, h * 0.58, 22, 0, Math.PI * 2);
  ctx.fill();
  engraved(ctx, 'PRESS', w / 2, h - 18, { size: 11 });
  screw(ctx, w / 2, 8, 3);
  screw(ctx, w / 2, h - 6, 3);
}

function paintDial(ctx, w, h) {
  const { cx, cy, r, letterR, angles } = DIAL_PX;
  ctx.fillStyle = '#20160c';
  ctx.fillRect(0, 0, w, h);
  // brass rim, enamel face (a half disc)
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r + 6, Math.PI, 0);
  ctx.closePath();
  const rim = ctx.createLinearGradient(0, 0, w, h);
  rim.addColorStop(0, '#f0d27a');
  rim.addColorStop(1, '#7a5418');
  ctx.fillStyle = rim;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, r - 2, Math.PI, 0);
  ctx.closePath();
  const face = ctx.createRadialGradient(cx, cy - 20, 10, cx, cy, r);
  face.addColorStop(0, '#f6efdc');
  face.addColorStop(1, '#d8ccb0');
  ctx.fillStyle = face;
  ctx.fill();
  ctx.restore();
  // tick marks and the deck letters
  ctx.strokeStyle = '#2a1a0a';
  for (let a = -70; a <= 70; a += 10) {
    const t = (a * Math.PI) / 180;
    const major = Object.values(angles).includes(a);
    ctx.lineWidth = major ? 2.5 : 1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.sin(t) * (r - 4), cy - Math.cos(t) * (r - 4));
    ctx.lineTo(cx + Math.sin(t) * (r - (major ? 16 : 10)), cy - Math.cos(t) * (r - (major ? 16 : 10)));
    ctx.stroke();
  }
  for (const [name, a] of Object.entries(angles)) {
    const t = (a * Math.PI) / 180;
    text(ctx, name, cx + Math.sin(t) * letterR, cy - Math.cos(t) * letterR + 2, { size: name === 'B' ? 26 : 22, color: name === 'B' ? '#8a1a10' : '#1c120a' });
  }
  // hub
  ctx.fillStyle = '#3a2a14';
  ctx.beginPath();
  ctx.arc(cx, cy, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#c9a24a';
  ctx.fillRect(cx - r - 6, cy + 1, (r + 6) * 2, 4);
}

function paintClock(ctx, w, h) {
  const cx = w / 2;
  const cy = h / 2;
  const R = w / 2 - 2;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#2a1a10';
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fill();
  const face = ctx.createRadialGradient(cx - 10, cy - 14, 10, cx, cy, R);
  face.addColorStop(0, '#f8f2e2');
  face.addColorStop(1, '#d6c9a8');
  ctx.fillStyle = face;
  ctx.beginPath();
  ctx.arc(cx, cy, R - 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1a120a';
  for (let i = 0; i < 60; i++) {
    const t = (i / 60) * Math.PI * 2;
    const major = i % 5 === 0;
    ctx.lineWidth = major ? 3 : 1;
    const r0 = R - 14;
    const r1 = R - (major ? 26 : 19);
    ctx.beginPath();
    ctx.moveTo(cx + Math.sin(t) * r0, cy - Math.cos(t) * r0);
    ctx.lineTo(cx + Math.sin(t) * r1, cy - Math.cos(t) * r1);
    ctx.stroke();
  }
  const roman = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  roman.forEach((s, i) => {
    const t = (i / 12) * Math.PI * 2;
    text(ctx, s, cx + Math.sin(t) * (R - 40), cy - Math.cos(t) * (R - 40), { size: 15, color: '#1a120a' });
  });
  text(ctx, 'MERIDIAN', cx, cy + 30, { size: 10, color: '#4a3a2a', spacing: 2 });
  // stopped at 11:52 (the moment of the impact)
  const hand = (turns, len, width) => {
    const t = turns * Math.PI * 2;
    ctx.strokeStyle = '#120c06';
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - Math.sin(t) * len * 0.18, cy + Math.cos(t) * len * 0.18);
    ctx.lineTo(cx + Math.sin(t) * len, cy - Math.cos(t) * len);
    ctx.stroke();
  };
  hand((11 + 52 / 60) / 12, R * 0.48, 6);
  hand(52 / 60, R * 0.72, 4);
  ctx.fillStyle = '#120c06';
  ctx.beginPath();
  ctx.arc(cx, cy, 6, 0, Math.PI * 2);
  ctx.fill();
  // a crack across the glass
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(cx + R * 0.55, cy - R * 0.62);
  ctx.lineTo(cx + R * 0.2, cy - R * 0.18);
  ctx.lineTo(cx + R * 0.28, cy + R * 0.05);
  ctx.lineTo(cx - R * 0.3, cy + R * 0.5);
  ctx.stroke();
}

function paintDeckPlan(ctx, w, h) {
  ctx.fillStyle = '#ece2c6';
  ctx.fillRect(0, 0, w, h);
  paintBlotches(ctx, w, h, { seed: 6201, count: 12, color: 'rgba(150,120,70,1)', alpha: 0.12, minR: 0.1, maxR: 0.4 });
  ctx.strokeStyle = '#2a2018';
  ctx.lineWidth = 2;
  ctx.strokeRect(8, 8, w - 16, h - 16);
  text(ctx, 'S.S. MERIDIAN', w / 2, 30, { size: 24, color: '#1a1410', spacing: 3 });
  text(ctx, 'B DECK  .  FIRST CLASS', w / 2, 54, { size: 14, color: '#4a3020', spacing: 2 });
  // the hull outline (bow to the right) and a grid of cabins
  const x0 = 26;
  const x1 = w - 26;
  const yc = 150;
  const hh = 62;
  ctx.beginPath();
  ctx.moveTo(x0, yc - hh);
  ctx.lineTo(x1 - 60, yc - hh);
  ctx.quadraticCurveTo(x1, yc - hh * 0.6, x1 + 4, yc);
  ctx.quadraticCurveTo(x1, yc + hh * 0.6, x1 - 60, yc + hh);
  ctx.lineTo(x0, yc + hh);
  ctx.closePath();
  ctx.fillStyle = '#e2d4b0';
  ctx.fill();
  ctx.stroke();
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(40,30,20,0.7)';
  for (let x = x0 + 14; x < x1 - 70; x += 18) {
    ctx.strokeRect(x, yc - hh + 6, 16, 22);
    ctx.strokeRect(x, yc + hh - 28, 16, 22);
  }
  ctx.fillStyle = '#c8b48a';
  ctx.fillRect(x0 + 6, yc - 10, x1 - x0 - 70, 20); // the corridor
  // the grand staircase and this lobby
  ctx.strokeStyle = '#2a2018';
  ctx.strokeRect(w * 0.55, yc - 26, 40, 52);
  ctx.strokeRect(w * 0.3, yc - 24, 46, 48);
  ctx.fillStyle = '#b02418';
  ctx.beginPath();
  ctx.arc(w * 0.3 + 23, yc, 7, 0, Math.PI * 2);
  ctx.fill();
  text(ctx, 'YOU ARE HERE', w * 0.3 + 23, yc + 40, { size: 12, color: '#b02418' });
  text(ctx, 'GRAND STAIRCASE', w * 0.55 + 20, yc - 36, { size: 10, color: '#2a2018' });
  text(ctx, 'IN EMERGENCY USE THE STAIRS. DO NOT USE THE LIFT.', w / 2, h - 26, { size: 11, color: '#4a2a18', maxW: w - 40 });
  paintStreaks(ctx, w, h, { seed: 6202, count: 30, color: '#6a5030', alpha: 0.06, direction: 'y', minLen: 0.1, maxLen: 0.5 });
}

function paintNotice(ctx, w, h) {
  ctx.fillStyle = '#efe6cc';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#7a1c14';
  ctx.fillRect(0, 0, w, 42);
  text(ctx, 'BOAT STATIONS', w / 2, 22, { size: 22, color: '#f4ead2', spacing: 2, maxW: w - 16 });
  const rnd = mulberry32(6301);
  ctx.fillStyle = 'rgba(30,24,18,0.75)';
  for (let y = 58; y < h - 20; y += 11) {
    if (rnd() < 0.15) {
      y += 6;
      continue;
    }
    const len = (w - 30) * (0.55 + rnd() * 0.45);
    ctx.fillRect(14, y, len, 3);
  }
  text(ctx, 'PASSENGERS OF B DECK ASSEMBLE ON THE PROMENADE', w / 2, h - 12, { size: 8, color: '#2a1a10', maxW: w - 16 });
  paintBlotches(ctx, w, h, { seed: 6302, count: 8, color: 'rgba(120,90,50,1)', alpha: 0.12 });
}

function paintPainting(ctx, w, h) {
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#2c3a48');
  sky.addColorStop(0.55, '#8a7c62');
  sky.addColorStop(0.6, '#3a4a50');
  sky.addColorStop(1, '#16222a');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  // a liner on the horizon with three funnels
  ctx.fillStyle = '#141414';
  ctx.fillRect(w * 0.32, h * 0.5, w * 0.38, h * 0.08);
  ctx.fillStyle = '#e8e2d0';
  ctx.fillRect(w * 0.38, h * 0.45, w * 0.26, h * 0.05);
  ctx.fillStyle = '#9c2f2a';
  for (let i = 0; i < 3; i++) ctx.fillRect(w * (0.42 + i * 0.07), h * 0.33, w * 0.035, h * 0.12);
  paintStreaks(ctx, w, h, { seed: 6401, count: 80, color: '#c8d0d0', alpha: 0.12, direction: 'x', minLen: 0.05, maxLen: 0.3 });
}

function paintHallGlow(ctx, w, h) {
  // the staircase hall beyond the doors: warm dark with the chandelier's light high up, a banister below
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#5a3a14');
  g.addColorStop(0.45, '#3a2410');
  g.addColorStop(1, '#120a04');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const c = ctx.createRadialGradient(w * 0.5, h * 0.12, 4, w * 0.5, h * 0.18, w * 0.75);
  c.addColorStop(0, 'rgba(255,236,170,1)');
  c.addColorStop(0.18, 'rgba(255,196,96,0.85)');
  c.addColorStop(0.55, 'rgba(160,96,30,0.35)');
  c.addColorStop(1, 'rgba(60,30,8,0)');
  ctx.fillStyle = c;
  ctx.fillRect(0, 0, w, h);
  // chandelier drops
  const rnd = mulberry32(6501);
  for (let i = 0; i < 22; i++) {
    const x = w * (0.3 + rnd() * 0.4);
    const y = h * (0.06 + rnd() * 0.16);
    ctx.fillStyle = `rgba(255,248,220,${0.5 + rnd() * 0.5})`;
    ctx.fillRect(x, y, 2, 3 + rnd() * 5);
  }
  // the first steps and the banister in silhouette
  ctx.fillStyle = 'rgba(14,8,4,0.85)';
  for (let i = 0; i < 6; i++) ctx.fillRect(0, h * (0.78 - i * 0.045), w, h * 0.012);
  ctx.fillRect(0, h * 0.5, w * 0.08, h * 0.5);
  ctx.fillRect(w * 0.92, h * 0.5, w * 0.08, h * 0.5);
  ctx.fillStyle = 'rgba(20,12,6,0.9)';
  for (let x = w * 0.02; x < w * 0.16; x += 8) ctx.fillRect(x, h * 0.56, 3, h * 0.25);
  for (let x = w * 0.84; x < w; x += 8) ctx.fillRect(x, h * 0.56, 3, h * 0.25);
  // WATER BEYOND (28 Nov 2026: the owner walked in through these doors and found the hall dry). The sea is pouring
  // down the stairs in broken white sheets, and the hall floor is under it: the lowest steps go into dark water that
  // carries the chandelier's light in long shaken streaks. (The bottom of this picture is also under the vestibule's
  // own water, which is real geometry at the flood's level.)
  for (let i = 0; i < 70; i++) {
    const x = w * (0.18 + rnd() * 0.64);
    const y0 = h * (0.5 + rnd() * 0.22);
    const len = h * (0.05 + rnd() * 0.14);
    ctx.fillStyle = `rgba(230,220,190,${0.12 + rnd() * 0.3})`;
    ctx.fillRect(x, y0, 1 + rnd() * 2.5, len);
  }
  const wy = h * 0.8;
  const wg = ctx.createLinearGradient(0, wy, 0, h);
  wg.addColorStop(0, 'rgba(26,22,14,1)');
  wg.addColorStop(1, 'rgba(6,5,3,1)');
  ctx.fillStyle = wg;
  ctx.fillRect(0, wy, w, h - wy);
  for (let i = 0; i < 46; i++) {
    const y = wy + (h - wy) * rnd() ** 0.7;
    const x = w * (0.5 + (rnd() - 0.5) * 0.5 * (1 - (y - wy) / (h - wy) * 0.4));
    ctx.fillStyle = `rgba(255,${190 + Math.floor(rnd() * 50)},110,${0.15 + rnd() * 0.35})`;
    ctx.fillRect(x, y, 6 + rnd() * 26, 1.5);
  }
  // foam where the falls come down on it
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = `rgba(220,210,185,${0.1 + rnd() * 0.25})`;
    ctx.fillRect(w * (0.22 + rnd() * 0.56), wy + rnd() * 6 - 2, 4 + rnd() * 18, 2 + rnd() * 2);
  }
}

function paintSpill(ctx, w, h) {
  const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  g.addColorStop(0, 'rgba(255,200,110,1)');
  g.addColorStop(0.5, 'rgba(180,110,40,0.45)');
  g.addColorStop(1, 'rgba(0,0,0,1)');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

// ------------------------------------------------------------------------------------------ decals (a)

function paintFrieze(ctx, w, h) {
  ctx.clearRect(0, 0, w, h);
  ctx.strokeStyle = '#e8c06a';
  ctx.lineCap = 'round';
  // top and bottom bands
  ctx.fillStyle = '#e8c06a';
  ctx.fillRect(0, 0, w, 10);
  ctx.fillRect(0, h - 10, w, 10);
  // a running scroll: S curves between rings
  const n = 6;
  const cell = w / n;
  ctx.lineWidth = 6;
  for (let i = 0; i < n; i++) {
    const x = i * cell;
    ctx.beginPath();
    ctx.arc(x + cell * 0.5, h / 2, h * 0.24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x, h / 2);
    ctx.bezierCurveTo(x + cell * 0.12, 12, x + cell * 0.22, 12, x + cell * 0.28, h / 2);
    ctx.moveTo(x + cell * 0.72, h / 2);
    ctx.bezierCurveTo(x + cell * 0.78, h - 12, x + cell * 0.88, h - 12, x + cell, h / 2);
    ctx.stroke();
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(x + cell * 0.5, h / 2, h * 0.09, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 6;
  }
  // a darker edge so it reads against a lit wall
  ctx.globalCompositeOperation = 'source-atop';
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, 'rgba(255,240,190,0.35)');
  g.addColorStop(1, 'rgba(80,50,10,0.45)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'source-over';
}

function paintFrond(ctx, w, h) {
  ctx.clearRect(0, 0, w, h);
  const rnd = mulberry32(6601);
  // rib along the middle (left = stem end), pinnate leaflets either side
  const y0 = h / 2;
  ctx.strokeStyle = '#4a5a2a';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(4, y0);
  ctx.quadraticCurveTo(w * 0.5, y0 - 10, w - 6, y0 + 4);
  ctx.stroke();
  for (let i = 0; i < 30; i++) {
    const t = 0.08 + (i / 30) * 0.9;
    const x = 4 + t * (w - 10);
    const y = y0 - 10 * Math.sin(t * Math.PI) + 4 * t;
    const len = h * 0.46 * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.85) + 8;
    for (const s of [-1, 1]) {
      const ang = s * (0.9 + rnd() * 0.25);
      const ex = x + Math.cos(ang) * len * 0.5 + len * 0.25;
      const ey = y + Math.sin(ang) * len;
      const shade = 60 + Math.floor(rnd() * 50);
      ctx.fillStyle = `rgb(${shade - 20},${shade + 40},${Math.floor(shade * 0.5)})`;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo((x + ex) / 2 + 6, (y + ey) / 2 - s * 6, ex, ey);
      ctx.quadraticCurveTo((x + ex) / 2 - 2, (y + ey) / 2 + s * 4, x + 7, y);
      ctx.closePath();
      ctx.fill();
      // a brown dry tip on some
      if (rnd() < 0.3) {
        ctx.fillStyle = 'rgba(110,80,40,0.9)';
        ctx.beginPath();
        ctx.arc(ex, ey, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function paintStain(ctx, w, h) {
  ctx.clearRect(0, 0, w, h);
  const rnd = mulberry32(6701);
  for (let i = 0; i < 8; i++) {
    const cx = w * (0.5 + (rnd() - 0.5) * 0.15);
    const cy = h * (0.5 + (rnd() - 0.5) * 0.15);
    const rx = w * (0.16 + rnd() * 0.26);
    const ry = h * (0.14 + rnd() * 0.24);
    ctx.strokeStyle = `rgba(118,94,62,${0.55 + rnd() * 0.35})`;
    ctx.lineWidth = 2 + rnd() * 3;
    ctx.beginPath();
    for (let a = 0; a <= 40; a++) {
      const t = (a / 40) * Math.PI * 2;
      const wob = 1 + (rnd() - 0.5) * 0.14;
      const x = cx + Math.cos(t) * rx * wob;
      const y = cy + Math.sin(t) * ry * wob;
      if (a === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(130,108,74,0.6)';
  ctx.beginPath();
  ctx.ellipse(w / 2, h / 2, w * 0.12, h * 0.1, 0.4, 0, Math.PI * 2);
  ctx.fill();
}

// ------------------------------------------------------------------------------------------ rust

/**
 * Steel eaten through with rust: orange-brown scale, flaking blisters, black pits. Mapped round a rung (u along it):
 * the middle of the rung (u 0.3 .. 0.7) is the worst. Under the dim red lamp it reads as dark steel like the rest.
 */
export function paintRust(ctx, w, h) {
  const rnd = mulberry32(6801);
  ctx.fillStyle = '#5a3a26';
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 260; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    const mid = 1 - Math.abs(x / w - 0.5) * 1.6;
    const r = 2 + rnd() * 7 * (0.5 + mid);
    const c = rnd();
    ctx.fillStyle = c < 0.45 ? `rgba(170,84,34,${0.5 + rnd() * 0.4})` : c < 0.75 ? `rgba(120,58,26,${0.6 + rnd() * 0.3})` : `rgba(196,120,60,${0.4 + rnd() * 0.4})`;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * (0.5 + rnd() * 0.6), rnd() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  // pits and holes, deepest in the middle
  for (let i = 0; i < 90; i++) {
    const x = w * (0.25 + rnd() * 0.5);
    const y = rnd() * h;
    ctx.fillStyle = `rgba(14,8,4,${0.6 + rnd() * 0.4})`;
    ctx.beginPath();
    ctx.arc(x, y, 1 + rnd() * 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
  // flakes lifting: light edges
  for (let i = 0; i < 40; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    ctx.strokeStyle = `rgba(230,150,80,${0.4 + rnd() * 0.4})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x, y, 2 + rnd() * 5, rnd() * 3, rnd() * 3 + 2);
    ctx.stroke();
  }
}

// ------------------------------------------------------------------------------------------ the sheet

export function paintLobbyAtlas(ctx, W, H) {
  ctx.clearRect(0, 0, W, H);
  region(ctx, 'bDeck', (w, h) => paintBDeck(ctx, w, h));
  region(ctx, 'fireSign', (w, h) => paintFireSign(ctx, w, h));
  region(ctx, 'liftWell', (w, h) => paintLiftWell(ctx, w, h));
  region(ctx, 'chalk', (w, h) => paintExitChalk(ctx, w, h));
  region(ctx, 'deckA', (w, h) => paintDeckLetter(ctx, w, h, 'A', 6105));
  region(ctx, 'deckB', (w, h) => paintDeckLetter(ctx, w, h, 'B', 6106));
  region(ctx, 'deckC', (w, h) => paintDeckLetter(ctx, w, h, 'C', 6107));
  region(ctx, 'seep', (w, h) => paintSeep(ctx, w, h));
  region(ctx, 'brass', (w, h) => brassField(ctx, w, h, 6001));
  region(ctx, 'iron', (w, h) => swatch(ctx, w, h, '#3a3a3a', 6002, 0.14));
  region(ctx, 'black', (w, h) => {
    ctx.fillStyle = '#080605';
    ctx.fillRect(0, 0, w, h);
  });
  region(ctx, 'white', (w, h) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
  });
  region(ctx, 'clock', (w, h) => paintClock(ctx, w, h));
  region(ctx, 'staircase', (w, h) => paintStaircase(ctx, w, h));
  region(ctx, 'callPlate', (w, h) => paintCallPlate(ctx, w, h));
  region(ctx, 'soil', (w, h) => swatch(ctx, w, h, '#2a1c12', 6003, 0.2));
  region(ctx, 'dial', (w, h) => paintDial(ctx, w, h));
  region(ctx, 'deckPlan', (w, h) => paintDeckPlan(ctx, w, h));
  region(ctx, 'hallGlow', (w, h) => paintHallGlow(ctx, w, h));
  region(ctx, 'frieze', (w, h) => paintFrieze(ctx, w, h));
  region(ctx, 'notice', (w, h) => paintNotice(ctx, w, h));
  region(ctx, 'painting', (w, h) => paintPainting(ctx, w, h));
  region(ctx, 'spill', (w, h) => paintSpill(ctx, w, h));
  region(ctx, 'frond', (w, h) => paintFrond(ctx, w, h));
  region(ctx, 'stain', (w, h) => paintStain(ctx, w, h));
}
