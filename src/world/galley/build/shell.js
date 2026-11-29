// The static passage of the Part 5 set: the linoleum floor and its runner, the four walls (mahogany dado, cream
// panelling, white cornice) with their openings, the casings, the brass handrail, the white boarded ceiling with its
// deck beams, the pipes and cable tray along it and the lamp fittings (the two that still burn get their globes from
// PassageLights). Appended to GeoBatches in passage-local metres (see GalleyPassage.js).
//
//   buildShell(b)            the passage
//   OPENINGS                 per wall: [{ a0, a1, y0, y1 }] (along the wall's axis)
//   bakePassage(b)           baked occlusion, soot and scorching into the vertex colours (heavier toward the fire)
//   heatAt(x, y, z)          0..1: how much fire this point has had (soot / scorch / blistering)

import * as THREE from 'three';
import { TINT } from '../../cabin/build/room.js';
import { wallRect, wallBox, solidPieces, spans } from './geo.js';
import {
  L, HZ, H, WT, PORT, STBD, AFT, BOW, DADO, CORNICE, RAIL, STAIR_DOORS, PANTRY, RECESS, HATCH, GDOOR, COUNTER, BH, WDOOR, LAMPS, PIPES, GAL, BENCH,
} from '../layout.js';

export const OPENINGS = {
  port: [
    { a0: PANTRY.x0, a1: PANTRY.x1, y0: 0, y1: PANTRY.h },
    { a0: RECESS.x0, a1: RECESS.x1, y0: RECESS.y0, y1: RECESS.y1 },
  ],
  stbd: [
    { a0: HATCH.x0, a1: HATCH.x1, y0: HATCH.y0, y1: HATCH.y1 },
    { a0: GDOOR.x0, a1: GDOOR.x1, y0: 0, y1: GDOOR.height },
  ],
  aft: [{ a0: STAIR_DOORS.z - STAIR_DOORS.w / 2, a1: STAIR_DOORS.z + STAIR_DOORS.w / 2, y0: 0, y1: STAIR_DOORS.h }],
  bow: [{ a0: WDOOR.z - WDOOR.w / 2, a1: WDOOR.z + WDOOR.w / 2, y0: 0, y1: 2.3 }],
};

const smooth = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const d3 = (x, y, z, p) => Math.hypot(x - p[0], y - p[1], z - p[2]);

/** 0..1: how much fire this point has had. The doorway fire and the galley (its door and hatch) on the aft side. */
export function heatAt(x, y, z) {
  if (z > STBD + 0.02 && x > GAL.x0 - 0.05 && x < GAL.x1 + 0.05) return 1; // inside the galley: everything
  if (x > BH.x1 - 0.005) return 0.7 * Math.exp(-d3(x, y, z, [BH.x1, 1.7, 0]) / 0.55); // beyond: only round the doorway
  const door = Math.exp(-d3(x, y, z, [BH.x0, 1.55, 0]) / 1.45);
  const gdoor = Math.exp(-d3(x, y, z, [(GDOOR.x0 + GDOOR.x1) / 2, 1.85, STBD]) / 1.25);
  const hatch = 0.75 * Math.exp(-d3(x, y, z, [(HATCH.x0 + HATCH.x1) / 2, 1.75, STBD]) / 1.05);
  return Math.min(1, Math.max(door, gdoor, hatch));
}

/** Soot and scorch as a brightness multiplier: worse high up and toward the fire; the ceiling stained all along. */
function sootK(x, y, z) {
  const heat = heatAt(x, y, z);
  const up = smooth(0.7, H, y);
  const along = x < BH.x ? smooth(0, 11, x) : 0.15;
  const k = heat * (0.4 + 0.65 * up) + up * along * 0.42;
  return 1 - Math.min(0.9, k);
}

function band(b, wall, p, key, o) {
  if (p.y1 - p.y0 > 0.002) wallRect(b, wall, p.a0, p.a1, p.y0, p.y1, key, o);
}

/** Wainscot, panelling and cornice of one wall, with its openings; skirting and dado rail along the solid spans. */
function buildWall(b, wall, a0, a1, extraGaps = []) {
  const wain = { uv: [0.6, 1.0] };
  const panel = { uv: [0.9, 1.3], off: [0, -DADO / 1.3] };
  for (const p of solidPieces(a0, a1, H, OPENINGS[wall])) {
    band(b, wall, { ...p, y1: Math.min(p.y1, DADO) }, 'wainscot', wain);
    band(b, wall, { ...p, y0: Math.max(p.y0, DADO), y1: Math.min(p.y1, CORNICE) }, 'wall', panel);
    band(b, wall, { ...p, y0: Math.max(p.y0, CORNICE) }, 'paint', { tint: TINT.paintWhite, step: 0.5 });
  }
  const doorGaps = OPENINGS[wall].filter((o) => o.y0 < 0.05).map((o) => [o.a0 - 0.09, o.a1 + 0.09]);
  for (const [s0, s1] of spans(a0, a1, [...doorGaps, ...extraGaps])) {
    wallBox(b, wall, s0, s1, 0, 0.12, 0, 0.024, 'wood', { uv: 0.5, tint: TINT.skirting, skip: 'ny', grad: [0.7, 1] });
  }
  const dadoGaps = OPENINGS[wall].filter((o) => o.y0 < DADO + 0.04).map((o) => [o.a0 - 0.09, o.a1 + 0.09]);
  for (const [s0, s1] of spans(a0, a1, [...dadoGaps, ...extraGaps])) {
    wallBox(b, wall, s0, s1, DADO - 0.022, DADO + 0.028, 0, 0.032, 'wood', { uv: 0.5, tint: 0xc8a088 });
  }
  // the cornice moulding, continuous
  wallBox(b, wall, a0, a1, CORNICE - 0.03, CORNICE + 0.02, 0, 0.045, 'paint', { uv: 0.5, tint: TINT.paintWhite });
}

/** Varnished casing round an opening on a wall face (top: the opening's top; y0 > 0 for a hatch). */
export function casing(b, wall, g0, g1, y0, top, w = 0.08, d = 0.028, tint = 0xffffff) {
  wallBox(b, wall, g0 - w, g0, y0 > 0 ? y0 - w : 0, top + w, 0, d, 'wood', { uv: 0.5, rot: true, tint, skip: y0 > 0 ? '' : 'ny' });
  wallBox(b, wall, g1, g1 + w, y0 > 0 ? y0 - w : 0, top + w, 0, d, 'wood', { uv: 0.5, rot: true, tint, skip: y0 > 0 ? '' : 'ny' });
  wallBox(b, wall, g0 - w, g1 + w, top, top + w, 0, d, 'wood', { uv: 0.5, tint });
  if (y0 > 0) wallBox(b, wall, g0 - w, g1 + w, y0 - w, y0, 0, d, 'wood', { uv: 0.5, tint });
}

function buildFloor(b) {
  b.quad('lino', '+y', L / 2, 0, 0, L, HZ * 2, { uv: 0.6, seg: [Math.ceil(L / 0.5), 6] });
  // the runner down the middle, cut at the bulkhead; burnt short of it
  const w = 0.84;
  for (const [x0, x1] of [[0.12, BH.x0 - 0.32], [BH.x1 + 0.06, BOW - 0.12]]) {
    const len = x1 - x0;
    b.quad('runner', '+y', (x0 + x1) / 2, 0.004, 0, len, w, { uv: [0.5, w], off: [0, w / 2 / w], seg: [Math.ceil(len / 0.4), 2] });
  }
  // brass threshold strips at the stair doors and the wireless door
  b.box('brass', AFT, 0, -STAIR_DOORS.w / 2, AFT + 0.06, 0.008, STAIR_DOORS.w / 2, { tint: TINT.brass, skip: 'ny' });
  b.box('brass', BOW - 0.05, 0, WDOOR.z - WDOOR.w / 2, BOW, 0.008, WDOOR.z + WDOOR.w / 2, { tint: TINT.brass, skip: 'ny' });
}

function buildCeiling(b) {
  b.quad('ceiling', '-y', L / 2, H, 0, L, HZ * 2, { uv: 0.6, seg: [Math.ceil(L / 0.45), 6] });
  // deck beams across
  for (let x = 1.5; x < L - 0.5; x += 2.25) {
    if (Math.abs(x - BH.x) < 0.5) continue;
    b.box('paint', x - 0.065, H - 0.1, PORT, x + 0.065, H, STBD, { uv: 0.5, tint: TINT.paintWhite, skip: 'py', grad: [0.85, 1], sz: 4 });
  }
  // the pipes along the port side (through the bulkhead, with collars), brackets; a cable tray to starboard
  for (const p of PIPES) {
    b.cyl('paint', p.r, [0.02, p.y, p.z], [L - 0.02, p.y, p.z], { seg: 8, segL: 36, tint: p.tint });
    for (let x = 0.9; x < L; x += 1.2) b.box('paint', x - 0.02, p.y, p.z - p.r - 0.01, x + 0.02, H, p.z + p.r + 0.01, { tint: 0x4a4a48, skip: 'py' });
    for (const s of [-1, 1]) b.cyl('paint', p.r + 0.018, [BH.x + s * 0.07, p.y, p.z], [BH.x + s * 0.1, p.y, p.z], { seg: 8, tint: 0x5a5a56 });
  }
  const tz = STBD - 0.32;
  b.box('paint', 0.05, H - 0.07, tz - 0.12, L - 0.05, H - 0.055, tz + 0.12, { tint: 0x5a5a56, skip: 'py' });
  for (let x = 0.6; x < L; x += 1.5) b.box('paint', x - 0.015, H - 0.07, tz - 0.13, x + 0.015, H, tz - 0.115, { tint: 0x4a4a48 });
  // the cables in the tray
  for (let i = 0; i < 3; i++) b.cyl('paint', 0.012, [0.05, H - 0.04, tz - 0.07 + i * 0.06], [L - 0.05, H - 0.04, tz - 0.07 + i * 0.06], { seg: 5, segL: 30, tint: 0x2a2a28 });
  // the lamp fittings: frosted bowls on brass roses; one hanging askew on its cable
  for (const lamp of LAMPS) {
    b.cyl('brass', 0.07, [lamp.x, H - 0.03, 0], [lamp.x, H, 0], { tint: TINT.brass, seg: 10 });
    if (lamp.alive) continue; // the globes that burn are PassageLights' own
    const drop = lamp.hanging ? 0.4 : 0.05;
    const tilt = lamp.hanging ? 0.5 : 0;
    const cx = lamp.x + Math.sin(tilt) * drop * 0.6;
    if (lamp.hanging) b.cyl('paint', 0.005, [lamp.x, H - 0.03, 0], [cx, H - drop, 0.03], { seg: 3, tint: 0x1a1a18 });
    const bowl = new THREE.SphereGeometry(0.16, 12, 5, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
    b.geo('paint', bowl, { at: [cx, H - drop, 0], rot: [0.2 * tilt, 0, tilt], scale: [1, 0.55, 1], tint: 0xcfc8b8 });
    b.geo('brass', new THREE.TorusGeometry(0.16, 0.008, 4, 16), { at: [cx, H - drop, 0], rot: [Math.PI / 2 + 0.2 * tilt, 0, tilt], tint: TINT.brass });
  }
}

/** The brass handrail on brackets along both walls, broken at the openings, the bulkhead and the counter. */
function buildRail(b) {
  const z = HZ - RAIL.off;
  const runs = {
    port: spans(AFT + 0.25, BOW - 0.25, [[PANTRY.x0 - 0.12, PANTRY.x1 + 0.12], [RECESS.x0 - 0.1, RECESS.x1 + 0.12], [BH.x0 - 0.12, BH.x1 + 0.12]]),
    stbd: spans(AFT + 0.25, BOW - 0.25, [[COUNTER.x0 - 0.1, COUNTER.x1 + 0.1], [GDOOR.x0 - 0.12, GDOOR.x1 + 0.12], [BH.x0 - 0.12, BH.x1 + 0.12], [BENCH.x0 - 0.05, BENCH.x1 + 0.05]]),
  };
  for (const [wall, list] of Object.entries(runs)) {
    const s = wall === 'port' ? -1 : 1;
    for (const [x0, x1] of list) {
      b.cyl('brass', RAIL.r, [x0, RAIL.y, s * z], [x1, RAIL.y, s * z], { seg: 8, segL: Math.max(1, Math.ceil((x1 - x0) / 0.6)), tint: TINT.brass });
      for (const x of [x0 + 0.04, x1 - 0.04]) b.geo('brass', new THREE.SphereGeometry(RAIL.r * 1.25, 8, 6), { at: [x, RAIL.y, s * z], tint: TINT.brass });
      const n = Math.max(1, Math.round((x1 - x0) / 1.1));
      for (let i = 0; i <= n; i++) {
        const x = x0 + 0.1 + ((x1 - x0 - 0.2) * i) / n;
        b.cyl('brass', 0.008, [x, RAIL.y - 0.035, s * HZ], [x, RAIL.y - 0.035, s * (z - 0.005)], { seg: 5, tint: TINT.brass });
        b.cyl('brass', 0.008, [x, RAIL.y - 0.035, s * (z - 0.005)], [x, RAIL.y - 0.005, s * z], { seg: 5, tint: TINT.brass });
        b.cyl('brass', 0.024, [x, RAIL.y - 0.035, s * HZ], [x, RAIL.y - 0.035, s * (HZ - 0.01)], { seg: 8, tint: TINT.brass });
      }
    }
  }
}

export function buildShell(b) {
  buildFloor(b);
  buildWall(b, 'port', AFT, BOW);
  buildWall(b, 'stbd', AFT, BOW, [[COUNTER.x0, COUNTER.x1]]);
  buildWall(b, 'aft', PORT, STBD);
  buildWall(b, 'bow', PORT, STBD);
  buildCeiling(b);
  buildRail(b);
  // casings: the pantry, the galley door, the stair doors, the wireless door (with its transom); the hatch's frame
  casing(b, 'port', PANTRY.x0, PANTRY.x1, 0, PANTRY.h);
  casing(b, 'stbd', GDOOR.x0, GDOOR.x1, 0, GDOOR.height, 0.08, 0.028, 0x7a5a50);
  casing(b, 'stbd', HATCH.x0, HATCH.x1, HATCH.y0, HATCH.y1, 0.07, 0.024, 0x8a6a60);
  casing(b, 'aft', STAIR_DOORS.z - STAIR_DOORS.w / 2, STAIR_DOORS.z + STAIR_DOORS.w / 2, 0, STAIR_DOORS.h, 0.1, 0.032);
  casing(b, 'bow', WDOOR.z - WDOOR.w / 2, WDOOR.z + WDOOR.w / 2, 0, 2.3, 0.085, 0.03);
  // reveals through the starboard wall at the hatch and the galley door (wood at the hatch, plaster at the door)
  const z0 = STBD;
  const z1 = STBD + WT;
  for (const x of [HATCH.x0, HATCH.x1]) b.box('wood', x - (x === HATCH.x0 ? 0.02 : 0), HATCH.y0, z0, x + (x === HATCH.x0 ? 0 : 0.02), HATCH.y1, z1, { uv: 0.5, tint: 0x6a4a40 });
  b.box('wood', HATCH.x0, HATCH.y1, z0, HATCH.x1, HATCH.y1 + 0.02, z1, { uv: 0.5, tint: 0x6a4a40 });
  for (const x of [GDOOR.x0, GDOOR.x1]) b.box('paint', x - (x === GDOOR.x0 ? 0.02 : 0), 0, z0, x + (x === GDOOR.x0 ? 0 : 0.02), GDOOR.height, z1, { tint: 0x8a8070 });
  b.box('paint', GDOOR.x0, GDOOR.height, z0, GDOOR.x1, GDOOR.height + 0.02, z1, { tint: 0x8a8070 });
  b.box('brass', GDOOR.x0, 0, z0, GDOOR.x1, 0.012, z1, { tint: 0x8a7a5a, skip: 'ny' });
}

/** Baked occlusion and fire damage into the passage's vertex colours (everything aft of the bow wall). */
export function bakePassage(b) {
  b.shade((x, y, z) => {
    if (x < AFT - 0.02 || x > BOW + 0.02) return 1;
    if (z > STBD + 0.02 && x > GAL.x0 - 0.05 && x < GAL.x1 + 0.05) return 1; // the galley bakes itself
    const dx = Math.min(x - AFT, BOW - x, Math.abs(x - BH.x) + 0.05);
    const dz = Math.min(z - PORT, STBD - z);
    const toWall = Math.max(0, Math.min(dx, dz));
    const vert = Math.min(Math.max(y, 0), Math.max(H - y, 0)) * 1.4;
    const ao = 0.7 + 0.3 * smooth(0, 0.3, Math.max(toWall, vert));
    return ao * sootK(x, y, z);
  });
}
