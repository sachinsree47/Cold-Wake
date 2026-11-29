// The static room of the Part 3 lift lobby: the carpet floor with its border (cut round the stairwell), the panelled
// walls (mahogany wainscot to the dado rail, cream wallpaper above, a white cornice) with their openings for the
// lift and the exit, the white boarded ceiling with two beams, a damp stain and the dead
// light fittings, the bay at the bow end where the ceiling steps up (BAY) over the tall doors, the casings round the openings, and the short dark vestibule beyond the exit with the staircase
// hall's glow at its far end. Everything is appended to GeoBatches in lobby-local metres (see Lobby.js).
//
//   buildShell(b, g)      b: the static batch (lit materials), g: the glow batch (the additive 'glow' material)
//   wallRect(b, wall, a0, a1, y0, y1, key, o)   a flat strip on a wall face ('port' 'stbd' 'aft' 'bow')
//   bakeShell(b)          baked occlusion into the vertex colours (corners, the floor's edges, the vestibule)

import * as THREE from 'three';
import { TINT } from '../../cabin/build/room.js';
import { latlasRect } from '../paint.js';
import { HZ, H, WT, PORT, STBD, AFT, BOW, DADO, CORNICE, BAY, WELL, LIFT, EXIT, DEAD_LIGHTS } from '../layout.js';

const LA = (n) => latlasRect(n);

/** Wall faces: the plane, the facing of the quad, and which world axis runs along the wall. */
const WALLS = {
  port: { facing: '+z', axis: 'x', plane: PORT, n: 1 },
  stbd: { facing: '-z', axis: 'x', plane: STBD, n: -1 },
  aft: { facing: '+x', axis: 'z', plane: AFT, n: 1 },
  bow: { facing: '-x', axis: 'z', plane: BOW, n: -1 },
};

/** Openings in each wall: [a0, a1, top] along the wall's axis. */
export const OPENINGS = {
  port: [],
  stbd: [[LIFT.open.x0, LIFT.open.x1, LIFT.open.h]],
  aft: [],
  bow: [[EXIT.z - EXIT.w / 2, EXIT.z + EXIT.w / 2, EXIT.h]],
};

/** Flat strip on a wall face from a0..a1 along it and y0..y1, pushed `lift` into the room. */
export function wallRect(b, wall, a0, a1, y0, y1, key, o = {}) {
  if (a1 - a0 < 0.002 || y1 - y0 < 0.002) return;
  const W = WALLS[wall];
  const a = (a0 + a1) / 2;
  const p = W.plane + W.n * (o.lift || 0);
  const cx = W.axis === 'x' ? a : p;
  const cz = W.axis === 'x' ? p : a;
  const { lift, ...rest } = o;
  b.quad(key, W.facing, cx, (y0 + y1) / 2, cz, a1 - a0, y1 - y0, {
    seg: [Math.max(1, Math.ceil((a1 - a0) / 0.8)), Math.max(1, Math.ceil((y1 - y0) / 0.5))],
    ...rest,
  });
}

/** A box standing proud of a wall face: a0..a1 along it, y0..y1, `d0`..`d1` out from the face. */
export function wallBox(b, wall, a0, a1, y0, y1, d0, d1, key, o = {}) {
  const W = WALLS[wall];
  const p0 = W.plane + W.n * d0;
  const p1 = W.plane + W.n * d1;
  if (W.axis === 'x') b.box(key, a0, y0, Math.min(p0, p1), a1, y1, Math.max(p0, p1), o);
  else b.box(key, Math.min(p0, p1), y0, a0, Math.max(p0, p1), y1, a1, o);
}

/** Openings of a wall that lie in a0..a1. */
function openingsIn(wall, a0, a1) {
  return OPENINGS[wall].filter(([g0, g1]) => g0 >= a0 - 1e-6 && g1 <= a1 + 1e-6).sort((x, y) => x[0] - y[0]);
}

/** Solid spans of a wall between its openings. */
function spans(wall, a0, a1) {
  const out = [];
  let s = a0;
  for (const [g0, g1] of openingsIn(wall, a0, a1)) {
    out.push([s, g0]);
    s = g1;
  }
  out.push([s, a1]);
  return out.filter(([x, y]) => y - x > 0.002);
}

/** Wainscot, wallpaper and the trims of one wall from a0 to a1, up to a ceiling `top` high (H, or the bay's). */
function buildWall(b, wall, a0, a1, top = H) {
  const wain = { uv: [0.6, 1.0] };
  const paper = { uv: 0.45 };
  const cornice = top - (H - CORNICE);
  for (const [s0, s1] of spans(wall, a0, a1)) {
    wallRect(b, wall, s0, s1, 0, DADO, 'wainscot', { ...wain, off: [-s0 / 0.6, 0] });
    wallRect(b, wall, s0, s1, DADO, cornice, 'wallpaper', paper);
    // skirting and the dado rail
    wallBox(b, wall, s0, s1, 0, 0.11, 0, 0.022, 'varnish', { uv: 0.5, tint: TINT.skirting, skip: 'ny', grad: [0.7, 1] });
    wallBox(b, wall, s0, s1, DADO - 0.025, DADO + 0.03, 0, 0.03, 'varnish', { uv: 0.5, tint: 0xc8a088 });
  }
  // above each opening
  for (const [g0, g1, h] of openingsIn(wall, a0, a1)) {
    if (h < DADO) wallRect(b, wall, g0, g1, h, DADO, 'wainscot', { ...wain, off: [-g0 / 0.6, 0] });
    wallRect(b, wall, g0, g1, Math.max(h, DADO), cornice, 'wallpaper', paper);
  }
  // the cornice, continuous along the wall
  wallRect(b, wall, a0, a1, cornice, top, 'paint', { tint: TINT.paintWhite, seg: [Math.ceil((a1 - a0) / 0.8), 1] });
  wallBox(b, wall, a0, a1, cornice - 0.03, cornice + 0.02, 0, 0.045, 'paint', { uv: 0.5, tint: TINT.paintWhite });
  wallBox(b, wall, a0, a1, top - 0.05, top, 0, 0.06, 'paint', { uv: 0.5, tint: 0xe8e2d2, skip: 'py' });
}

/** Varnished casing round an opening on a wall face. */
function casing(b, wall, g0, g1, top, w = 0.085, d = 0.028, tint = 0xffffff) {
  wallBox(b, wall, g0 - w, g0, 0, top + w, 0, d, 'varnish', { uv: 0.5, rot: true, tint, skip: 'ny' });
  wallBox(b, wall, g1, g1 + w, 0, top + w, 0, d, 'varnish', { uv: 0.5, rot: true, tint, skip: 'ny' });
  wallBox(b, wall, g0 - w, g1 + w, top, top + w, 0, d, 'varnish', { uv: 0.5, tint });
  // a plinth block at the foot of each side
  wallBox(b, wall, g0 - w - 0.008, g0 + 0.002, 0, 0.16, 0, d + 0.008, 'varnish', { uv: 0.5, tint: TINT.skirting, skip: 'ny' });
  wallBox(b, wall, g1 - 0.002, g1 + w + 0.008, 0, 0.16, 0, d + 0.008, 'varnish', { uv: 0.5, tint: TINT.skirting, skip: 'ny' });
}

// ------------------------------------------------------------------------------------------ floor

function floorRect(b, key, x0, x1, z0, z1, o = {}) {
  if (x1 - x0 < 0.002 || z1 - z0 < 0.002) return;
  b.quad(key, '+y', (x0 + x1) / 2, o.y || 0, (z0 + z1) / 2, x1 - x0, z1 - z0, {
    uv: 0.55,
    seg: [Math.max(1, Math.ceil((x1 - x0) / 0.7)), Math.max(1, Math.ceil((z1 - z0) / 0.7))],
    ...o,
  });
}

/** A runner strip on the floor: along x (dir 'x') or along z, its pattern band across its width. */
function border(b, x0, x1, z0, z1, dir, y) {
  const w = dir === 'x' ? z1 - z0 : x1 - x0;
  const len = dir === 'x' ? x1 - x0 : z1 - z0;
  if (len < 0.05) return;
  const zc = (z0 + z1) / 2;
  const xc = (x0 + x1) / 2;
  if (dir === 'x') {
    b.quad('runner', '+y', xc, y, zc, len, w, { uv: [0.5, w], off: [0, (zc + w / 2) / w], seg: [Math.ceil(len / 0.7), 1] });
  } else {
    b.quad('runner', '+y', xc, y, zc, w, len, { uv: [0.5, w], rot: true, off: [0, -(xc - w / 2) / w], seg: [1, Math.ceil(len / 0.7)] });
  }
}

function buildFloor(b) {
  // carpet over every cell of the grid except the stairwell
  const xs = [AFT, WELL.x0, WELL.x1, BOW];
  const zs = [PORT, WELL.z0, WELL.z1, STBD];
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      if (i === 1 && j === 1) continue;
      floorRect(b, 'carpet', xs[i], xs[i + 1], zs[j], zs[j + 1]);
    }
  }
  // the border: a runner band inset from the walls, and round the well
  const ins = 0.12;
  const bw = 0.3;
  const y = 0.003;
  const y2 = 0.0036;
  border(b, BOW - ins - bw, BOW - ins, PORT + ins, STBD - ins, 'z', y);
  border(b, AFT + ins, BOW - ins - bw, STBD - ins - bw, STBD - ins, 'x', y2);
  border(b, WELL.x1 + ins, BOW - ins - bw, PORT + ins, PORT + ins + bw, 'x', y2);
  border(b, AFT + ins, AFT + ins + bw, WELL.z1 + ins, STBD - ins - bw, 'z', y);
  border(b, AFT + ins + bw, WELL.x1 + ins, WELL.z1 + ins, WELL.z1 + ins + bw, 'x', y2);
  border(b, WELL.x1 + ins, WELL.x1 + ins + bw, PORT + ins, WELL.z1 + ins + bw, 'z', y);
  // a worn brass threshold strip at the exit and the landing sill of the lift
  b.box('metal', BOW - 0.02, 0, EXIT.z - EXIT.w / 2, BOW + WT, 0.01, EXIT.z + EXIT.w / 2, { tint: TINT.brass, skip: 'ny' });
  b.box('metal', LIFT.open.x0, 0, STBD - 0.02, LIFT.open.x1, 0.012, STBD + 0.06, { tint: 0x9a8a6a, skip: 'ny' });
}

// ------------------------------------------------------------------------------------------ ceiling

function buildCeiling(b) {
  const bx = BAY.x0;
  b.quad('ceiling', '-y', (AFT + bx) / 2, H, 0, bx - AFT, HZ * 2, { uv: 0.6, seg: [Math.ceil((bx - AFT) / 0.65), 9] });
  // the bay over the doors to the grand staircase: its ceiling, the step up to it (a painted fascia with a moulding
  // at its top), the cornice round it
  b.quad('ceiling', '-y', (bx + BOW) / 2, BAY.h, 0, BOW - bx, HZ * 2, { uv: 0.6, off: [0.31, 0], seg: [3, 9] });
  b.quad('paint', '+x', bx, (H + BAY.h) / 2, 0, HZ * 2, BAY.h - H, { tint: TINT.paintWhite, seg: [8, 2] });
  b.box('paint', bx, BAY.h - 0.06, PORT, bx + 0.07, BAY.h, STBD, { uv: 0.5, tint: 0xe8e2d2, skip: 'py' });
  b.box('paint', bx, H - 0.02, PORT, bx + 0.05, H + 0.03, STBD, { uv: 0.5, tint: TINT.paintWhite });
  for (const x of [-1.95, 2.05]) {
    b.box('paint', x - 0.08, H - 0.11, PORT, x + 0.08, H, STBD, { uv: 0.5, tint: TINT.paintWhite, skip: 'py', grad: [0.85, 1] });
  }
  // a damp stain spreading from above the lift
  b.quad('latlas', '-y', 0.9, H - 0.003, 1.9, 1.3, 1.2, { rect: LA('stain'), spin: 0.4 });
  // the dead fittings of the main lighting: frosted bowls on brass roses, one hanging askew on its chain
  for (const [i, L] of DEAD_LIGHTS.entries()) {
    b.cyl('metal', 0.07, [L.x, H - 0.03, L.z], [L.x, H, L.z], { tint: TINT.brass, seg: 10 });
    const drop = i === 0 ? 0.32 : 0.05;
    const tilt = i === 0 ? 0.22 : 0;
    if (drop > 0.1) {
      for (let k = 0; k < 3; k++) b.cyl('metal', 0.004, [L.x, H - 0.03, L.z], [L.x + Math.sin(tilt) * drop + (k - 1) * 0.04, H - drop, L.z + (k - 1) * 0.035], { tint: TINT.brass, seg: 3 });
    }
    const bowl = new THREE.SphereGeometry(0.17, 12, 5, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
    b.geo('paint', bowl, { at: [L.x + Math.sin(tilt) * drop, H - drop, L.z], rot: [0, 0, tilt], scale: [1, 0.55, 1], tint: 0xd8d2c4 });
    b.geo('metal', new THREE.TorusGeometry(0.17, 0.008, 4, 16), { at: [L.x + Math.sin(tilt) * drop, H - drop, L.z], rot: [Math.PI / 2, 0, tilt], tint: TINT.brass });
  }
}

// ------------------------------------------------------------------------------------------ the vestibule

/** Beyond the exit: a short dark passage to the staircase hall, its far end a glow. */
function buildVestibule(b, g) {
  const x0 = BOW + WT;
  const x1 = EXIT.hallX;
  const hz = EXIT.w / 2 + 0.05;
  const hh = EXIT.h + 0.25; // (the vestibule is as tall as the doorway, and a little more)
  b.quad('carpet', '+y', (x0 + x1) / 2, 0, EXIT.z, x1 - x0, hz * 2, { uv: 0.55, seg: [3, 2] });
  border(b, x0, x1, EXIT.z - 0.38, EXIT.z + 0.38, 'x', 0.003);
  for (const s of [-1, 1]) {
    const z = EXIT.z + s * hz;
    const facing = s > 0 ? '-z' : '+z';
    b.quad('wainscot', facing, (x0 + x1) / 2, DADO / 2, z, x1 - x0, DADO, { uv: [0.6, 1.0], seg: [2, 1] });
    b.quad('wallpaper', facing, (x0 + x1) / 2, (DADO + hh) / 2, z, x1 - x0, hh - DADO, { uv: 0.45, seg: [2, 2] });
  }
  b.quad('ceiling', '-y', (x0 + x1) / 2, hh, EXIT.z, x1 - x0, hz * 2, { uv: 0.6, seg: [2, 2] });
  // the reveals through the bow wall
  for (const s of [-1, 1]) b.box('varnish', BOW, 0, EXIT.z + s * (EXIT.w / 2) - (s > 0 ? 0 : 0.02), x0, EXIT.h, EXIT.z + s * (EXIT.w / 2) + (s > 0 ? 0.02 : 0), { uv: 0.5, rot: true, tint: 0x8a6050 });
  b.box('varnish', BOW, EXIT.h, EXIT.z - EXIT.w / 2, x0, EXIT.h + 0.02, EXIT.z + EXIT.w / 2, { uv: 0.5, tint: 0x8a6050 });
  // the far end: the staircase hall's light (unlit, additive) on a dark backing, and its spill on the floor
  b.quad('paint', '-x', x1 + 0.01, hh / 2, EXIT.z, hz * 2, hh, { tint: 0x0c0806 });
  g.quad('glow', '-x', x1, hh / 2, EXIT.z, hz * 2, hh, { rect: LA('hallGlow') });
  g.quad('glow', '+y', x1 - 0.55, 0.006, EXIT.z, 1.1, hz * 2, { rect: LA('spill'), tint: 0x9a7a50 });
}

// ------------------------------------------------------------------------------------------ the shell

/** Builds the static room into batch `b`; the hall glow goes into `g` (its own additive material). */
export function buildShell(b, g) {
  buildFloor(b);
  buildWall(b, 'port', AFT, BAY.x0);
  buildWall(b, 'port', BAY.x0, BOW, BAY.h);
  buildWall(b, 'stbd', AFT, BAY.x0);
  buildWall(b, 'stbd', BAY.x0, BOW, BAY.h);
  buildWall(b, 'aft', PORT, STBD);
  buildWall(b, 'bow', PORT, STBD, BAY.h);
  buildCeiling(b);
  // the exit's casing (the lift has its own surround, build/shaft.js)
  casing(b, 'bow', EXIT.z - EXIT.w / 2, EXIT.z + EXIT.w / 2, EXIT.h, 0.1, 0.032);
  buildVestibule(b, g);
}

/** Baked occlusion: darker into the corners and along the floor's edges; the vestibule fades toward the glow. */
export function bakeShell(b) {
  const smooth = (e0, e1, v) => {
    const t = Math.min(1, Math.max(0, (v - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  };
  b.shade((x, y, z) => {
    if (z > STBD + 0.004 || (y > H + 0.05 && z > STBD - 0.8 && x < BAY.x0 - 0.01) || (y < -0.35 && z > STBD - 0.8 && x > -0.8 && x < 2.0)) return 0.9; // the lift well and its landings
    if (x > BOW + 0.01) return 0.55; // the vestibule
    if (y < -0.02) return 0.22 + 0.78 * smooth(-2.2, 0, y); // down the stairwell and the shaft: darker the deeper
    const dx = Math.min(x - AFT, BOW - x);
    const dz = Math.min(z - PORT, STBD - z);
    const toWall = Math.max(0, Math.min(dx, dz));
    const vert = Math.min(Math.max(y, 0), Math.max((x >= BAY.x0 - 0.01 ? BAY.h : H) - y, 0)) * 1.3;
    return 0.68 + 0.32 * smooth(0, 0.35, Math.max(toWall, vert));
  });
}
