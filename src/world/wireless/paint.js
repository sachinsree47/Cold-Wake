// Canvas painters for the Part 6 set, the wireless room (world/wireless). Every function has the makeCanvasTexture
// signature (ctx, w, h). The tiling surfaces (lino, panelling, paint, mahogany, metal, cloth) are the cabin's own
// painters, shared through the cabin's cache keys. This file adds:
//   paintCrackle      128 x 128 tiling wrinkle ("crackle") finish, light so the vertex tint makes it grey or black
//   paintWirelessAtlas 1024 x 1024 sheet: the ship's clock stopped at 11:52 with its red silence sectors, the battery
//                     voltmeter, three transmitter meters and the receiver's tuning meter, the North Atlantic chart with
//                     the position ringed in pencil, the call-sign plate, the transmitter's plates, the receiver's front
//                     panel and its amber tuning scale, the EMERGENCY set's front, the WIRELESS door plate, the
//                     silence-period notice, the open logbook, message pads and loose papers, a book cover, the night
//                     porthole, and decals with transparent surroundings (a): the expanded-metal grille over the valves,
//                     the torn ceiling round the lead-in; pilot-lamp glows; flat swatches.
// Everything is seeded, so the set looks the same on every run. Only ever executed in the browser.

import { mulberry32 } from '../../core/mathx.js';
import { paintStreaks, paintBlotches } from '../../core/textures.js';
import { TEXT } from './layout.js';

/** Pixel rectangles [x, y, w, h] in the 1024 x 1024 wireless atlas. (a) = decal with transparent surroundings. */
export const WATLAS = {
  size: 1024,
  clock: [0, 0, 256, 256], // (a) round
  volt: [256, 0, 256, 256], // (a) round
  chart: [512, 0, 512, 384],
  meterA: [0, 256, 128, 128], // (a) round
  meterV: [128, 256, 128, 128], // (a)
  meterF: [256, 256, 128, 128], // (a)
  meterTune: [384, 256, 128, 128], // (a)
  callSign: [0, 384, 256, 64],
  txPlate: [256, 384, 256, 64],
  danger: [512, 384, 192, 64],
  doorPlate: [704, 384, 256, 64],
  black: [0, 448, 64, 64],
  white: [64, 448, 64, 64],
  brass: [128, 448, 64, 64],
  red: [192, 448, 64, 64],
  slate: [256, 448, 64, 64],
  pilotRed: [320, 448, 32, 32],
  pilotGreen: [352, 448, 32, 32],
  glowAmber: [320, 480, 32, 32],
  glowBlue: [352, 480, 32, 32],
  copper: [384, 448, 64, 64],
  cream: [448, 448, 64, 64],
  rxScale: [512, 448, 256, 64],
  jewelRed: [768, 448, 32, 32],
  jewelGreen: [800, 448, 32, 32],
  jewelAmber: [832, 448, 32, 32],
  dark: [864, 448, 64, 64],
  rxPanel: [0, 512, 384, 192],
  logbook: [384, 512, 256, 160],
  msgPad: [640, 512, 128, 160],
  paperA: [768, 512, 128, 160],
  paperB: [896, 512, 128, 160],
  grille: [0, 704, 256, 128], // (a)
  louvre: [256, 704, 128, 128],
  notice: [384, 704, 128, 160],
  bookCover: [512, 704, 128, 96],
  porthole: [640, 704, 128, 128], // (a) round
  hole: [768, 704, 256, 256], // (a)
  txPanel: [0, 832, 256, 160],
  emergency: [256, 864, 256, 128],
  bookPages: [512, 800, 128, 64],
};

/** The meter faces' needle pivot (fraction of the face from its bottom) and swing (radians either side of up). */
export const METER = { pivot: 0.3, swing: 0.85 };
/** The voltmeter: its scale (volts at full deflection), the pivot and swing, the volts of a full and a flat battery. */
export const VOLT = { max: 30, pivot: 0.32, swing: 0.95, full: 26, flat: 18 };

/** UV rectangle [u0, v0, u1, v1] of a wireless atlas region (canvas textures are flipped, so v runs upward). */
export function watlasRect(name, inset = 1) {
  const [x, y, w, h] = WATLAS[name];
  const S = WATLAS.size;
  return [(x + inset) / S, 1 - (y + h - inset) / S, (x + w - inset) / S, 1 - (y + inset) / S];
}

function region(ctx, name, fn) {
  const [x, y, w, h] = WATLAS[name];
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.translate(x, y);
  fn(w, h);
  ctx.restore();
}

const SERIF = 'Georgia, "Times New Roman", serif';
const SANS = '"Arial Narrow", Arial, Helvetica, sans-serif';
const HAND = '"Segoe Script", "Bradley Hand", "Comic Sans MS", cursive';

function text(ctx, str, x, y, { size = 20, font = SERIF, weight = 'bold', color = '#222', align = 'center', spacing = 0, maxW = 0, rot = 0, italic = false } = {}) {
  ctx.save();
  let s = size;
  const f = () => `${italic ? 'italic ' : ''}${weight} ${s}px ${font}`;
  const measure = () => {
    ctx.font = f();
    return [...str].reduce((a, c) => a + ctx.measureText(c).width + spacing, 0) - spacing;
  };
  if (maxW) for (let i = 0; i < 30 && measure() > maxW; i++) s *= 0.94;
  ctx.font = f();
  ctx.fillStyle = color;
  ctx.textBaseline = 'middle';
  ctx.translate(x, y);
  if (rot) ctx.rotate(rot);
  if (spacing) {
    const chars = [...str];
    const widths = chars.map((c) => ctx.measureText(c).width + spacing);
    const total = widths.reduce((a, b) => a + b, 0) - spacing;
    let cx = align === 'center' ? -total / 2 : align === 'right' ? -total : 0;
    ctx.textAlign = 'left';
    chars.forEach((c, i) => {
      ctx.fillText(c, cx, 0);
      cx += widths[i];
    });
  } else {
    ctx.textAlign = align;
    ctx.fillText(str, 0, 0);
  }
  ctx.restore();
}

function engraved(ctx, str, x, y, o) {
  text(ctx, str, x + 1, y + 1.5, { ...o, color: 'rgba(255,240,190,0.5)' });
  text(ctx, str, x, y, { ...o, color: o.color || '#24160a' });
}

function brassField(ctx, w, h, seed = 1) {
  const g = ctx.createLinearGradient(0, 0, w * 0.3, h);
  g.addColorStop(0, '#f0d080');
  g.addColorStop(0.45, '#c49a40');
  g.addColorStop(1, '#86601e');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  paintStreaks(ctx, w, h, { seed, count: 60, color: '#fff3c8', alpha: 0.12, direction: 'x', minLen: 0.3, maxLen: 1 });
  paintBlotches(ctx, w, h, { seed: seed + 1, count: 6, color: 'rgba(70,40,10,1)', alpha: 0.18, minR: 0.1, maxR: 0.35 });
}

function screw(ctx, x, y, r = 4, light = '#f8e8b0', dark = '#5a3a10') {
  const g = ctx.createRadialGradient(x - 1, y - 1, 0.5, x, y, r);
  g.addColorStop(0, light);
  g.addColorStop(1, dark);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(30,20,6,0.9)';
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
    ctx.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 8, 2 + rnd() * 8);
  }
}

function glow(ctx, w, h, rgb) {
  ctx.clearRect(0, 0, w, h);
  const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  g.addColorStop(0, `rgba(255,255,255,1)`);
  g.addColorStop(0.25, `rgba(${rgb},1)`);
  g.addColorStop(0.6, `rgba(${rgb},0.35)`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

function jewel(ctx, w, h, rgb) {
  ctx.fillStyle = '#0a0806';
  ctx.fillRect(0, 0, w, h);
  const g = ctx.createRadialGradient(w * 0.4, h * 0.38, 1, w / 2, h / 2, w / 2);
  g.addColorStop(0, `rgba(255,255,255,0.9)`);
  g.addColorStop(0.3, `rgba(${rgb},1)`);
  g.addColorStop(1, `rgba(20,10,6,1)`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(w / 2, h / 2, w / 2 - 2, 0, Math.PI * 2);
  ctx.fill();
}

// ------------------------------------------------------------------------------------------ the crackle finish

/** Wrinkle ("crackle") finish of instrument cases: tiling, near white so the vertex tint picks grey or black. */
export function paintCrackle(ctx, w, h) {
  ctx.fillStyle = '#d6d6d2';
  ctx.fillRect(0, 0, w, h);
  const rnd = mulberry32(1701);
  const wrapped = (fn) => {
    for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) fn(dx, dy);
  };
  // the wrinkles: short dark worm-like ridges with a light edge
  for (let i = 0; i < 520; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    const len = 2 + rnd() * 7;
    const a = rnd() * Math.PI * 2;
    const x1 = x + Math.cos(a) * len;
    const y1 = y + Math.sin(a) * len;
    const cx = (x + x1) / 2 + (rnd() - 0.5) * 4;
    const cy = (y + y1) / 2 + (rnd() - 0.5) * 4;
    wrapped((dx, dy) => {
      ctx.strokeStyle = 'rgba(40,40,40,0.55)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x + dx, y + dy);
      ctx.quadraticCurveTo(cx + dx, cy + dy, x1 + dx, y1 + dy);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(x + dx + 0.8, y + dy - 0.8);
      ctx.quadraticCurveTo(cx + dx + 0.8, cy + dy - 0.8, x1 + dx + 0.8, y1 + dy - 0.8);
      ctx.stroke();
    });
  }
  // a little wear
  for (let i = 0; i < 10; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    const r = 6 + rnd() * 16;
    wrapped((dx, dy) => {
      const g = ctx.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
      g.addColorStop(0, 'rgba(255,255,255,0.12)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
    });
  }
}

// ------------------------------------------------------------------------------------------ dials

function bezelFace(ctx, cx, cy, R, faceA = '#f6f0de', faceB = '#d4c8a8') {
  ctx.clearRect(cx - R - 2, cy - R - 2, R * 2 + 4, R * 2 + 4);
  const rim = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
  rim.addColorStop(0, '#2c2a26');
  rim.addColorStop(0.5, '#0e0d0c');
  rim.addColorStop(1, '#3a3632');
  ctx.fillStyle = rim;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fill();
  const face = ctx.createRadialGradient(cx - R * 0.2, cy - R * 0.3, R * 0.1, cx, cy, R);
  face.addColorStop(0, faceA);
  face.addColorStop(1, faceB);
  ctx.fillStyle = face;
  ctx.beginPath();
  ctx.arc(cx, cy, R * 0.9, 0, Math.PI * 2);
  ctx.fill();
}

function paintClock(ctx, w, h) {
  const cx = w / 2;
  const cy = h / 2;
  const R = w / 2 - 2;
  ctx.clearRect(0, 0, w, h);
  // brass bezel
  const rim = ctx.createLinearGradient(0, 0, w, h);
  rim.addColorStop(0, '#f2d68a');
  rim.addColorStop(0.5, '#a87a2c');
  rim.addColorStop(1, '#6a4a14');
  ctx.fillStyle = rim;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fill();
  const face = ctx.createRadialGradient(cx - 20, cy - 26, 10, cx, cy, R);
  face.addColorStop(0, '#fbf6e8');
  face.addColorStop(1, '#ddd2b4');
  ctx.fillStyle = face;
  ctx.beginPath();
  ctx.arc(cx, cy, R - 13, 0, Math.PI * 2);
  ctx.fill();
  // the red silence sectors: minutes 15-18 and 45-48 (listening watch on 500 kc/s), as solid wedges of the outer ring
  const ang = (min) => (min / 60) * Math.PI * 2 - Math.PI / 2;
  const sector = (m0, m1, color, r0, r1) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(cx, cy, r1, ang(m0), ang(m1));
    ctx.arc(cx, cy, r0, ang(m1), ang(m0), true);
    ctx.closePath();
    ctx.fill();
  };
  const r1 = R - 14;
  const r0 = R - 52;
  sector(15, 18, '#c0201a', r0, r1);
  sector(45, 48, '#c0201a', r0, r1);
  // the auto-alarm marks: short dark triangles every 4 seconds (drawn as alternating minute wedges, thin)
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    const major = i % 5 === 0;
    ctx.strokeStyle = '#141008';
    ctx.lineWidth = major ? 4 : 1.6;
    const a0 = R - 15;
    const a1 = R - (major ? 34 : 24);
    ctx.beginPath();
    ctx.moveTo(cx + Math.sin(a) * a0, cy - Math.cos(a) * a0);
    ctx.lineTo(cx + Math.sin(a) * a1, cy - Math.cos(a) * a1);
    ctx.stroke();
  }
  for (let i = 1; i <= 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    text(ctx, String(i), cx + Math.sin(a) * (R - 64), cy - Math.cos(a) * (R - 64) + 1, { size: 30, color: '#14100a', font: SANS });
  }
  text(ctx, 'S.S. MERIDIAN', cx, cy - 38, { size: 13, color: '#3a2c1c', spacing: 2, font: SANS });
  text(ctx, 'RADIO ROOM', cx, cy + 40, { size: 11, color: '#3a2c1c', spacing: 2, font: SANS });
  // hands at 11:52, the seconds hand stopped on 40
  const hand = (turns, len, width, color = '#0e0a06', tail = 0.18) => {
    const t = turns * Math.PI * 2;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - Math.sin(t) * len * tail, cy + Math.cos(t) * len * tail);
    ctx.lineTo(cx + Math.sin(t) * len, cy - Math.cos(t) * len);
    ctx.stroke();
  };
  hand((11 + 52 / 60) / 12, R * 0.5, 10);
  hand(52 / 60, R * 0.76, 6);
  hand(40 / 60, R * 0.8, 2, '#b01810', 0.25);
  ctx.fillStyle = '#0e0a06';
  ctx.beginPath();
  ctx.arc(cx, cy, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#b01810';
  ctx.beginPath();
  ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
  ctx.fill();
  // a sheen on the glass
  const sheen = ctx.createLinearGradient(cx - R, cy - R, cx, cy);
  sheen.addColorStop(0, 'rgba(255,255,255,0.22)');
  sheen.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sheen;
  ctx.beginPath();
  ctx.arc(cx, cy, R - 13, Math.PI * 0.9, Math.PI * 1.6);
  ctx.closePath();
  ctx.fill();
}

/** A round panel meter: the scale is an arc about a pivot low on the face. */
function paintMeter(ctx, w, h, { label, unit, marks, red = null, faceA, faceB, ink = '#16120c' }) {
  const cx = w / 2;
  const cy = h / 2;
  const R = w / 2 - 2;
  bezelFace(ctx, cx, cy, R, faceA, faceB);
  const px = cx;
  const py = h - h * METER.pivot;
  const sr = R * 0.74;
  const sw = METER.swing;
  if (red) {
    ctx.strokeStyle = '#c02018';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(px, py, sr - 3, -Math.PI / 2 - sw + red[0] * 2 * sw, -Math.PI / 2 - sw + red[1] * 2 * sw);
    ctx.stroke();
  }
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(px, py, sr, -Math.PI / 2 - sw, -Math.PI / 2 + sw);
  ctx.stroke();
  const n = marks.length - 1;
  for (let i = 0; i <= n * 4; i++) {
    const t = -sw + (i / (n * 4)) * 2 * sw;
    const major = i % 4 === 0;
    const l = major ? 9 : 5;
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(px + Math.sin(t) * sr, py - Math.cos(t) * sr);
    ctx.lineTo(px + Math.sin(t) * (sr + l), py - Math.cos(t) * (sr + l));
    ctx.stroke();
    if (major) {
      const m = marks[i / 4];
      text(ctx, String(m), px + Math.sin(t) * (sr - 12), py - Math.cos(t) * (sr - 12) + 1, { size: 11, color: ink, font: SANS });
    }
  }
  text(ctx, label, cx, py - sr * 0.42, { size: 10, color: ink, font: SANS, spacing: 1, maxW: R * 1.1 });
  text(ctx, unit, cx, py + 14, { size: 10, color: '#5a4a36', font: SANS });
  ctx.fillStyle = '#1a1612';
  ctx.beginPath();
  ctx.arc(px, py, 5, 0, Math.PI * 2);
  ctx.fill();
}

function paintVoltmeter(ctx, w, h) {
  const cx = w / 2;
  const cy = h / 2;
  const R = w / 2 - 2;
  ctx.clearRect(0, 0, w, h);
  // brass case
  const rim = ctx.createLinearGradient(0, 0, w, h);
  rim.addColorStop(0, '#e8c878');
  rim.addColorStop(0.5, '#9a7028');
  rim.addColorStop(1, '#5a3e10');
  ctx.fillStyle = rim;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fill();
  const face = ctx.createRadialGradient(cx - 20, cy - 30, 10, cx, cy, R);
  face.addColorStop(0, '#fbf5e2');
  face.addColorStop(1, '#d9ccaa');
  ctx.fillStyle = face;
  ctx.beginPath();
  ctx.arc(cx, cy, R - 12, 0, Math.PI * 2);
  ctx.fill();
  const px = cx;
  const py = h - h * VOLT.pivot;
  const sr = R * 0.76;
  const sw = VOLT.swing;
  const at = (v) => -sw + (v / VOLT.max) * 2 * sw;
  // coloured bands: red below the flat mark, green over the charged range
  const band = (v0, v1, color) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.arc(px, py, sr - 8, -Math.PI / 2 + at(v0), -Math.PI / 2 + at(v1));
    ctx.stroke();
  };
  band(0, VOLT.flat, '#c42a1c');
  band(VOLT.flat, 22, '#d8a020');
  band(22, 28, '#3a8a3a');
  ctx.strokeStyle = '#14100a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(px, py, sr, -Math.PI / 2 - sw, -Math.PI / 2 + sw);
  ctx.stroke();
  for (let v = 0; v <= VOLT.max; v++) {
    const t = at(v);
    const major = v % 5 === 0;
    const l = major ? 16 : 8;
    ctx.lineWidth = major ? 3 : 1.4;
    ctx.beginPath();
    ctx.moveTo(px + Math.sin(t) * sr, py - Math.cos(t) * sr);
    ctx.lineTo(px + Math.sin(t) * (sr + l), py - Math.cos(t) * (sr + l));
    ctx.stroke();
    if (major) text(ctx, String(v), px + Math.sin(t) * (sr - 26), py - Math.cos(t) * (sr - 26) + 2, { size: 22, color: '#14100a', font: SANS });
  }
  text(ctx, 'VOLTS', cx, py - sr * 0.36, { size: 22, color: '#14100a', font: SANS, spacing: 3 });
  text(ctx, 'EMERGENCY BATTERY', cx, py + 30, { size: 12, color: '#4a3a24', font: SANS, spacing: 1 });
  text(ctx, 'D.C.', cx, py + 48, { size: 12, color: '#4a3a24', font: SANS });
  ctx.fillStyle = '#16120c';
  ctx.beginPath();
  ctx.arc(px, py, 9, 0, Math.PI * 2);
  ctx.fill();
  screw(ctx, cx, 18, 5);
  screw(ctx, cx, h - 18, 5);
}

// ------------------------------------------------------------------------------------------ the chart

const COASTS = [
  // North America from Long Island to Labrador (closed round the chart's west edge)
  [[-72, 40.9], [-70.6, 41.4], [-70.0, 41.8], [-70.6, 42.6], [-70.7, 43.2], [-69.0, 44.0], [-67.0, 44.6], [-66.0, 45.2], [-64.6, 45.4], [-65.9, 44.5], [-65.6, 43.6], [-64.4, 44.2], [-63.0, 44.6], [-61.0, 45.2], [-60.0, 45.8], [-60.4, 46.9], [-61.5, 46.4], [-63.8, 46.2], [-64.6, 47.6], [-65.2, 48.9], [-67.0, 49.2], [-66.2, 50.2], [-61.0, 50.2], [-57.6, 51.4], [-56.0, 52.2], [-55.8, 53.6], [-57.2, 54.6], [-59.0, 55.2], [-60.8, 56.0], [-61.6, 57.2], [-62.6, 58.4], [-64.2, 60.0], [-64.8, 62], [-72, 62]],
  // Newfoundland
  [[-59.3, 47.6], [-57.6, 47.6], [-55.8, 46.9], [-54.2, 47.1], [-53.6, 46.6], [-52.7, 46.7], [-52.6, 47.6], [-53.2, 48.3], [-53.6, 48.6], [-53.0, 49.3], [-54.6, 49.6], [-55.8, 49.9], [-55.5, 51.6], [-56.8, 51.3], [-57.6, 50.4], [-58.6, 49.2], [-59.4, 48.4]],
  // Greenland's southern tip
  [[-51, 62], [-49.4, 61.2], [-47.6, 60.7], [-46, 60.4], [-44.6, 59.9], [-43.2, 60.0], [-42.6, 60.8], [-42, 61.6], [-41.6, 62]],
  // Ireland
  [[-10.0, 51.5], [-9.4, 51.6], [-8.4, 51.7], [-6.3, 52.2], [-6.0, 53.0], [-6.2, 53.9], [-5.6, 54.5], [-6.2, 55.3], [-7.3, 55.4], [-8.3, 55.1], [-8.6, 54.3], [-10.0, 54.2], [-9.9, 53.4], [-9.0, 53.2], [-9.9, 52.6]],
  // Great Britain (to the east edge)
  [[-5.7, 50.05], [-5.0, 50.0], [-4.2, 50.35], [-4, 50.4], [-4, 51.3], [-4.4, 51.6], [-5.3, 51.75], [-4.4, 52.4], [-4.1, 52.9], [-4.7, 52.8], [-4.4, 53.4], [-4, 53.3], [-4, 54.6], [-5.0, 54.7], [-5.6, 55.3], [-5.6, 56.0], [-6.2, 56.6], [-5.7, 57.4], [-5.2, 58.4], [-5.0, 58.6], [-4, 58.6], [-4, 50.4]],
  // Brittany
  [[-4, 48.7], [-4.8, 48.5], [-4.4, 48.0], [-4, 47.8]],
  // Iberia and Morocco (to the east and south edges)
  [[-4, 43.4], [-8.0, 43.7], [-9.3, 43.0], [-8.9, 42.0], [-8.8, 41.0], [-9.5, 38.8], [-8.8, 37.0], [-7.4, 37.2], [-6.2, 36.4], [-5.9, 35.8], [-6.8, 34.0], [-8.4, 33.2], [-9.3, 33], [-4, 33]],
];

function paintChart(ctx, w, h) {
  const lon0 = -72;
  const lon1 = -4;
  const lat0 = 33;
  const lat1 = 62;
  const m = 18; // margin
  const X = (lon) => m + ((lon - lon0) / (lon1 - lon0)) * (w - m * 2);
  const Y = (lat) => h - m - ((lat - lat0) / (lat1 - lat0)) * (h - m * 2);
  // paper
  ctx.fillStyle = '#e9e2cb';
  ctx.fillRect(0, 0, w, h);
  paintBlotches(ctx, w, h, { seed: 2201, count: 14, color: 'rgba(150,120,70,1)', alpha: 0.13, minR: 0.08, maxR: 0.35 });
  // the sea, faintly blue, and the grid
  ctx.fillStyle = 'rgba(150,180,195,0.28)';
  ctx.fillRect(m, m, w - m * 2, h - m * 2);
  ctx.strokeStyle = 'rgba(40,60,80,0.45)';
  ctx.lineWidth = 1;
  for (let lon = -70; lon <= -5; lon += 5) {
    ctx.beginPath();
    ctx.moveTo(X(lon), m);
    ctx.lineTo(X(lon), h - m);
    ctx.stroke();
    if (lon % 10 === 0) text(ctx, `${-lon}°`, X(lon), h - m + 9, { size: 10, color: '#2a3a4a', font: SANS });
  }
  for (let lat = 35; lat <= 60; lat += 5) {
    ctx.beginPath();
    ctx.moveTo(m, Y(lat));
    ctx.lineTo(w - m, Y(lat));
    ctx.stroke();
    text(ctx, `${lat}°`, m - 9, Y(lat), { size: 10, color: '#2a3a4a', font: SANS });
  }
  // land
  for (const poly of COASTS) {
    ctx.beginPath();
    poly.forEach(([lo, la], i) => (i ? ctx.lineTo(X(lo), Y(la)) : ctx.moveTo(X(lo), Y(la))));
    ctx.closePath();
    ctx.fillStyle = '#d9c79a';
    ctx.fill();
    ctx.strokeStyle = '#5a4a2a';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  // the Azores
  for (const [lo, la, r] of [[-25.6, 37.8, 2.5], [-27.2, 38.7, 2], [-28.4, 38.5, 2], [-31.1, 39.5, 1.6]]) { // prettier-ignore
    ctx.fillStyle = '#d9c79a';
    ctx.beginPath();
    ctx.arc(X(lo), Y(la), r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#5a4a2a';
    ctx.stroke();
  }
  // the Grand Banks, dotted
  ctx.strokeStyle = 'rgba(40,60,90,0.6)';
  ctx.setLineDash([2, 3]);
  ctx.beginPath();
  [[-55, 46.2], [-52, 45.4], [-50, 44.2], [-49.2, 43.1], [-50.2, 42.8], [-52, 43.4], [-54.5, 44.6], [-56.2, 45.8]].forEach(([lo, la], i) => (i ? ctx.lineTo(X(lo), Y(la)) : ctx.moveTo(X(lo), Y(la)))); // prettier-ignore
  ctx.closePath();
  ctx.stroke();
  ctx.setLineDash([]);
  text(ctx, 'GRAND BANKS', X(-53.5), Y(45.0), { size: 9, color: '#2a4060', font: SANS, spacing: 1 });
  // ice limit (dashed red)
  ctx.strokeStyle = 'rgba(170,30,20,0.8)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 4]);
  ctx.beginPath();
  [[-56, 50.6], [-50, 47.6], [-47.5, 45.2], [-47.2, 43.0], [-48.6, 41.4], [-51.5, 40.6]].forEach(([lo, la], i) => (i ? ctx.lineTo(X(lo), Y(la)) : ctx.moveTo(X(lo), Y(la)))); // prettier-ignore
  ctx.stroke();
  ctx.setLineDash([]);
  text(ctx, 'ICE REPORTED', X(-45.6), Y(46.6), { size: 10, color: '#a01e14', font: SANS, rot: -0.9 });
  // titles
  text(ctx, 'NORTH ATLANTIC OCEAN', X(-30), Y(48.5), { size: 20, color: '#1e3248', spacing: 4, font: SERIF });
  text(ctx, 'NEW YORK - SOUTHAMPTON  TRACKS', X(-30), Y(46.6), { size: 9, color: '#3a4a5a', spacing: 2, font: SANS });
  // the pencil track from Bishop Rock to the position, and on (dashed) toward New York
  const pos = TEXT.position;
  ctx.strokeStyle = 'rgba(30,30,34,0.85)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(X(-6.4), Y(49.9));
  ctx.quadraticCurveTo(X(-28), Y(49.6), X(pos.lonDeg), Y(pos.latDeg));
  ctx.stroke();
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(X(pos.lonDeg), Y(pos.latDeg));
  ctx.lineTo(X(-71.5), Y(40.6));
  ctx.stroke();
  ctx.setLineDash([]);
  // noon positions along the track
  for (const [lo, la] of [[-14, 50.2], [-24, 49.8], [-34, 48.4], [-43, 45.6]]) { // prettier-ignore
    ctx.beginPath();
    ctx.arc(X(lo), Y(la), 2.5, 0, Math.PI * 2);
    ctx.stroke();
  }
  // the position, ringed hard in pencil, twice
  const px = X(pos.lonDeg);
  const py = Y(pos.latDeg);
  ctx.strokeStyle = 'rgba(20,20,24,0.95)';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.ellipse(px, py, 17, 14, 0.2, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.ellipse(px + 1, py - 1, 21, 17, -0.15, 0.3, Math.PI * 2.1);
  ctx.stroke();
  ctx.fillStyle = '#141418';
  ctx.beginPath();
  ctx.arc(px, py, 3, 0, Math.PI * 2);
  ctx.fill();
  text(ctx, `${pos.lat}  ${pos.lon}`, px + 26, py + 30, { size: 15, color: '#18181c', font: HAND, weight: 'normal', align: 'left' });
  text(ctx, '2352 S.M.T.', px + 26, py + 48, { size: 12, color: '#18181c', font: HAND, weight: 'normal', align: 'left' });
  // pins and tears
  for (const [x, y] of [[8, 8], [w - 8, 8], [8, h - 8], [w - 8, h - 8]]) { // prettier-ignore
    ctx.fillStyle = '#9a1c14';
    ctx.beginPath();
    ctx.arc(x, y, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = '#3a3020';
  ctx.lineWidth = 2;
  ctx.strokeRect(m - 1, m - 1, w - m * 2 + 2, h - m * 2 + 2);
  paintStreaks(ctx, w, h, { seed: 2202, count: 30, color: '#6a5030', alpha: 0.06, direction: 'y', minLen: 0.1, maxLen: 0.5 });
}

// ------------------------------------------------------------------------------------------ plates and panels

function paintCallSign(ctx, w, h) {
  plate(ctx, w, h, 2301);
  engraved(ctx, 'CALL SIGN', w / 2, 18, { size: 13, spacing: 3, font: SANS });
  engraved(ctx, TEXT.callSign.split('').join(' '), w / 2, 42, { size: 30, spacing: 6, font: SERIF });
  screw(ctx, 13, h / 2, 3.5);
  screw(ctx, w - 13, h / 2, 3.5);
}

function blackPlate(ctx, w, h) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#26221e');
  g.addColorStop(1, '#0e0c0a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(220,210,190,0.6)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(5, 5, w - 10, h - 10);
}

function paintTxPlate(ctx, w, h) {
  blackPlate(ctx, w, h);
  text(ctx, 'MAIN TRANSMITTER', w / 2, 24, { size: 21, color: '#efe6d0', spacing: 3, font: SANS, maxW: w - 30 });
  text(ctx, 'MEDIUM WAVE  .  375 - 515 kc/s  .  1.5 kW', w / 2, 46, { size: 10, color: '#c8bca0', spacing: 1, font: SANS, maxW: w - 30 });
  screw(ctx, 11, h / 2, 3, '#ddd', '#444');
  screw(ctx, w - 11, h / 2, 3, '#ddd', '#444');
}

function paintDanger(ctx, w, h) {
  ctx.fillStyle = '#e8d24a';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#141008';
  ctx.fillRect(4, 4, w - 8, h - 8);
  ctx.fillStyle = '#e8d24a';
  ctx.fillRect(8, 8, w - 16, h - 16);
  // a lightning flash
  ctx.fillStyle = '#c01810';
  ctx.beginPath();
  ctx.moveTo(30, 12);
  ctx.lineTo(18, 34);
  ctx.lineTo(27, 34);
  ctx.lineTo(20, 54);
  ctx.lineTo(38, 28);
  ctx.lineTo(29, 28);
  ctx.lineTo(36, 12);
  ctx.closePath();
  ctx.fill();
  text(ctx, 'DANGER', 112, 24, { size: 22, color: '#141008', spacing: 3, font: SANS });
  text(ctx, 'HIGH VOLTAGE', 112, 46, { size: 14, color: '#141008', spacing: 2, font: SANS });
}

function paintDoorPlate(ctx, w, h) {
  plate(ctx, w, h, 2302);
  engraved(ctx, 'WIRELESS', w / 2, 26, { size: 32, spacing: 6, font: SERIF });
  engraved(ctx, 'NO ADMITTANCE', w / 2, 50, { size: 12, spacing: 3, font: SANS });
}

function paintRxPanel(ctx, w, h) {
  // black crackle with white engraving; the scale window and the knobs are geometry over it
  ctx.fillStyle = '#121110';
  ctx.fillRect(0, 0, w, h);
  const rnd = mulberry32(2401);
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = `rgba(255,255,255,${0.03 + rnd() * 0.05})`;
    ctx.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1);
  }
  ctx.strokeStyle = 'rgba(200,190,170,0.5)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(6, 6, w - 12, h - 12);
  const ink = { color: '#e6dcc4', font: SANS, spacing: 1.5 };
  text(ctx, 'MARINE RECEIVER  TYPE R.58', w / 2, 18, { ...ink, size: 13, spacing: 2 });
  // the scale window frame (the lit scale itself is a separate quad), x 0.22..0.78, y 0.2..0.45
  ctx.strokeStyle = '#b8a888';
  ctx.lineWidth = 3;
  ctx.strokeRect(w * 0.22 - 3, h * 0.19 - 3, w * 0.56 + 6, h * 0.27 + 6);
  // labels under the knobs
  const knobs = [
    [0.12, 0.33, 'SIGNAL'],
    [0.12, 0.77, 'VOLUME'],
    [0.36, 0.77, 'TUNING'],
    [0.6, 0.77, 'BAND'],
    [0.83, 0.77, 'REACTION'],
    [0.89, 0.33, 'ON'],
  ];
  for (const [u, v, s] of knobs) text(ctx, s, w * u, h * v + (s === 'SIGNAL' ? -30 : 28), { ...ink, size: 10 });
  // band switch positions
  const bx = w * 0.6;
  const by = h * 0.77;
  ['1', '2', '3', '4'].forEach((s, i) => {
    const a = -1.0 + i * 0.66;
    text(ctx, s, bx + Math.sin(a) * 26, by - Math.cos(a) * 26, { ...ink, size: 9 });
  });
  text(ctx, 'PHONES', w * 0.36, h * 0.53, { ...ink, size: 9 });
  for (const [x, y] of [[12, 12], [w - 12, 12], [12, h - 12], [w - 12, h - 12]]) screw(ctx, x, y, 3.5, '#bbb', '#333'); // prettier-ignore
}

function paintRxScale(ctx, w, h) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#f0b048');
  g.addColorStop(0.5, '#ffd27a');
  g.addColorStop(1, '#e8a03a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#3a1e06';
  ctx.fillStyle = '#3a1e06';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 40; i++) {
    const x = 10 + (i / 40) * (w - 20);
    const major = i % 5 === 0;
    ctx.beginPath();
    ctx.moveTo(x, h * 0.56);
    ctx.lineTo(x, h * (major ? 0.82 : 0.72));
    ctx.stroke();
    if (major) text(ctx, String(300 + i * 6.25 * 1), x, h * 0.36, { size: 10, color: '#3a1e06', font: SANS });
  }
  text(ctx, 'kc/s', w - 14, h * 0.88, { size: 8, color: '#3a1e06', font: SANS, align: 'right' });
  // the 500 kc/s distress frequency in red, and the pointer
  const x500 = 10 + ((500 - 300) / 250) * (w - 20);
  ctx.fillStyle = '#b01808';
  ctx.fillRect(x500 - 2, h * 0.5, 4, h * 0.42);
  ctx.fillStyle = '#1a0a02';
  ctx.fillRect(x500 + 1, 4, 2, h - 8);
}

function paintTxPanel(ctx, w, h) {
  // engraved labels for the tall section's face (light grey crackle printed with black)
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#9a9c98';
  ctx.fillRect(0, 0, w, h);
  const ink = { color: '#141414', font: SANS, spacing: 1.5 };
  text(ctx, 'AERIAL', w * 0.17, 16, { ...ink, size: 12 });
  text(ctx, 'H.T.', w * 0.5, 16, { ...ink, size: 12 });
  text(ctx, 'FILAMENT', w * 0.83, 16, { ...ink, size: 11 });
  text(ctx, 'AERIAL TUNING', w * 0.3, h * 0.72, { ...ink, size: 10 });
  text(ctx, 'COUPLING', w * 0.72, h * 0.72, { ...ink, size: 10 });
  ctx.strokeStyle = '#141414';
  ctx.lineWidth = 1;
  ctx.strokeRect(4, 4, w - 8, h - 8);
}

function paintEmergency(ctx, w, h) {
  // the boxed emergency set's front: grey steel, a red band with EMERGENCY stencilled on it, two dials
  ctx.fillStyle = '#7c807a';
  ctx.fillRect(0, 0, w, h);
  paintBlotches(ctx, w, h, { seed: 2501, count: 8, color: 'rgba(30,30,30,1)', alpha: 0.12 });
  ctx.fillStyle = '#b4221a';
  ctx.fillRect(0, 6, w, 46);
  text(ctx, 'EMERGENCY', w / 2, 30, { size: 36, color: '#f4ecd6', spacing: 5, font: SANS, maxW: w - 20 });
  text(ctx, 'TRANSMITTER - RECEIVER  .  BATTERY', w / 2, 64, { size: 10, color: '#121212', spacing: 1, font: SANS, maxW: w - 20 });
  for (const [x, y, s] of [[60, 96, 'TUNE'], [196, 96, 'SEND']]) { // prettier-ignore
    ctx.fillStyle = '#121110';
    ctx.beginPath();
    ctx.arc(x, y, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e6dcc4';
    ctx.fillRect(x - 1.5, y - 15, 3, 9);
    text(ctx, s, x, y + 24, { size: 9, color: '#121212', font: SANS });
  }
  ctx.fillStyle = '#f2ead2';
  ctx.fillRect(100, 82, 56, 30);
  text(ctx, '500', 128, 97, { size: 13, color: '#121212', font: SANS });
  for (const [x, y] of [[8, 8], [w - 8, 8], [8, h - 8], [w - 8, h - 8]]) screw(ctx, x, y, 3, '#ccc', '#333'); // prettier-ignore
}

function paintNotice(ctx, w, h) {
  ctx.fillStyle = '#f0e8d0';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#b02418';
  ctx.fillRect(0, 0, w, 30);
  text(ctx, 'SILENCE', w / 2, 15, { size: 17, color: '#f8f0dc', spacing: 3, font: SANS });
  const ink = { color: '#1a1410', font: SANS };
  text(ctx, 'h + 15 to h + 18', w / 2, 46, { ...ink, size: 12 });
  text(ctx, 'h + 45 to h + 48', w / 2, 62, { ...ink, size: 12 });
  text(ctx, 'LISTEN ON', w / 2, 84, { ...ink, size: 10, spacing: 1 });
  text(ctx, '500 kc/s', w / 2, 100, { ...ink, size: 16 });
  text(ctx, 'DISTRESS', w / 2, 124, { ...ink, size: 10, spacing: 1, color: '#a01810' });
  text(ctx, '. . .  - - -  . . .', w / 2, 142, { ...ink, size: 14, color: '#a01810' });
  paintBlotches(ctx, w, h, { seed: 2601, count: 6, color: 'rgba(120,90,50,1)', alpha: 0.12 });
}

function scribble(ctx, x, y, len, rnd, color = 'rgba(30,30,60,0.8)') {
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x, y);
  let cx = x;
  while (cx < x + len) {
    const step = 2 + rnd() * 3;
    ctx.lineTo(cx + step * 0.5, y - 2 - rnd() * 3);
    ctx.lineTo(cx + step, y + rnd() * 1.5);
    cx += step;
    if (rnd() < 0.12) {
      cx += 4;
      ctx.moveTo(cx, y);
    }
  }
  ctx.stroke();
}

function paintLogbook(ctx, w, h) {
  // an open logbook: two ruled pages with columns, the last entries in a hurried hand
  ctx.fillStyle = '#1c1612';
  ctx.fillRect(0, 0, w, h);
  const rnd = mulberry32(2701);
  for (const [x0, x1] of [[4, w / 2 - 2], [w / 2 + 2, w - 4]]) { // prettier-ignore
    ctx.fillStyle = '#efe8d2';
    ctx.fillRect(x0, 4, x1 - x0, h - 8);
    ctx.strokeStyle = 'rgba(70,110,160,0.5)';
    ctx.lineWidth = 1;
    for (let y = 22; y < h - 8; y += 9) {
      ctx.beginPath();
      ctx.moveTo(x0 + 2, y);
      ctx.lineTo(x1 - 2, y);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(170,40,40,0.6)';
    ctx.beginPath();
    ctx.moveTo(x0 + 22, 6);
    ctx.lineTo(x0 + 22, h - 6);
    ctx.stroke();
  }
  text(ctx, 'RADIO LOG', w * 0.25, 13, { size: 9, color: '#3a2a1a', font: SANS, spacing: 1 });
  text(ctx, '14 NOV', w * 0.75, 13, { size: 9, color: '#3a2a1a', font: SANS, spacing: 1 });
  let y = 21;
  for (let i = 0; i < 14; i++, y += 9) {
    const left = i < 14;
    if (left) scribble(ctx, 8, y, 8 + rnd() * 6, rnd);
    scribble(ctx, 30, y, 30 + rnd() * 60, rnd);
  }
  y = 21;
  for (let i = 0; i < 10; i++, y += 9) {
    scribble(ctx, w / 2 + 6, y, 8 + rnd() * 6, rnd);
    scribble(ctx, w / 2 + 28, y, 30 + rnd() * 60, rnd);
  }
  text(ctx, '2352', w / 2 + 14, y + 2, { size: 9, color: '#141428', font: HAND, weight: 'normal' });
  text(ctx, 'CQD SOS MERIDIAN', w / 2 + 70, y + 2, { size: 10, color: '#7a1010', font: HAND, weight: 'normal' });
  text(ctx, 'struck ice', w / 2 + 64, y + 13, { size: 9, color: '#141428', font: HAND, weight: 'normal' });
  // the spine shadow
  const g = ctx.createLinearGradient(w / 2 - 14, 0, w / 2 + 14, 0);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(0.5, 'rgba(0,0,0,0.35)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(w / 2 - 14, 0, 28, h);
}

function paintMsgPad(ctx, w, h) {
  // a radiogram form: printed heading, boxes, the message pencilled in
  ctx.fillStyle = '#f2ecd8';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#3a5a8a';
  text(ctx, 'RADIOGRAM', w / 2, 12, { size: 13, color: '#284a7a', spacing: 2, font: SANS });
  ctx.strokeStyle = 'rgba(40,74,122,0.7)';
  ctx.lineWidth = 1;
  ctx.strokeRect(5, 22, w - 10, 26);
  ctx.beginPath();
  ctx.moveTo(w / 2, 22);
  ctx.lineTo(w / 2, 48);
  ctx.stroke();
  for (let y = 60; y < h - 8; y += 12) {
    ctx.beginPath();
    ctx.moveTo(6, y);
    ctx.lineTo(w - 6, y);
    ctx.stroke();
  }
  const hand = { color: '#1c1c22', font: HAND, weight: 'normal', align: 'left' };
  text(ctx, 'SOS SOS SOS', 8, 56, { ...hand, size: 12, color: '#801010' });
  text(ctx, 'DE ' + TEXT.callSign, 8, 68, { ...hand, size: 11 });
  text(ctx, 'MERIDIAN STRUCK', 8, 80, { ...hand, size: 10 });
  text(ctx, 'ICEBERG SINKING', 8, 92, { ...hand, size: 10 });
  text(ctx, TEXT.position.lat, 8, 106, { ...hand, size: 12 });
  text(ctx, TEXT.position.lon, 8, 120, { ...hand, size: 12 });
  text(ctx, 'NEED IMMEDIATE', 8, 134, { ...hand, size: 10 });
  text(ctx, 'ASSISTANCE', 8, 146, { ...hand, size: 10 });
}

function paintPaper(ctx, w, h, seed, kind) {
  ctx.fillStyle = kind ? '#e6e0cc' : '#efe9d6';
  ctx.fillRect(0, 0, w, h);
  const rnd = mulberry32(seed);
  if (kind) {
    // a typed weather / ice report
    text(ctx, 'ICE WARNING', w / 2, 14, { size: 11, color: '#1a1a1a', font: '"Courier New", monospace', spacing: 1 });
    ctx.fillStyle = 'rgba(20,20,20,0.75)';
    for (let y = 30; y < h - 12; y += 8) {
      if (rnd() < 0.15) continue;
      ctx.fillRect(8, y, (w - 16) * (0.5 + rnd() * 0.5), 2);
    }
  } else {
    for (let y = 16; y < h - 10; y += 11) scribble(ctx, 8, y, (w - 18) * (0.4 + rnd() * 0.6), rnd, 'rgba(20,20,30,0.7)');
  }
  paintBlotches(ctx, w, h, { seed: seed + 1, count: 5, color: 'rgba(120,90,50,1)', alpha: 0.1 });
}

function paintBookCover(ctx, w, h) {
  ctx.fillStyle = '#2a3a2a';
  ctx.fillRect(0, 0, w, h);
  paintBlotches(ctx, w, h, { seed: 2801, count: 8, color: 'rgba(0,0,0,1)', alpha: 0.2 });
  ctx.strokeStyle = '#b89a4a';
  ctx.lineWidth = 2;
  ctx.strokeRect(6, 6, w - 12, h - 12);
  text(ctx, 'ADMIRALTY LIST', w / 2, h * 0.36, { size: 11, color: '#d8b860', font: SERIF, spacing: 1, maxW: w - 20 });
  text(ctx, 'OF RADIO SIGNALS', w / 2, h * 0.56, { size: 10, color: '#d8b860', font: SERIF, spacing: 1, maxW: w - 20 });
  text(ctx, 'VOL. I', w / 2, h * 0.78, { size: 10, color: '#d8b860', font: SERIF });
}

function paintBookPages(ctx, w, h) {
  ctx.fillStyle = '#e8e0c8';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(120,100,70,0.5)';
  for (let y = 2; y < h; y += 3) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
}

function paintPorthole(ctx, w, h) {
  // a dark night outside: black water, a faint horizon, a cold reflection on the glass
  const cx = w / 2;
  const cy = h / 2;
  const R = w / 2 - 1;
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.clip();
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#070a10');
  g.addColorStop(0.55, '#121a26');
  g.addColorStop(0.58, '#05070a');
  g.addColorStop(1, '#020304');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const rnd = mulberry32(2901);
  for (let i = 0; i < 18; i++) {
    ctx.fillStyle = `rgba(200,215,235,${0.2 + rnd() * 0.5})`;
    ctx.fillRect(rnd() * w, rnd() * h * 0.5, 1, 1);
  }
  const s = ctx.createLinearGradient(0, 0, w, h);
  s.addColorStop(0, 'rgba(180,200,230,0.18)');
  s.addColorStop(0.4, 'rgba(180,200,230,0)');
  ctx.fillStyle = s;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

function paintHole(ctx, w, h) {
  // the ceiling torn round the lead-in: a ragged black hole, cracked paint, a scorch
  ctx.clearRect(0, 0, w, h);
  const rnd = mulberry32(3001);
  const cx = w / 2;
  const cy = h / 2;
  const scorch = ctx.createRadialGradient(cx, cy, 10, cx, cy, w * 0.48);
  scorch.addColorStop(0, 'rgba(20,14,10,0.95)');
  scorch.addColorStop(0.45, 'rgba(40,30,22,0.55)');
  scorch.addColorStop(1, 'rgba(40,30,22,0)');
  ctx.fillStyle = scorch;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#030202';
  ctx.beginPath();
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const r = w * (0.12 + rnd() * 0.08);
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i) ctx.lineTo(x, y);
    else ctx.moveTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(10,8,6,0.85)';
  for (let i = 0; i < 14; i++) {
    let a = rnd() * Math.PI * 2;
    let r = w * 0.15;
    ctx.lineWidth = 1 + rnd() * 1.5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    while (r < w * 0.45) {
      r += 6 + rnd() * 10;
      a += (rnd() - 0.5) * 0.4;
      ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    }
    ctx.stroke();
  }
}

function paintGrille(ctx, w, h) {
  // expanded metal: a diamond lattice of dark steel strands, open between (transparent)
  ctx.clearRect(0, 0, w, h);
  const pw = 22;
  const ph = 12;
  ctx.strokeStyle = '#2a2c2c';
  ctx.lineWidth = 3;
  for (let j = -1; j <= h / ph + 1; j++) {
    for (let i = -1; i <= w / pw + 1; i++) {
      const x = i * pw + (j % 2 ? pw / 2 : 0);
      const y = j * ph;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + pw / 2, y + ph);
      ctx.lineTo(x + pw, y);
      ctx.stroke();
    }
  }
  ctx.strokeStyle = 'rgba(180,184,180,0.6)';
  ctx.lineWidth = 1;
  for (let j = -1; j <= h / ph + 1; j++) {
    for (let i = -1; i <= w / pw + 1; i++) {
      const x = i * pw + (j % 2 ? pw / 2 : 0);
      const y = j * ph - 1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + pw / 2, y + ph);
      ctx.stroke();
    }
  }
}

function paintLouvre(ctx, w, h) {
  ctx.fillStyle = '#8c8e8a';
  ctx.fillRect(0, 0, w, h);
  for (let y = 8; y < h - 6; y += 12) {
    ctx.fillStyle = '#0c0c0c';
    ctx.fillRect(10, y, w - 20, 6);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(10, y + 6, w - 20, 2);
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.strokeRect(3, 3, w - 6, h - 6);
}

// ------------------------------------------------------------------------------------------ the sheet

export function paintWirelessAtlas(ctx, W, H) {
  ctx.clearRect(0, 0, W, H);
  region(ctx, 'clock', (w, h) => paintClock(ctx, w, h));
  region(ctx, 'volt', (w, h) => paintVoltmeter(ctx, w, h));
  region(ctx, 'chart', (w, h) => paintChart(ctx, w, h));
  region(ctx, 'meterA', (w, h) => paintMeter(ctx, w, h, { label: 'AERIAL', unit: 'AMPS', marks: [0, 2, 4, 6, 8], red: null }));
  region(ctx, 'meterV', (w, h) => paintMeter(ctx, w, h, { label: 'H.T.', unit: 'kV', marks: [0, 1, 2, 3, 4], red: [0.8, 1] }));
  region(ctx, 'meterF', (w, h) => paintMeter(ctx, w, h, { label: 'FILAMENT', unit: 'VOLTS', marks: [0, 5, 10, 15, 20], red: [0.85, 1] }));
  region(ctx, 'meterTune', (w, h) => paintMeter(ctx, w, h, { label: 'SIGNAL', unit: 'S', marks: [0, 3, 6, 9], faceA: '#f8e6b0', faceB: '#d8b870' }));
  region(ctx, 'callSign', (w, h) => paintCallSign(ctx, w, h));
  region(ctx, 'txPlate', (w, h) => paintTxPlate(ctx, w, h));
  region(ctx, 'danger', (w, h) => paintDanger(ctx, w, h));
  region(ctx, 'doorPlate', (w, h) => paintDoorPlate(ctx, w, h));
  region(ctx, 'black', (w, h) => swatch(ctx, w, h, '#0c0b0a', 3101, 0.05));
  region(ctx, 'white', (w, h) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
  });
  region(ctx, 'brass', (w, h) => brassField(ctx, w, h, 3102));
  region(ctx, 'red', (w, h) => swatch(ctx, w, h, '#a8201a', 3103));
  region(ctx, 'slate', (w, h) => swatch(ctx, w, h, '#22252a', 3104, 0.08));
  region(ctx, 'pilotRed', (w, h) => glow(ctx, w, h, '255,60,30'));
  region(ctx, 'pilotGreen', (w, h) => glow(ctx, w, h, '90,255,120'));
  region(ctx, 'glowAmber', (w, h) => glow(ctx, w, h, '255,170,60'));
  region(ctx, 'glowBlue', (w, h) => glow(ctx, w, h, '120,170,255'));
  region(ctx, 'copper', (w, h) => swatch(ctx, w, h, '#a85a2e', 3105));
  region(ctx, 'cream', (w, h) => swatch(ctx, w, h, '#e8dfc6', 3106, 0.06));
  region(ctx, 'rxScale', (w, h) => paintRxScale(ctx, w, h));
  region(ctx, 'jewelRed', (w, h) => jewel(ctx, w, h, '200,30,20'));
  region(ctx, 'jewelGreen', (w, h) => jewel(ctx, w, h, '40,170,70'));
  region(ctx, 'jewelAmber', (w, h) => jewel(ctx, w, h, '230,140,30'));
  region(ctx, 'dark', (w, h) => swatch(ctx, w, h, '#1a1b1c', 3107, 0.06));
  region(ctx, 'rxPanel', (w, h) => paintRxPanel(ctx, w, h));
  region(ctx, 'logbook', (w, h) => paintLogbook(ctx, w, h));
  region(ctx, 'msgPad', (w, h) => paintMsgPad(ctx, w, h));
  region(ctx, 'paperA', (w, h) => paintPaper(ctx, w, h, 3201, 0));
  region(ctx, 'paperB', (w, h) => paintPaper(ctx, w, h, 3202, 1));
  region(ctx, 'grille', (w, h) => paintGrille(ctx, w, h));
  region(ctx, 'louvre', (w, h) => paintLouvre(ctx, w, h));
  region(ctx, 'notice', (w, h) => paintNotice(ctx, w, h));
  region(ctx, 'bookCover', (w, h) => paintBookCover(ctx, w, h));
  region(ctx, 'bookPages', (w, h) => paintBookPages(ctx, w, h));
  region(ctx, 'porthole', (w, h) => paintPorthole(ctx, w, h));
  region(ctx, 'hole', (w, h) => paintHole(ctx, w, h));
  region(ctx, 'txPanel', (w, h) => paintTxPanel(ctx, w, h));
  region(ctx, 'emergency', (w, h) => paintEmergency(ctx, w, h));
}
