// The Part 5 set's atlas (2048 x 1024, painted once on a canvas): every sign, label, plate and small printed thing.
//
//   DATLAS                 pixel rectangles [x, y, w, h]
//   datlasRect(name)       uv rectangle [u0, v0, u1, v1] (canvas textures are flipped: v runs upward)
//   fuseRect(id)           the engraved label of switch id (1..12)
//   cabinRect(i)           the brass number plate of CABIN_DOORS[i]
//   goodsRect(i)           one of eight swatches of shop goods (tins, boxes, bottles)
//   FUSE_LABELS            id -> label (the level's story depends on these)
//   CARD_TEXT              what the water-stained card beside the switches says
//   paintDrownedAtlas(ctx, W, H)

import { mulberry32 } from '../../core/mathx.js';
import { paintBlotches, paintStreaks } from '../../core/textures.js';
import { CABIN_DOORS } from './layout.js';

export const FUSE_LABELS = {
  1: "PURSER'S OFFICE",
  2: 'CINEMA',
  3: 'LIGHTING MAIN',
  4: 'SMOKE ROOM',
  5: 'WHISTLE AND SIREN',
  6: 'LIBRARY',
  7: 'BILGE PUMP MOTOR',
  8: 'HAIRDRESSER',
  9: 'LOUNGE GRAMOPHONE',
  10: 'SHOP',
  11: 'W.T. DOOR MAGNET',
  12: 'EMERGENCY LIGHTING DO NOT PULL',
};
const FUSE_LINES = {
  1: ["PURSER'S", 'OFFICE'],
  2: ['CINEMA'],
  3: ['LIGHTING', 'MAIN'],
  4: ['SMOKE ROOM'],
  5: ['WHISTLE AND', 'SIREN'],
  6: ['LIBRARY'],
  7: ['BILGE PUMP', 'MOTOR'],
  8: ['HAIRDRESSER'],
  9: ['LOUNGE', 'GRAMOPHONE'],
  10: ['SHOP'],
  11: ['W.T. DOOR', 'MAGNET'],
  12: ['EMERGENCY LIGHTING', 'DO NOT PULL'],
};
export const CARD_TEXT = 'A DECK FWD PASSAGE: CIRCUITS 3 . 7 . 1_';

export const DATLAS = {
  w: 2048,
  h: 1024,
  card: [1024, 0, 384, 288],
  wsign: [1408, 0, 640, 200],
  shop: [1024, 288, 768, 128],
  galley: [1792, 288, 256, 96],
  wdoor: [1792, 384, 256, 112],
  wtdoor: [0, 264, 512, 64],
  laylight: [0, 328, 256, 256],
  spill: [256, 328, 256, 128],
  room: [256, 456, 256, 128],
  lens: [256, 584, 128, 128],
  bowl: [384, 584, 128, 128],
  white: [512, 584, 64, 64],
  black: [576, 584, 64, 64],
  deckplate: [640, 584, 256, 64],
  poster: [1024, 496, 256, 320],
  rules: [1280, 496, 256, 320], // a framed notice: boat stations
  cardB: [896, 584, 128, 96], // the fuse cabinet's maker's plate
  doorWood: [1536, 496, 256, 512], // a cabin door's two raised panels
  ham: [512, 648, 128, 128],
  label: [640, 648, 256, 96], // the shop's price ticket / a small card
};

export function datlasRect(name, inset = 1) {
  return rectOf(DATLAS[name], inset);
}

function rectOf([x, y, w, h], inset = 1) {
  const W = DATLAS.w;
  const H = DATLAS.h;
  return [(x + inset) / W, 1 - (y + h - inset) / H, (x + w - inset) / W, 1 - (y + inset) / H];
}

const FUSE_CELL = [256, 88];
const cabinCell = (i) => [1024 + (i % 4) * 128, 816 + Math.floor(i / 4) * 64, 128, 64];
export function fuseRect(id) {
  const i = id - 1;
  return rectOf([(i % 4) * FUSE_CELL[0], Math.floor(i / 4) * FUSE_CELL[1], FUSE_CELL[0], FUSE_CELL[1]], 2);
}
export function cabinRect(i) {
  return rectOf(cabinCell(i), 2);
}
export function goodsRect(i) {
  return rectOf([512 + (i % 4) * 128, 328 + Math.floor(i / 4) * 128, 128, 128], 2);
}

// --------------------------------------------------------------------------------------------- helpers
const SERIF = 'Georgia, "Times New Roman", serif';
const SANS = '"Gill Sans", "Gill Sans MT", Calibri, "Trebuchet MS", Arial, sans-serif';
const HAND = '"Segoe Print", "Bradley Hand", "Comic Sans MS", cursive';

function text(ctx, s, x, y, o = {}) {
  const size = o.size || 20;
  ctx.save();
  ctx.font = `${o.weight || 'bold'} ${size}px ${o.font || SANS}`;
  ctx.textAlign = o.align || 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = o.color || '#000';
  const sp = o.spacing || 0;
  let w = ctx.measureText(s).width + sp * (s.length - 1);
  let sx = 1;
  if (o.maxW && w > o.maxW) sx = o.maxW / w;
  ctx.translate(x, y);
  ctx.scale(sx, 1);
  if (sp === 0) ctx.fillText(s, 0, 0);
  else {
    let cx = o.align === 'left' ? 0 : o.align === 'right' ? -w : -w / 2;
    ctx.textAlign = 'left';
    for (const ch of s) {
      ctx.fillText(ch, cx, 0);
      cx += ctx.measureText(ch).width + sp;
    }
  }
  ctx.restore();
}

function screw(ctx, x, y, r) {
  const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, 0.5, x, y, r);
  g.addColorStop(0, '#f0e2b0');
  g.addColorStop(1, '#5a4418');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(40,24,6,0.8)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(x - r * 0.7, y + r * 0.2);
  ctx.lineTo(x + r * 0.7, y - r * 0.2);
  ctx.stroke();
}

function brass(ctx, w, h, seed) {
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, '#c9a24e');
  g.addColorStop(0.5, '#e6c878');
  g.addColorStop(1, '#9a7428');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  paintStreaks(ctx, w, h, { seed, count: 60, color: '#fff6d0', alpha: 0.1, direction: 'x', minLen: 0.2, maxLen: 0.8 });
  paintBlotches(ctx, w, h, { seed: seed + 1, count: 6, color: 'rgba(60,40,10,1)', alpha: 0.18, minR: 0.1, maxR: 0.4 });
}

function region(ctx, name, fn) {
  const r = Array.isArray(name) ? name : DATLAS[name];
  ctx.save();
  ctx.translate(r[0], r[1]);
  ctx.beginPath();
  ctx.rect(0, 0, r[2], r[3]);
  ctx.clip();
  fn(ctx, r[2], r[3]);
  ctx.restore();
}

// --------------------------------------------------------------------------------------------- painters
function paintFuseLabel(ctx, w, h, id) {
  const danger = id === 12;
  // engraved traffolyte: black (red for the one that must not be pulled), the letters cut through to white
  ctx.fillStyle = danger ? '#8a1610' : '#141210';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 2;
  ctx.strokeRect(3, 3, w - 6, h - 6);
  screw(ctx, 10, h / 2, 4.5);
  screw(ctx, w - 10, h / 2, 4.5);
  // the circuit number, large, in a ring
  ctx.strokeStyle = '#efe8d8';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(46, h / 2, 26, 0, Math.PI * 2);
  ctx.stroke();
  text(ctx, String(id), 46, h / 2 + 2, { size: id >= 10 ? 30 : 36, color: '#f4eee0', font: SANS });
  const lines = FUSE_LINES[id];
  const x = 82 + (w - 82 - 20) / 2;
  if (lines.length === 1) text(ctx, lines[0], x, h / 2 + 2, { size: 26, color: '#f4eee0', spacing: 1, maxW: w - 108 });
  else {
    text(ctx, lines[0], x, h * 0.33, { size: 23, color: '#f4eee0', spacing: 1, maxW: w - 108 });
    text(ctx, lines[1], x, h * 0.7, { size: 23, color: '#f4eee0', spacing: 1, maxW: w - 108 });
  }
  // wear
  paintStreaks(ctx, w, h, { seed: 300 + id, count: 12, color: '#fff', alpha: 0.06, direction: 'x', minLen: 0.1, maxLen: 0.4 });
}

function paintCard(ctx, w, h) {
  // a yellowed index card, pinned, written in ink; the sea has been at it from below
  ctx.fillStyle = '#e6dcb8';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(160,60,50,0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 58);
  ctx.lineTo(w, 58);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(80,110,160,0.35)';
  ctx.lineWidth = 1.2;
  for (let y = 98; y < h; y += 40) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  const ink = '#1c2240';
  text(ctx, 'A DECK FWD PASSAGE:', w / 2, 34, { size: 32, color: ink, font: HAND, weight: 'normal', maxW: w - 30 });
  text(ctx, 'CIRCUITS', w / 2, 112, { size: 34, color: ink, font: HAND, weight: 'normal' });
  text(ctx, '3  .  7  .  1', w / 2 - 22, 182, { size: 54, color: ink, font: HAND, weight: 'normal' });
  // the last digit: washed out - a ghost and a run of ink
  ctx.save();
  ctx.globalAlpha = 0.16;
  text(ctx, '1', w / 2 + 92, 184, { size: 54, color: ink, font: HAND, weight: 'normal' });
  ctx.restore();
  // the tide line of the stain: water came up the card from the bottom right
  const rnd = mulberry32(911);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(w * 0.52, h);
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    const x = w * 0.52 + t * w * 0.5;
    const y = h * (0.42 + 0.12 * Math.sin(t * 7) + rnd() * 0.06) - (t > 0.4 && t < 0.7 ? 40 : 0);
    ctx.lineTo(x, y);
  }
  ctx.lineTo(w, h);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, h * 0.3, 0, h);
  g.addColorStop(0, 'rgba(120,90,40,0.38)');
  g.addColorStop(0.08, 'rgba(150,120,60,0.18)');
  g.addColorStop(1, 'rgba(110,80,40,0.3)');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = 'rgba(100,70,30,0.5)';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.restore();
  // ink bled down from the lost digit
  for (let i = 0; i < 26; i++) {
    ctx.fillStyle = `rgba(40,50,90,${0.05 + rnd() * 0.08})`;
    const x = w / 2 + 80 + rnd() * 30;
    const y = 160 + rnd() * 100;
    ctx.beginPath();
    ctx.ellipse(x, y, 3 + rnd() * 8, 6 + rnd() * 14, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  paintBlotches(ctx, w, h, { seed: 912, count: 8, color: 'rgba(120,90,40,1)', alpha: 0.14, minR: 0.05, maxR: 0.2 });
  // the drawing pin
  const pg = ctx.createRadialGradient(w / 2 - 3, 9, 1, w / 2, 12, 10);
  pg.addColorStop(0, '#ff8070');
  pg.addColorStop(1, '#801010');
  ctx.fillStyle = pg;
  ctx.beginPath();
  ctx.arc(w / 2, 12, 9, 0, Math.PI * 2);
  ctx.fill();
}

function paintWirelessSign(ctx, w, h) {
  // enamel: ivory field, a mahogany border, black lettering, a red arrow forward (to the right: the sign is on the
  // port wall, so the bow is to the right of someone reading it)
  ctx.fillStyle = '#2a170c';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#efe5c8';
  ctx.fillRect(8, 8, w - 16, h - 16);
  ctx.strokeStyle = '#8a6a2a';
  ctx.lineWidth = 3;
  ctx.strokeRect(18, 18, w - 36, h - 36);
  text(ctx, 'WIRELESS', w * 0.4, h * 0.42, { size: 76, color: '#16100a', spacing: 6, font: SERIF, maxW: w * 0.62 });
  text(ctx, 'RADIO OFFICE  .  TELEGRAMS', w * 0.4, h * 0.76, { size: 22, color: '#5a3a1a', spacing: 2, maxW: w * 0.62 });
  ctx.fillStyle = '#a3170e';
  const ax = w - 112;
  const ay = h / 2;
  ctx.beginPath();
  ctx.moveTo(ax + 70, ay);
  ctx.lineTo(ax + 18, ay - 46);
  ctx.lineTo(ax + 18, ay - 18);
  ctx.lineTo(ax - 50, ay - 18);
  ctx.lineTo(ax - 50, ay + 18);
  ctx.lineTo(ax + 18, ay + 18);
  ctx.lineTo(ax + 18, ay + 46);
  ctx.closePath();
  ctx.fill();
  paintBlotches(ctx, w, h, { seed: 921, count: 8, color: 'rgba(90,70,40,1)', alpha: 0.1 });
}

function paintShopSign(ctx, w, h) {
  // gilt letters on black glass
  ctx.fillStyle = '#0a0a0c';
  ctx.fillRect(0, 0, w, h);
  const g = ctx.createLinearGradient(0, 20, 0, h - 20);
  g.addColorStop(0, '#f8e3a0');
  g.addColorStop(0.5, '#c8962e');
  g.addColorStop(1, '#f0d488');
  text(ctx, "THE SHIP'S SHOP", w / 2, h * 0.44, { size: 64, color: g, spacing: 8, font: SERIF, maxW: w - 60 });
  text(ctx, 'GIFTS  .  TOBACCO  .  TOILETRIES  .  GOWNS', w / 2, h * 0.82, { size: 18, color: '#c8a050', spacing: 3, maxW: w - 80 });
  ctx.strokeStyle = '#a07a2a';
  ctx.lineWidth = 2;
  ctx.strokeRect(6, 6, w - 12, h - 12);
}

function paintGalley(ctx, w, h) {
  ctx.fillStyle = '#1a120c';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#e8dcc0';
  ctx.fillRect(4, 4, w - 8, h - 8);
  text(ctx, 'GALLEY', w / 2, h * 0.42, { size: 44, color: '#1a120c', spacing: 6, maxW: w - 40 });
  text(ctx, 'CREW ONLY', w / 2, h * 0.8, { size: 15, color: '#5a3a1a', spacing: 3 });
}

function paintWDoor(ctx, w, h) {
  brass(ctx, w, h, 931);
  ctx.strokeStyle = 'rgba(60,36,8,0.9)';
  ctx.lineWidth = 3;
  ctx.strokeRect(5, 5, w - 10, h - 10);
  text(ctx, 'WIRELESS', w / 2, h * 0.4, { size: 44, color: '#24160a', spacing: 5, font: SERIF, maxW: w - 50 });
  text(ctx, 'OFFICERS ONLY', w / 2, h * 0.76, { size: 17, color: '#3a2410', spacing: 3, maxW: w - 50 });
  screw(ctx, 14, h / 2, 5);
  screw(ctx, w - 14, h / 2, 5);
}

function paintCabinPlate(ctx, w, h, label, seed) {
  brass(ctx, w, h, seed);
  ctx.strokeStyle = 'rgba(60,36,8,0.85)';
  ctx.lineWidth = 2;
  ctx.strokeRect(4, 4, w - 8, h - 8);
  text(ctx, label, w / 2, h / 2 + 2, { size: 30, color: '#24160a', spacing: 2, font: SERIF, maxW: w - 20 });
}

function paintStencil(ctx, w, h, s) {
  ctx.fillStyle = '#c8b890';
  ctx.fillRect(0, 0, w, h);
  text(ctx, s, w / 2, h / 2 + 2, { size: 36, color: '#3a2a18', spacing: 6, maxW: w - 30 });
}

function paintLaylight(ctx, w, h) {
  // frosted glass in a leaded grid, lit from above: brighter in the middle, the cames dark
  const g = ctx.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w * 0.75);
  g.addColorStop(0, '#f4f8ec');
  g.addColorStop(1, '#a8b4a0');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const rnd = mulberry32(941);
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = `rgba(255,255,255,${rnd() * 0.12})`;
    ctx.fillRect(rnd() * w, rnd() * h, 2, 2);
  }
  ctx.strokeStyle = '#2a2a24';
  ctx.lineWidth = 7;
  const n = 4;
  for (let i = 0; i <= n; i++) {
    const p = (i / n) * w;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, h);
    ctx.moveTo(0, p);
    ctx.lineTo(w, p);
    ctx.stroke();
  }
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(w / 2, h / 2, w * 0.18, 0, Math.PI * 2);
  ctx.stroke();
}

function paintSpill(ctx, w, h) {
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);
  const g = ctx.createRadialGradient(w / 2, 0, 4, w / 2, 0, h * 1.1);
  g.addColorStop(0, 'rgba(255,214,150,1)');
  g.addColorStop(0.35, 'rgba(200,140,70,0.5)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.save();
  ctx.scale(1.8, 1);
  ctx.translate(-w * 0.22, 0);
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

function paintRoom(ctx, w, h) {
  // the wireless room glimpsed through its open door: warm lamplight, a desk, the set's dials
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#5a3a18');
  g.addColorStop(0.5, '#c88a40');
  g.addColorStop(1, '#3a2410');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(30,18,8,0.8)';
  ctx.fillRect(0, h * 0.62, w, h * 0.38);
  ctx.fillStyle = '#ffd890';
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.arc(40 + i * 38, h * 0.38, 7, 0, Math.PI * 2);
    ctx.fill();
  }
}

function paintLens(ctx, w, h) {
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);
  const g = ctx.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.45, '#d0d0d0');
  g.addColorStop(1, '#202020');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(w / 2, h / 2, w * 0.46, h * 0.46, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#000';
  ctx.lineWidth = 5;
  for (let i = 1; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(0, (i * h) / 4);
    ctx.lineTo(w, (i * h) / 4);
    ctx.stroke();
  }
}

function paintBowl(ctx, w, h) {
  const g = ctx.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.7, '#d8d0c0');
  g.addColorStop(1, '#8a8070');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

function paintPoster(ctx, w, h) {
  // a framed print of the ship in a gilt frame
  ctx.fillStyle = '#6a4a1a';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#c8a050';
  ctx.fillRect(8, 8, w - 16, h - 16);
  const g = ctx.createLinearGradient(0, 20, 0, h - 20);
  g.addColorStop(0, '#5a7a9a');
  g.addColorStop(0.55, '#c8d4d8');
  g.addColorStop(0.56, '#2a4a62');
  g.addColorStop(1, '#14283a');
  ctx.fillStyle = g;
  ctx.fillRect(18, 18, w - 36, h - 70);
  // the liner in profile
  ctx.fillStyle = '#121212';
  ctx.beginPath();
  ctx.moveTo(30, h * 0.6);
  ctx.lineTo(w - 26, h * 0.57);
  ctx.lineTo(w - 44, h * 0.66);
  ctx.lineTo(44, h * 0.67);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#f0ece0';
  ctx.fillRect(70, h * 0.52, w - 130, h * 0.06);
  ctx.fillStyle = '#b02010';
  ctx.fillRect(100, h * 0.4, 22, h * 0.12);
  ctx.fillRect(140, h * 0.4, 22, h * 0.12);
  ctx.fillStyle = '#efe6cc';
  ctx.fillRect(18, h - 52, w - 36, 34);
  text(ctx, 'S.S. MERIDIAN', w / 2, h - 35, { size: 22, color: '#2a1a0a', spacing: 3, font: SERIF, maxW: w - 50 });
}

function paintRules(ctx, w, h) {
  ctx.fillStyle = '#3a1c10';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#ece2c6';
  ctx.fillRect(10, 10, w - 20, h - 20);
  text(ctx, 'BOAT STATIONS', w / 2, 40, { size: 24, color: '#1a120c', spacing: 2, font: SERIF, maxW: w - 40 });
  ctx.fillStyle = 'rgba(30,20,10,0.55)';
  const rnd = mulberry32(951);
  for (let y = 70; y < h - 30; y += 14) ctx.fillRect(24, y, (w - 48) * (0.5 + rnd() * 0.5), 4);
  paintBlotches(ctx, w, h, { seed: 952, count: 6, color: 'rgba(120,90,40,1)', alpha: 0.15 });
}

function paintMakers(ctx, w, h) {
  brass(ctx, w, h, 961);
  text(ctx, 'J. & T. REID', w / 2, h * 0.36, { size: 16, color: '#24160a', font: SERIF, maxW: w - 16 });
  text(ctx, 'GLASGOW', w / 2, h * 0.68, { size: 13, color: '#24160a', font: SERIF, maxW: w - 16 });
}

function paintDoorWood(ctx, w, h) {
  // mahogany with two raised panels (u across, v up)
  const rnd = mulberry32(971);
  ctx.fillStyle = '#5a2a16';
  ctx.fillRect(0, 0, w, h);
  paintStreaks(ctx, w, h, { seed: 972, count: 160, color: '#2a1006', alpha: 0.18, direction: 'y', minLen: 0.3, maxLen: 1, wobble: 6 });
  const panel = (x, y, pw, ph) => {
    ctx.fillStyle = 'rgba(255,190,140,0.12)';
    ctx.fillRect(x, y, pw, 5);
    ctx.fillRect(x, y, 5, ph);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(x, y + ph - 5, pw, 5);
    ctx.fillRect(x + pw - 5, y, 5, ph);
    ctx.fillStyle = `rgba(110,50,24,${0.25 + rnd() * 0.1})`;
    ctx.fillRect(x + 14, y + 14, pw - 28, ph - 28);
  };
  panel(34, 34, w - 68, h * 0.42);
  panel(34, h * 0.52, w - 68, h * 0.42);
}

function paintHam(ctx, w, h) {
  const g = ctx.createRadialGradient(w * 0.4, h * 0.4, 4, w / 2, h / 2, w * 0.6);
  g.addColorStop(0, '#d89a70');
  g.addColorStop(0.6, '#9a4a2a');
  g.addColorStop(1, '#4a1e10');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(240,220,190,0.35)';
  ctx.lineWidth = 3;
  for (let i = -w; i < w * 2; i += 22) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + h, h);
    ctx.moveTo(i + h, 0);
    ctx.lineTo(i, h);
    ctx.stroke();
  }
}

function paintGoods(ctx, w, h, i) {
  const rnd = mulberry32(980 + i);
  const pal = [
    ['#a01c18', '#f0e0b0'], // tobacco tins
    ['#1a3a6a', '#e8d090'], // a box of chocolates
    ['#2a6a3a', '#f4f0e0'], // soap
    ['#e0c8a0', '#6a2a1a'], // postcards
    ['#5a2a6a', '#e8c070'], // scent boxes
    ['#d8a020', '#2a1a10'], // cigarette cartons
    ['#f0ece0', '#1a4a8a'], // toothpowder
    ['#3a2010', '#c8a050'], // souvenir boxes
  ][i];
  ctx.fillStyle = pal[0];
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = pal[1];
  ctx.fillRect(0, h * 0.34, w, h * 0.32);
  for (let k = 0; k < 4; k++) {
    ctx.fillStyle = `rgba(0,0,0,${0.08 + rnd() * 0.1})`;
    ctx.fillRect((k * w) / 4, 0, 2, h);
  }
  text(ctx, ['VIRGINIA', 'CADBURY', 'PEARS', 'MERIDIAN', 'COTY', 'PLAYERS', 'EUTHYMOL', 'SOUVENIR'][i], w / 2, h / 2 + 2, {
    size: 18,
    color: pal[0],
    spacing: 1,
    maxW: w - 12,
  });
}

export function paintDrownedAtlas(ctx, W, H) {
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, W, H);
  for (let id = 1; id <= 12; id++) {
    const i = id - 1;
    region(ctx, [(i % 4) * FUSE_CELL[0], Math.floor(i / 4) * FUSE_CELL[1], FUSE_CELL[0], FUSE_CELL[1]], (c, w, h) => paintFuseLabel(c, w, h, id));
  }
  region(ctx, 'card', paintCard);
  region(ctx, 'wsign', paintWirelessSign);
  region(ctx, 'shop', paintShopSign);
  region(ctx, 'galley', paintGalley);
  region(ctx, 'wdoor', paintWDoor);
  CABIN_DOORS.forEach((d, i) => region(ctx, cabinCell(i),(c, w, h) => paintCabinPlate(c, w, h, d.no, 990 + i)));
  region(ctx, 'wtdoor', (c, w, h) => paintStencil(c, w, h, 'W.T. DOOR  -  KEEP CLEAR'));
  region(ctx, 'laylight', paintLaylight);
  region(ctx, 'spill', paintSpill);
  region(ctx, 'room', paintRoom);
  region(ctx, 'lens', paintLens);
  region(ctx, 'bowl', paintBowl);
  region(ctx, 'white', (c, w, h) => {
    c.fillStyle = '#fff';
    c.fillRect(0, 0, w, h);
  });
  region(ctx, 'black', (c, w, h) => {
    c.fillStyle = '#000';
    c.fillRect(0, 0, w, h);
  });
  region(ctx, 'deckplate', (c, w, h) => {
    brass(c, w, h, 1001);
    text(c, 'A DECK', w / 2, h / 2 + 2, { size: 32, color: '#24160a', spacing: 6, font: SERIF });
  });
  region(ctx, 'poster', paintPoster);
  region(ctx, 'rules', paintRules);
  region(ctx, 'cardB', paintMakers);
  region(ctx, 'doorWood', paintDoorWood);
  region(ctx, 'ham', paintHam);
  region(ctx, 'label', (c, w, h) => {
    c.fillStyle = '#efe6cc';
    c.fillRect(0, 0, w, h);
    text(c, '2/6', w / 2, h / 2, { size: 40, color: '#2a1a0a', font: SERIF });
  });
  for (let i = 0; i < 8; i++) region(ctx, [512 + (i % 4) * 128, 328 + Math.floor(i / 4) * 128, 128, 128], (c, w, h) => paintGoods(c, w, h, i));
}
