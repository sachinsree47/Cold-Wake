// The C-deck corridor outside C-47: a fore-aft passage with white panelled walls, linoleum and a carpet runner,
// the neighbours' doors, pipes and cable runs overhead, two caged wall lamps and the BOAT DECK sign opposite
// our door. Built into the corridor batch (materials with the painted lamp light, see materials.js); both
// ends fade into darkness through baked vertex shading so the passage reads as continuing.

import * as THREE from 'three';
import { CABIN } from '../../../config.js';
import { atlasRect } from '../paint.js';
import { TINT, cage } from './room.js';

const C = CABIN.corridor;
const D = CABIN.door;
const NEAR = C.maxZ; // our side (the cabin's outer wall face), faces -Z
const FAR = C.minZ; // opposite wall, faces +Z
const A = (n) => atlasRect(n);

/** The two caged wall lamps on the far wall; index 1 is the unreliable one. */
export const HALL_LAMPS = [
  { x: -2.6, y: 1.85, z: FAR + 0.13 },
  { x: 1.6, y: 1.85, z: FAR + 0.13 },
];

const DOORS = [
  { x: -4.6, side: 'near', plate: 'plate45' },
  { x: 3.9, side: 'near', plate: 'plate49' },
  { x: -5.1, side: 'far', plate: 'plate46' },
  { x: 3.1, side: 'far', plate: 'plate48' },
];

/** A neighbouring cabin door set into a wall face (leaf, casing, knob, number plate). */
function neighbourDoor(h, { x, side, plate }) {
  const near = side === 'near';
  const zf = near ? NEAR : FAR;
  const n = near ? -1 : 1; // into the corridor
  const facing = near ? '-z' : '+z';
  const w = D.width;
  h.quad('door', facing, x, D.height / 2, zf + n * 0.012, w, D.height, { rect: [0.5, 0, 1, 1], seg: [1, 3] });
  const cz0 = zf;
  const cz1 = zf + n * 0.032;
  const zlo = Math.min(cz0, cz1);
  const zhi = Math.max(cz0, cz1);
  h.box('varnish', x - w / 2 - 0.08, 0, zlo, x - w / 2, D.height + 0.08, zhi, { uv: 0.5, rot: true, skip: 'ny' });
  h.box('varnish', x + w / 2, 0, zlo, x + w / 2 + 0.08, D.height + 0.08, zhi, { uv: 0.5, rot: true, skip: 'ny' });
  h.box('varnish', x - w / 2 - 0.08, D.height, zlo, x + w / 2 + 0.08, D.height + 0.08, zhi, { uv: 0.5 });
  h.box('varnish', x - w / 2, 0, zlo, x + w / 2, 0.012, zf + n * 0.05, { uv: 0.5, tint: TINT.woodDark, skip: 'ny' });
  const hx = x + (near ? -1 : 1) * 0.36;
  h.box('metal', hx - 0.025, 0.9, Math.min(zf + n * 0.012, zf + n * 0.018), hx + 0.025, 1.1, Math.max(zf + n * 0.012, zf + n * 0.018), { tint: TINT.brass });
  h.geo('metal', new THREE.SphereGeometry(0.028, 10, 6), { at: [hx, 1.0, zf + n * 0.065], tint: TINT.brass });
  h.cyl('metal', 0.01, [hx, 1.0, zf + n * 0.015], [hx, 1.0, zf + n * 0.045], { tint: TINT.brass, seg: 6 });
  h.quad('atlas', facing, x, 1.59, zf + n * 0.0135, 0.25, 0.146, { rect: A(plate) });
  // the steward's chalk under the number: this cabin has been checked ("C-45 CLEAR / A.P.")
  h.quad('atlas', facing, x + 0.02, 1.3, zf + n * 0.0138, 0.5, 0.22, { rect: A(plate.replace('plate', 'chalk')) });
}

function wallLamp(h, L) {
  h.box('metal', L.x - 0.07, L.y - 0.1, FAR, L.x + 0.07, L.y + 0.1, FAR + 0.015, { tint: TINT.brass });
  h.cyl('metal', 0.012, [L.x, L.y + 0.08, FAR + 0.01], [L.x, L.y + 0.08, L.z], { tint: TINT.brass, seg: 6 });
  cage(h, L.x, L.y, L.z, 0.085, 0.15, TINT.brass);
}

/** Builds the corridor into batch `h`; the ceiling and everything hung from it go into `hc`. */
export function buildCorridor(h, hc) {
  const len = C.maxX - C.minX;
  const cx = (C.minX + C.maxX) / 2;
  const cz = (C.minZ + C.maxZ) / 2;
  const width = C.maxZ - C.minZ;
  const H = C.height;
  // floor: linoleum with a runner down the middle
  h.quad('lino', '+y', cx, 0, cz, len, width, { uv: 0.6, seg: [48, 6] });
  const rw = 0.72;
  const rz = cz;
  const vMin = -(rz + rw / 2) / rw;
  h.quad('runner', '+y', cx, 0.003, rz, len, rw, { uv: [0.5, rw], off: [0, -(vMin - Math.floor(vMin))], seg: [48, 1] });
  // walls: far wall, near wall with our doorway, black end caps
  const wallUV = { uv: [0.9, H] };
  h.quad('corridorWall', '+z', cx, H / 2, FAR, len, H, { ...wallUV, seg: [48, 5] });
  const dx0 = D.hingeX;
  const dx1 = D.hingeX + D.width;
  h.quad('corridorWall', '-z', (C.minX + dx0) / 2, H / 2, NEAR, dx0 - C.minX, H, { ...wallUV, seg: [24, 5] });
  h.quad('corridorWall', '-z', (dx1 + C.maxX) / 2, H / 2, NEAR, C.maxX - dx1, H, { ...wallUV, seg: [24, 5] });
  h.quad('corridorWall', '-z', (dx0 + dx1) / 2, (D.height + H) / 2, NEAR, D.width, H - D.height, { ...wallUV, seg: [2, 1] });
  h.quad('paint', '+x', C.minX, H / 2, cz, width, H, { tint: 0x000000 });
  h.quad('paint', '-x', C.maxX, H / 2, cz, width, H, { tint: 0x000000 });
  // skirting both sides (broken at our doorway)
  const skirt = (x0, x1, z0, z1) => h.box('varnish', x0, 0, z0, x1, 0.12, z1, { uv: 0.5, tint: TINT.skirting, skip: 'ny', grad: [0.7, 1], sx: Math.ceil((x1 - x0) / 0.5) });
  skirt(C.minX, C.maxX, FAR, FAR + 0.022);
  skirt(C.minX, dx0 - 0.08, NEAR - 0.022, NEAR);
  skirt(dx1 + 0.08, C.maxX, NEAR - 0.022, NEAR);
  // ceiling
  hc.quad('ceiling', '-y', cx, H, cz, len, width, { uv: 0.6, seg: [40, 4] });
  for (let x = C.minX + 0.6; x < C.maxX; x += 1.8) hc.box('paint', x - 0.06, H - 0.08, C.minZ, x + 0.06, H, C.maxZ, { uv: 0.5, tint: TINT.paintWhite, skip: 'py' });

  // our doorway seen from the corridor: casing (the leaf carries the C-47 plate)
  const cz0 = NEAR - 0.026;
  h.box('varnish', dx0 - 0.08, 0, cz0, dx0, D.height + 0.08, NEAR, { uv: 0.5, rot: true, skip: 'ny' });
  h.box('varnish', dx1, 0, cz0, dx1 + 0.08, D.height + 0.08, NEAR, { uv: 0.5, rot: true, skip: 'ny' });
  h.box('varnish', dx0 - 0.08, D.height, cz0, dx1 + 0.08, D.height + 0.08, NEAR, { uv: 0.5 });

  for (const d of DOORS) neighbourDoor(h, d);

  // mahogany handrail on brass brackets along the far wall, broken at the doors
  const railY = 0.92;
  const railZ = FAR + 0.075;
  const gaps = DOORS.filter((d) => d.side === 'far').map((d) => [d.x - 0.56, d.x + 0.56]);
  const runs = [];
  let start = C.minX;
  for (const [g0, g1] of gaps.sort((a, b) => a[0] - b[0])) {
    runs.push([start, g0]);
    start = g1;
  }
  runs.push([start, C.maxX]);
  for (const [x0, x1] of runs) {
    h.cyl('varnish', 0.028, [x0, railY, railZ], [x1, railY, railZ], { seg: 10, segL: Math.ceil((x1 - x0) / 0.4), tint: 0xc09080, uv: [1, (x1 - x0) / 0.5] });
    for (let x = x0 + 0.25; x < x1 - 0.1; x += 1.3) {
      h.cyl('metal', 0.008, [x, railY - 0.03, FAR], [x, railY - 0.03, railZ], { tint: TINT.brass, seg: 5 });
      h.box('metal', x - 0.03, railY - 0.06, FAR, x + 0.03, railY, FAR + 0.008, { tint: TINT.brass });
    }
  }

  // overhead: two pipes and a cable tray, with hangers and flanges
  const pipes = [
    { z: FAR + 0.22, y: H - 0.13, r: 0.05, tint: TINT.paintCream },
    { z: FAR + 0.38, y: H - 0.1, r: 0.034, tint: TINT.pipeRed },
  ];
  for (const p of pipes) {
    hc.cyl('paint', p.r, [C.minX, p.y, p.z], [C.maxX, p.y, p.z], { tint: p.tint, seg: 10, segL: 30, uv: [1, len / 0.5] });
    for (let x = C.minX + 1.1; x < C.maxX; x += 2.4) hc.cyl('paint', p.r + 0.014, [x - 0.03, p.y, p.z], [x + 0.03, p.y, p.z], { tint: p.tint, seg: 10 });
  }
  const trayZ = NEAR - 0.22;
  const trayY = H - 0.12;
  hc.box('paint', C.minX, trayY - 0.012, trayZ - 0.1, C.maxX, trayY, trayZ + 0.1, { uv: 0.5, tint: 0x8a8a84, sx: 30 });
  for (let i = 0; i < 3; i++) {
    hc.cyl('paint', 0.014, [C.minX, trayY + 0.014, trayZ - 0.05 + i * 0.05], [C.maxX, trayY + 0.014, trayZ - 0.05 + i * 0.05], { tint: 0x1e1c1a, seg: 6, segL: 30 });
  }
  for (let x = C.minX + 0.5; x < C.maxX; x += 1.5) {
    hc.box('metal', x - 0.01, trayY - 0.02, trayZ - 0.11, x + 0.01, H, trayZ - 0.09, { tint: TINT.iron });
    hc.box('metal', x - 0.01, trayY - 0.02, trayZ + 0.09, x + 0.01, H, trayZ + 0.11, { tint: TINT.iron });
    for (const p of pipes) {
      hc.box('metal', x - 0.008, p.y - p.r - 0.012, p.z - p.r - 0.01, x + 0.008, p.y - p.r, p.z + p.r + 0.01, { tint: TINT.iron });
      hc.box('metal', x - 0.008, p.y - p.r, p.z - p.r - 0.01, x + 0.008, H, p.z - p.r, { tint: TINT.iron });
    }
  }

  for (const L of HALL_LAMPS) wallLamp(h, L);

  // BOAT DECK sign right opposite our door, arrow pointing forward (+X)
  const sx = D.centerX;
  h.box('varnish', sx - 0.46, 1.48, FAR, sx + 0.46, 1.77, FAR + 0.014, { uv: 0.5, tint: TINT.woodDark });
  h.quad('atlas', '+z', sx, 1.625, FAR + 0.0155, 0.84, 0.236, { rect: A('sign') });
  // framed deck plan and a fire bucket
  h.box('varnish', -0.27, 1.22, FAR, 0.27, 1.6, FAR + 0.02, { uv: 0.5, tint: TINT.gilt });
  h.quad('atlas', '+z', 0, 1.41, FAR + 0.0215, 0.48, 0.33, { rect: A('deckPlan') });
  const bx = 0.6;
  h.geo('paint', new THREE.CylinderGeometry(0.13, 0.1, 0.24, 14), { at: [bx, 1.0, NEAR - 0.15], tint: 0xb02a1e });
  h.quad('atlas', '-z', bx, 1.0, NEAR - 0.282, 0.16, 0.1, { rect: A('bucket') });
  h.box('metal', bx - 0.02, 1.08, NEAR - 0.04, bx + 0.02, 1.2, NEAR, { tint: TINT.iron });
  h.geo('metal', new THREE.TorusGeometry(0.12, 0.005, 4, 16, Math.PI), { at: [bx, 1.12, NEAR - 0.15], tint: TINT.iron });
}

/** Darkness toward both ends of the corridor and along its floor seams (vertex colour bake). */
export function bakeCorridor(h) {
  const smooth = (e0, e1, v) => {
    const t = Math.min(1, Math.max(0, (v - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  };
  h.shade((x, y, z) => {
    const ends = smooth(0.2, 3.4, x - C.minX) * smooth(0.2, 3.0, C.maxX - x);
    const seam = 0.72 + 0.28 * smooth(0, 0.3, Math.max(Math.min(z - C.minZ, C.maxZ - z), y));
    return ends * seam;
  });
}
