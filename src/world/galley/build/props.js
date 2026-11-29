// The fittings and the knocked-about things of the Part 5 passage, aft to bow: the glazed doors to the grand
// staircase (shut; its gold light and the water behind the glass), the pantry door, the notice board askew, the fire
// hose recess (its FIRE stencil, the nozzle's hook, the reel's bracket), the fire main with the valve body, the fire
// bucket, the overturned tea trolley and its broken china, the serving hatch's counter and its jammed shutter, the
// galley door hanging off one hinge, the GALLEY board, soot and scorch; beyond the bulkhead the bench, the lifebelt,
// the WIRELESS sign and the wireless room's doorway (its transom, the room's lamplight, the spill under the door).
// The moving pieces (the reel and hose, the valve wheel, the two doors) are their own classes.
//
//   buildProps(b, g, rng)     b: the static batch; g: the glow batch (additive 'glow' material)
//   GDOOR_LEAF                the hanging galley door's footprint for the collider { x0, x1, z0, z1 }

import * as THREE from 'three';
import { TINT } from '../../cabin/build/room.js';
import { gatlasRect } from '../paint.js';
import { wallRect, wallBox } from './geo.js';
import {
  H, WT, PORT, STBD, AFT, BOW, STAIR_DOORS, PANTRY, NOTICE, RECESS, REEL, HOOK, VALVE, RISER, BUCKET, HATCH, SHUTTER, COUNTER, GDOOR, GDOOR_SWING,
  BH, BENCH, LIFEBELT, WSIGN, WDOOR, TROLLEY, GAL,
} from '../layout.js';

const R = (n, i) => gatlasRect(n, i);
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const mat = (x, y, z, rx = 0, ry = 0, rz = 0, order = 'XYZ') => new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, order)), _s.set(1, 1, 1));

// ------------------------------------------------------------------------------------------ crockery

const WHITE = 0xf2efe6;
function plate(b, m, r = 0.11, tint = WHITE) {
  b.geo('paint', new THREE.LatheGeometry([[0.001, 0], [r * 0.6, 0.002], [r * 0.7, 0.008], [r, 0.016], [r * 0.98, 0.02], [r * 0.68, 0.012], [0.001, 0.01]].map(([a, c]) => new THREE.Vector2(a, c)), 14), { matrix: m, tint });
}
function cup(b, m, tint = WHITE) {
  b.geo('paint', new THREE.LatheGeometry([[0.001, 0], [0.028, 0.002], [0.04, 0.03], [0.044, 0.062], [0.04, 0.062], [0.036, 0.034], [0.001, 0.01]].map(([a, c]) => new THREE.Vector2(a, c)), 10), { matrix: m, tint });
  const h = new THREE.TorusGeometry(0.016, 0.004, 4, 8, Math.PI * 1.2);
  b.geo('paint', h, { matrix: m.clone().multiply(mat(0.046, 0.034, 0, 0, 0, -Math.PI * 0.6)), tint });
}
function shards(b, rng, x, z, n, spread = 0.25, y = 0) {
  for (let i = 0; i < n; i++) {
    const s = rng.range(0.015, 0.045);
    const g = new THREE.TetrahedronGeometry(s);
    g.scale(1, 0.2, 1.3);
    b.geo('paint', g, { at: [x + rng.range(-spread, spread), y + 0.004, z + rng.range(-spread, spread)], rot: [0, rng.range(0, 6.28), 0], tint: WHITE });
  }
}

// ------------------------------------------------------------------------------------------ aft end

function stairDoors(b, g) {
  const half = STAIR_DOORS.w / 2;
  const h = STAIR_DOORS.h;
  // what is beyond: a dark backing and the staircase's light (unlit, additive) seen through the glass
  b.quad('paint', '+x', AFT - 0.16, h / 2, STAIR_DOORS.z, STAIR_DOORS.w, h, { tint: 0x080504 });
  g.quad('glow', '+x', AFT - 0.14, h / 2 + 0.02, STAIR_DOORS.z, STAIR_DOORS.w, h, { rect: R('stairGlass', 2), tint: 0xb89060 });
  // reveals through the aft wall
  for (const s of [-1, 1]) b.box('wood', AFT - WT, 0, s * half - (s > 0 ? 0 : 0.02), AFT, h, s * half + (s > 0 ? 0.02 : 0), { uv: 0.5, rot: true, tint: 0x8a6050 });
  b.box('wood', AFT - WT, h, -half, AFT, h + 0.02, half, { uv: 0.5, tint: 0x8a6050 });
  // two glazed leaves: mahogany frames, a glass panel each, brass push plates and handles
  const x0 = AFT + 0.006;
  const x1 = AFT + 0.05;
  for (const s of [-1, 1]) {
    const za = s < 0 ? -half + 0.004 : 0.004;
    const zb = s < 0 ? -0.004 : half - 0.004;
    const st = 0.085;
    b.box('wood', x0, 0.005, za, x1, h - 0.005, za + st, { uv: 0.5, rot: true, tint: 0xa06a50 });
    b.box('wood', x0, 0.005, zb - st, x1, h - 0.005, zb, { uv: 0.5, rot: true, tint: 0xa06a50 });
    b.box('wood', x0, h - 0.12, za + st, x1, h - 0.005, zb - st, { uv: 0.5, tint: 0xa06a50 });
    b.box('wood', x0, 0.005, za + st, x1, 0.34, zb - st, { uv: 0.5, tint: 0xa06a50 });
    b.box('wood', x0, 1.02, za + st, x1, 1.07, zb - st, { uv: 0.5, tint: 0xa06a50 }); // glazing bar
    b.quad('glass', '+x', (x0 + x1) / 2, (0.34 + h - 0.12) / 2, (za + zb) / 2, zb - za - st * 2, h - 0.12 - 0.34);
    const hz = s < 0 ? zb - 0.12 : za + 0.12;
    b.box('brass', x1, 0.95, hz - 0.035, x1 + 0.004, 1.25, hz + 0.035, { tint: TINT.brass });
    b.cyl('brass', 0.012, [x1 + 0.004, 1.1, hz], [x1 + 0.06, 1.1, hz], { seg: 6, tint: TINT.brass });
    b.geo('brass', new THREE.SphereGeometry(0.026, 8, 6), { at: [x1 + 0.065, 1.1, hz], tint: TINT.brass });
  }
}

function pantryDoor(b) {
  const z = PORT + 0.002;
  const w = PANTRY.x1 - PANTRY.x0 - 0.01;
  b.box('wood', PANTRY.x0 + 0.005, 0.005, PORT - 0.05, PANTRY.x1 - 0.005, PANTRY.h - 0.005, PORT - 0.005, { uv: 0.5, rot: true, tint: 0x6a3a24, skip: 'pz' });
  b.quad('atlas', '+z', (PANTRY.x0 + PANTRY.x1) / 2, PANTRY.h / 2, z - 0.005, w, PANTRY.h - 0.01, { rect: R('doorPanel', 2) });
  b.geo('brass', new THREE.SphereGeometry(0.03, 8, 6), { at: [PANTRY.x1 - 0.09, 1.0, PORT + 0.05], tint: TINT.brass });
  b.cyl('brass', 0.01, [PANTRY.x1 - 0.09, 1.0, PORT], [PANTRY.x1 - 0.09, 1.0, PORT + 0.05], { seg: 6, tint: TINT.brass });
  b.quad('atlas', '+z', (PANTRY.x0 + PANTRY.x1) / 2, 1.58, z + 0.002, 0.26, 0.065, { rect: R('pantry', 2) });
}

function noticeBoard(b) {
  const { x, y, w, h, spin } = NOTICE;
  b.geo('wood', new THREE.BoxGeometry(w, h, 0.025), { at: [x, y, PORT + 0.0125], rot: [0, 0, spin], tint: 0x5a3020 });
  b.quad('atlas', '+z', x, y, PORT + 0.026, w - 0.004, h - 0.004, { rect: R('notice', 2), spin });
  // the lunch menu in its brass frame beside it, hanging straight
  b.quad('atlas', '+z', x + 0.66, 1.42, PORT + 0.006, 0.2, 0.25, { rect: R('menu', 2) });
}

// ------------------------------------------------------------------------------------------ the fire point

function hoseRecess(b) {
  const { x0, x1, y0, y1, depth } = RECESS;
  const zb = PORT - depth;
  const red = 0x962018;
  b.quad('paint', '+z', (x0 + x1) / 2, (y0 + y1) / 2, zb, x1 - x0, y1 - y0, { tint: red, seg: [3, 3] });
  b.quad('paint', '+x', x0, (y0 + y1) / 2, (PORT + zb) / 2, depth, y1 - y0, { tint: 0x7a1810 });
  b.quad('paint', '-x', x1, (y0 + y1) / 2, (PORT + zb) / 2, depth, y1 - y0, { tint: 0x7a1810 });
  b.quad('paint', '-y', (x0 + x1) / 2, y1, (PORT + zb) / 2, x1 - x0, depth, { tint: 0x6a140c });
  b.quad('paint', '+y', (x0 + x1) / 2, y0, (PORT + zb) / 2, x1 - x0, depth, { tint: 0x8a1c12 });
  // a red steel frame round it on the wall face
  const f = 0.045;
  wallBox(b, 'port', x0 - f, x0, y0 - f, y1 + f, 0, 0.02, 'red', { tint: 0xb02018 });
  wallBox(b, 'port', x1, x1 + f, y0 - f, y1 + f, 0, 0.02, 'red', { tint: 0xb02018 });
  wallBox(b, 'port', x0, x1, y1, y1 + f, 0, 0.02, 'red', { tint: 0xb02018 });
  wallBox(b, 'port', x0, x1, y0 - f, y0, 0, 0.02, 'red', { tint: 0xb02018 });
  // FIRE stencilled above; FIRE HOSE No. 3 inside
  wallRect(b, 'port', (x0 + x1) / 2 - 0.3, (x0 + x1) / 2 + 0.3, y1 + 0.06, y1 + 0.285, 'atlas', { rect: R('fire', 1), lift: 0.003, step: 9 });
  b.quad('atlas', '+z', REEL.x + 0.02, 1.8, zb + 0.003, 0.3, 0.15, { rect: R('hoseNo', 1) });
  // the reel's bracket: a steel arm from the back of the recess to the axle
  b.cyl('paint', 0.03, [REEL.x, REEL.y, zb], [REEL.x, REEL.y, REEL.z - REEL.w / 2 - 0.01], { seg: 10, tint: 0x3a3a38 });
  b.cyl('paint', 0.07, [REEL.x, REEL.y, zb], [REEL.x, REEL.y, zb + 0.015], { seg: 12, tint: 0x3a3a38 });
  // the nozzle's hook: a brass bracket with an upturned tip
  b.cyl('brass', 0.011, [HOOK.x, HOOK.y, zb], [HOOK.x, HOOK.y, HOOK.z], { seg: 6, tint: TINT.brass });
  b.cyl('brass', 0.01, [HOOK.x, HOOK.y, HOOK.z], [HOOK.x, HOOK.y + 0.05, HOOK.z + 0.02], { seg: 6, tint: TINT.brass });
  b.cyl('brass', 0.03, [HOOK.x, HOOK.y, zb], [HOOK.x, HOOK.y, zb + 0.01], { seg: 8, tint: TINT.brass });
}

function fireMain(b) {
  const red = 0xa81c14;
  // the riser, floor to ceiling, with flanges
  b.cyl('red', RISER.r, [RISER.x, 0, RISER.z], [RISER.x, H, RISER.z], { seg: 10, segL: 8, tint: red });
  for (const y of [0.02, 0.55, 1.6, 2.2]) b.cyl('red', RISER.r + 0.02, [RISER.x, y, RISER.z], [RISER.x, y + 0.03, RISER.z], { seg: 10, tint: 0x8a1810 });
  for (const y of [0.4, 1.9]) wallBox(b, 'port', RISER.x - 0.03, RISER.x + 0.03, y - 0.03, y + 0.03, 0, RISER.z - PORT, 'paint', { tint: 0x3a3a38 });
  // the valve body on it, its bonnet toward the passage (the wheel is Valve.js)
  const vy = VALVE.y;
  b.geo('brass', new THREE.SphereGeometry(0.068, 12, 9), { at: [RISER.x, vy, RISER.z], scale: [1.1, 0.85, 1], tint: 0xc09040 });
  b.cyl('brass', 0.035, [RISER.x, vy, RISER.z + 0.05], [RISER.x, vy, VALVE.z - 0.045], { seg: 10, tint: 0xb88a3c });
  b.cyl('brass', 0.045, [RISER.x, vy, VALVE.z - 0.07], [RISER.x, vy, VALVE.z - 0.05], { seg: 6, tint: 0xa07830 }); // the gland nut
  // the branch from the valve aft into the recess and up to the reel's swivel
  const zr = PORT - 0.2;
  const bz = RISER.z;
  b.cyl('red', 0.032, [RISER.x - 0.05, vy, bz], [RECESS.x1 + 0.02, vy, bz], { seg: 8, tint: red });
  b.geo('red', new THREE.SphereGeometry(0.04, 8, 6), { at: [RECESS.x1 + 0.02, vy, bz], tint: red });
  b.cyl('red', 0.032, [RECESS.x1 + 0.02, vy, bz], [RECESS.x1 - 0.1, vy, zr], { seg: 8, tint: red });
  b.geo('red', new THREE.SphereGeometry(0.04, 8, 6), { at: [RECESS.x1 - 0.1, vy, zr], tint: red });
  b.cyl('red', 0.032, [RECESS.x1 - 0.1, vy, zr], [RECESS.x1 - 0.1, REEL.y, zr], { seg: 8, tint: red });
  b.geo('red', new THREE.SphereGeometry(0.04, 8, 6), { at: [RECESS.x1 - 0.1, REEL.y, zr], tint: red });
  b.cyl('red', 0.028, [RECESS.x1 - 0.1, REEL.y, zr], [REEL.x + 0.05, REEL.y, zr], { seg: 8, tint: red });
}

function fireBucket(b) {
  const { x, z, r, h } = BUCKET;
  b.lathe('red', [[0.001, 0], [r * 0.82, 0], [r * 0.84, 0.01], [r, h], [r * 1.04, h], [r * 1.04, h + 0.01], [r * 0.98, h + 0.012], [r * 0.82, 0.02], [0.001, 0.02]], { at: [x, 0, z], seg: 16, tint: 0xb01a10 });
  b.geo('paint', new THREE.CircleGeometry(r * 0.96, 16).rotateX(-Math.PI / 2), { at: [x, h - 0.03, z], tint: 0xb89a6a }); // the sand
  b.quad('atlas', '+z', x, h * 0.55, z + r * 0.93, r * 1.2, r * 0.6, { rect: R('bucket', 1) });
  b.geo('paint', new THREE.TorusGeometry(r * 0.95, 0.004, 3, 14, Math.PI), { at: [x, h + 0.01, z], rot: [0, 0.4, 0], tint: 0x3a3a38 }); // the handle, laid back
}

// ------------------------------------------------------------------------------------------ on the floor

function trolley(b, rng) {
  // a mahogany tea trolley lying on its side (its shelves upright, wheels toward the wall), cups and plates spilled
  const { x, z } = TROLLEY;
  const yaw = -0.35;
  const Lt = 0.82;
  const Wt = 0.46;
  const Ht = 0.78;
  // local frame of the trolley as it lies: x along its length, y = its old width (now up), z = its old height
  const M = (lx, ly, lz) => new THREE.Matrix4().compose(_p.set(lx, ly, lz), _q.identity(), _s.set(1, 1, 1));
  const base = mat(x, 0, z, 0, yaw, 0);
  const geo = (key, g, local, tint) => b.geo(key, g, { matrix: base.clone().multiply(local), tint });
  for (const lz of [0.08, 0.42, 0.74]) geo('wood', new THREE.BoxGeometry(Lt, Wt, 0.025), M(0, Wt / 2, -lz), 0x8a4a2c); // shelves (old heights)
  for (const lx of [-Lt / 2 + 0.02, Lt / 2 - 0.02]) {
    for (const ly of [0.02, Wt - 0.02]) geo('brass', new THREE.CylinderGeometry(0.012, 0.012, Ht, 6).rotateX(Math.PI / 2), M(lx, ly, -Ht / 2 + 0.04), TINT.brass);
  }
  // castors (now pointing at the wall) and the gallery rail
  for (const lx of [-Lt / 2 + 0.02, Lt / 2 - 0.02]) for (const ly of [0.02, Wt - 0.02]) geo('iron', new THREE.CylinderGeometry(0.035, 0.035, 0.025, 10), M(lx, ly, 0.07), 0x2a2a28);
  geo('brass', new THREE.CylinderGeometry(0.008, 0.008, Lt, 5).rotateZ(Math.PI / 2), M(0, Wt - 0.02, -Ht + 0.02), TINT.brass);
  // what was on it: plates, cups, a teapot on its side, a sugar bowl; broken china
  for (let i = 0; i < 5; i++) {
    const px = x + rng.range(-0.9, 0.5);
    const pz = Math.min(STBD - 0.12, z + rng.range(-0.5, 0.25));
    if (pz < 0.35) continue;
    plate(b, mat(px, 0.002, pz, rng.range(-0.1, 0.1), rng.range(0, 6), rng.range(-0.1, 0.1)), rng.range(0.08, 0.12));
  }
  for (let i = 0; i < 3; i++) cup(b, mat(x + rng.range(-0.8, 0.4), 0.04, z + rng.range(-0.4, 0.2), Math.PI / 2, rng.range(0, 6), 0, 'YXZ'));
  b.lathe('paint', [[0.001, 0], [0.07, 0.01], [0.09, 0.07], [0.08, 0.12], [0.04, 0.15], [0.02, 0.17], [0.001, 0.175]], { matrix: mat(x - 0.65, 0.085, z - 0.3, 0, 0.6, Math.PI / 2 - 0.15), tint: 0xeee8da, seg: 12 });
  shards(b, rng, x - 0.3, z - 0.28, 16, 0.32);
  shards(b, rng, x + 0.5, z - 0.1, 8, 0.2);
  // a tea stain spreading on the lino
  b.quad('decal', '+y', x - 0.35, 0.003, z - 0.25, 0.7, 0.55, { rect: R('stain', 2), tint: 0x6a4a2a, spin: 0.6 });
}

// ------------------------------------------------------------------------------------------ the galley's front

function hatch(b, rng) {
  // the counter: a mahogany top through the hatch onto the galley side, a panelled cupboard under it
  const { x0, x1, y, depth } = COUNTER;
  b.box('wood', x0, y - 0.045, STBD - depth, x1, y, STBD + WT + 0.25, { uv: 0.5, tint: 0x9a5a38 });
  b.box('wainscot', x0 + 0.02, 0, STBD - depth + 0.03, x1 - 0.02, y - 0.045, STBD, { uv: [0.6, 1.0], skip: 'ny' });
  b.box('wood', x0, 0, STBD - depth + 0.02, x1, 0.1, STBD - depth + 0.035, { uv: 0.5, tint: TINT.skirting });
  // crockery on the counter and fallen off it
  for (let i = 0; i < 6; i++) {
    const px = x0 + 0.15 + rng.next() * (x1 - x0 - 0.3);
    if (rng.chance(0.5)) cup(b, mat(px, y, STBD - rng.range(0.05, 0.15), 0, rng.range(0, 6), 0));
    else plate(b, mat(px, y + 0.002, STBD - rng.range(0.03, 0.12), rng.range(-0.04, 0.04), 0, rng.range(-0.04, 0.04)), 0.1);
  }
  // a stack of plates slid half off the edge, one cup on its side
  for (let k = 0; k < 5; k++) plate(b, mat(x0 + 0.45, y + 0.005 + k * 0.016, STBD - depth + 0.03, 0.22, 0, 0), 0.1);
  cup(b, mat(x1 - 0.5, y + 0.044, STBD - 0.12, Math.PI / 2, 0.8, 0, 'YXZ'));
  for (let i = 0; i < 5; i++) plate(b, mat(x0 + rng.range(0, x1 - x0), 0.002, STBD - depth - rng.range(0.05, 0.45), rng.range(-0.08, 0.08), rng.range(0, 6), 0), rng.range(0.07, 0.1));
  shards(b, rng, x0 + 0.6, STBD - depth - 0.25, 14, 0.3);
  shards(b, rng, x1 - 0.4, STBD - depth - 0.2, 10, 0.25);
  // the shutter, jammed half up and skew in its guides: slats of varnished wood in the wall's thickness
  const zs = STBD + 0.055;
  const slope = (SHUTTER.high - SHUTTER.low) / (HATCH.x1 - HATCH.x0);
  const ang = Math.atan(slope);
  const xc = (HATCH.x0 + HATCH.x1) / 2;
  const yb = (SHUTTER.low + SHUTTER.high) / 2;
  const n = 9;
  for (let i = 0; i < n; i++) {
    const yy = yb + 0.03 + i * 0.062;
    b.geo('wood', new THREE.BoxGeometry(HATCH.x1 - HATCH.x0 + 0.06, 0.056, 0.022), { matrix: mat(xc - Math.sin(ang) * (yy - yb), yy, zs, 0, 0, ang), tint: i === 0 ? 0x5a3420 : 0x8a5434 });
  }
  for (const x of [HATCH.x0 - 0.01, HATCH.x1 + 0.01]) b.box('brass', x - 0.012, HATCH.y0, zs - 0.02, x + 0.012, HATCH.y1, zs + 0.02, { tint: 0x8a7040 });
  // the GALLEY board over the hatch
  b.quad('atlas', '-z', xc, 2.17, STBD - 0.006, 0.62, 0.175, { rect: R('galley', 2) });
  b.box('wood', xc - 0.32, 2.075, STBD - 0.005, xc + 0.32, 2.265, STBD, { tint: 0x3a2014 });
}

/** The galley door, hanging off its lower hinge: swung out into the passage and dropped at its free edge. */
export const GDOOR_LEAF = (() => {
  const w = GDOOR.x1 - GDOOR.x0 - 0.02;
  const fx = GDOOR.x0 + Math.cos(GDOOR_SWING) * w;
  const fz = STBD - 0.02 - Math.sin(GDOOR_SWING) * w;
  return { x0: GDOOR.x0 - 0.02, x1: fx + 0.04, z0: fz - 0.04, z1: STBD, w };
})();

function galleyDoor(b) {
  const w = GDOOR_LEAF.w;
  const h = GDOOR.height - 0.04;
  // the leaf frame: hinge edge at the origin, the leaf along +x, its passage face toward -z; then swung and dropped
  const sag = -0.07; // in-plane: the free edge has dropped
  const M = mat(GDOOR.x0 + 0.005, 0.03, STBD - 0.025, 0, GDOOR_SWING, sag, 'YXZ');
  const geo = (key, g, at, tint, extra = {}) => b.geo(key, g, { matrix: M.clone().multiply(mat(...at)), tint, ...extra });
  geo('wood', new THREE.BoxGeometry(w, h, 0.045), [w / 2, h / 2, 0], 0x5a2e1c);
  // the panels' faces as atlas quads on both sides (in the leaf frame)
  const pg = new THREE.PlaneGeometry(w - 0.01, h - 0.01);
  b.geo('atlas', pg.clone(), { matrix: M.clone().multiply(mat(w / 2, h / 2, -0.0235, 0, Math.PI, 0)), rect: R('doorPanel', 2), tint: 0x9a7a6a });
  b.geo('atlas', pg, { matrix: M.clone().multiply(mat(w / 2, h / 2, 0.0235)), rect: R('doorPanel', 2), tint: 0x3a2a24 });
  // the kick plate, the push plate, the torn top hinge hanging on the jamb
  geo('brass', new THREE.BoxGeometry(w - 0.06, 0.2, 0.004), [w / 2, 0.14, -0.025], 0x9a8050);
  geo('brass', new THREE.BoxGeometry(0.1, 0.28, 0.004), [w - 0.12, 1.15, -0.025], 0xb09050);
  geo('brass', new THREE.CylinderGeometry(0.012, 0.012, 0.12, 6), [0, 0.3, 0], 0x6a5a40);
  b.box('brass', GDOOR.x0 - 0.005, 1.72, STBD + 0.005, GDOOR.x0 + 0.03, 1.86, STBD + 0.03, { tint: 0x5a4a30 });
  b.cyl('brass', 0.006, [GDOOR.x0 + 0.03, 1.79, STBD + 0.02], [GDOOR.x0 + 0.06, 1.74, STBD - 0.01], { seg: 4, tint: 0x5a4a30 });
}

function soot(b) {
  const S = R('soot', 2);
  const SC = R('scorch', 2);
  // plumes over the galley door and the hatch on the starboard wall, over the doorway on the bulkhead
  b.quad('decal', '-z', (GDOOR.x0 + GDOOR.x1) / 2, GDOOR.height + 0.2, STBD - 0.032, 1.4, 0.75, { rect: S, tint: 0x332a22 });
  b.quad('decal', '-z', (HATCH.x0 + HATCH.x1) / 2, HATCH.y1 + 0.2, STBD - 0.03, 2.6, 0.6, { rect: S, tint: 0x5a4a3a });
  b.quad('decal', '-x', BH.x0 - 0.012, BH.h + 0.17, 0, 1.6, 0.7, { rect: S, tint: 0x2a221a });
  b.quad('decal', '+x', BH.x1 + 0.012, BH.h + 0.17, 0, 1.4, 0.7, { rect: S, tint: 0x6a5a4a });
  // scorched, blistered paint round the doorway and on the walls next to it
  for (const [x, y, z, s, face] of [
    [BH.x0 - 0.011, 1.3, -0.9, 0.7, '-x'],
    [BH.x0 - 0.011, 0.7, 0.85, 0.6, '-x'],
    [BH.x0 - 0.011, 1.85, 0.75, 0.55, '-x'],
    [10.95, 1.5, PORT + 0.012, 0.9, '+z'],
    [10.6, 2.0, PORT + 0.012, 0.6, '+z'],
    [11.15, 1.2, STBD - 0.012, 0.6, '-z'],
  ]) b.quad('decal', face, x, y, z, s, s * 0.9, { rect: SC, spin: x * 3.1 });
  // the ceiling blackened over the doorway and the galley door
  b.quad('decal', '-y', BH.x0 - 0.6, H - 0.012, 0, 1.4, 1.8, { rect: SC, tint: 0x8a7a6a, spin: 0.3 });
  b.quad('decal', '-y', (GDOOR.x0 + GDOOR.x1) / 2, H - 0.012, STBD - 0.55, 1.2, 1.0, { rect: SC, tint: 0x9a8a7a, spin: 1.1 });
}

// ------------------------------------------------------------------------------------------ beyond the bulkhead

function beyond(b, g) {
  // the bench against the starboard wall
  const { x0, x1, depth, seat } = BENCH;
  const zf = STBD - depth;
  b.box('wood', x0, seat - 0.05, zf, x1, seat, STBD - 0.02, { uv: 0.5, tint: 0x8a4a2c });
  b.box('wood', x0, seat + 0.12, STBD - 0.08, x1, seat + 0.48, STBD - 0.03, { uv: 0.5, tint: 0x7a4026 });
  for (const x of [x0 + 0.06, x1 - 0.06]) {
    b.box('wood', x - 0.03, 0, zf + 0.02, x + 0.03, seat - 0.05, zf + 0.08, { uv: 0.5, tint: 0x5a3020, skip: 'ny' });
    b.box('wood', x - 0.03, 0, STBD - 0.1, x + 0.03, seat + 0.48, STBD - 0.04, { uv: 0.5, tint: 0x5a3020, skip: 'ny' });
  }
  // the WIRELESS sign over it, with its arrow toward the bow
  b.quad('atlas', '-z', WSIGN.x, WSIGN.y, STBD - 0.012, 0.84, 0.245, { rect: R('wsign', 2) });
  b.box('wood', WSIGN.x - 0.44, WSIGN.y - 0.14, STBD - 0.01, WSIGN.x + 0.44, WSIGN.y + 0.14, STBD, { tint: 0x2a160c });
  // the lifebelt on its rack on the port wall: a wooden bracket, the ring in red and white quarters
  const lx = LIFEBELT.x;
  const ly = LIFEBELT.y;
  const lz = PORT + 0.075;
  b.box('wood', lx - 0.05, ly + 0.2, PORT, lx + 0.05, ly + 0.27, PORT + 0.12, { uv: 0.5, tint: 0x6a3a22 });
  b.box('wood', lx - 0.2, ly - 0.32, PORT, lx + 0.2, ly - 0.27, PORT + 0.03, { uv: 0.5, tint: 0x6a3a22 });
  for (let q = 0; q < 4; q++) {
    const g2 = new THREE.TorusGeometry(0.26, 0.06, 8, 10, Math.PI / 2);
    b.geo('paint', g2, { at: [lx, ly - 0.02, lz], rot: [0, 0, q * (Math.PI / 2) + 0.15], tint: q % 2 ? 0xf0ebe0 : 0xc02a1a });
  }
  for (let q = 0; q < 4; q++) {
    const a = q * (Math.PI / 2) + 0.15 + Math.PI / 4;
    b.geo('paint', new THREE.TorusGeometry(0.06, 0.008, 4, 8), { at: [lx + Math.cos(a) * 0.26, ly - 0.02 + Math.sin(a) * 0.26, lz], rot: [0, Math.PI / 2, a], scale: [1.2, 1.2, 1], tint: 0xd8cca8 });
  }
  // the wireless room's doorway: the transom bar and its lettered glass, the room behind the door, the spill under it
  const zw = WDOOR.z;
  const hw = WDOOR.w / 2;
  b.box('wood', BOW - WT, WDOOR.h, zw - hw, BOW, WDOOR.h + 0.05, zw + hw, { uv: 0.5, tint: 0x8a5a40 });
  for (const s of [-1, 1]) b.box('wood', BOW - 0.0, 0, zw + s * hw - (s > 0 ? 0 : 0.02), BOW + WT, 2.3, zw + s * hw + (s > 0 ? 0.02 : 0), { uv: 0.5, rot: true, tint: 0x8a6050 });
  b.box('wood', BOW, 2.3, zw - hw, BOW + WT, 2.32, zw + hw, { uv: 0.5, tint: 0x8a6050 });
  g.quad('glow', '-x', BOW - 0.07, (WDOOR.h + 0.05 + 2.3) / 2, zw, WDOOR.w, 2.3 - WDOOR.h - 0.05, { rect: R('transom', 2), tint: 0xd8a868 });
  b.quad('glass', '-x', BOW - 0.075, (WDOOR.h + 0.05 + 2.3) / 2, zw, WDOOR.w, 2.3 - WDOOR.h - 0.05);
  // the room: a little warm-lit box behind the door (only its first metre ever shows)
  const rx = BOW + 1.3;
  b.quad('lino', '+y', BOW + 0.65, 0, zw, 1.3, 1.4, { uv: 0.6, tint: 0x8a6a4a });
  b.quad('wall', '-x', rx, 1.2, zw, 1.4, 2.4, { uv: [0.9, 1.3], tint: 0x9a7a5a });
  for (const s of [-1, 1]) b.quad('wall', s < 0 ? '+z' : '-z', BOW + 0.65, 1.2, zw + s * 0.7, 1.3, 2.4, { uv: [0.9, 1.3], tint: 0x7a5a42 });
  b.quad('ceiling', '-y', BOW + 0.65, 2.4, zw, 1.3, 1.4, { uv: 0.6, tint: 0x6a5040 });
  g.quad('glow', '-x', rx - 0.02, 1.3, zw + 0.15, 1.2, 1.6, { rect: R('spill', 2), tint: 0x6a4a28 });
  // lamplight under the door (a hot line) and spread on the passage floor
  g.quad('glow', '+y', BOW - 0.02, 0.006, zw, 0.05, WDOOR.w - 0.06, { rect: R('white', 4), tint: 0x9a6a30 });
  g.quad('glow', '+y', BOW - 0.32, 0.005, zw, 0.62, 1.1, { rect: R('spill', 2), tint: 0x5a3a1a });
}

// ------------------------------------------------------------------------------------------ all of it

export function buildProps(b, g, rng) {
  stairDoors(b, g);
  pantryDoor(b);
  noticeBoard(b);
  hoseRecess(b);
  fireMain(b);
  fireBucket(b);
  trolley(b, rng);
  hatch(b, rng);
  galleyDoor(b);
  soot(b);
  beyond(b, g);
}

export { GAL };
