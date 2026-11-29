// The stateroom shell: carpet, panelled walls, the riveted hull wall around the porthole, the door casing, the
// ceiling (in its own batch so plan views can hide it) and the fixed wall fittings. Everything is appended to
// GeoBatches in cabin-local metres; see Cabin.js for how the batches become meshes.

import * as THREE from 'three';
import { CABIN } from '../../../config.js';

const { halfX: HX, halfZ: HZ, height: H, door: D, porthole: PH } = CABIN;

// Painted / stained colours (sRGB).
export const TINT = {
  wood: 0xffffff,
  woodDark: 0xb09080,
  skirting: 0x8a6a5c,
  paintWhite: 0xf2eee2,
  paintCream: 0xe0d4b4,
  pipeGreen: 0x5e7a66,
  pipeRed: 0x9a3a2c,
  iron: 0x4a4a4c,
  brass: 0xe0b25a,
  nickel: 0xc8c8c0,
  gilt: 0xd8a848,
  hullWhite: 0xffffff,
  linen: 0xf4f0e4,
  blanket: 0x4c5c82,
  ticking: 0xc8bc9c,
  green: 0x3d5a46,
  rawWood: 0xffffff,
};

/** Which plane each wall's interior face lies on and which way it faces. */
const WALLS = {
  '-x': { facing: '+x', plane: -HX, axis: 'z' },
  '+x': { facing: '-x', plane: HX, axis: 'z' },
  '-z': { facing: '+z', plane: -HZ, axis: 'x' },
  '+z': { facing: '-z', plane: HZ, axis: 'x' },
};

/** Flat strip on a wall's interior face from a0..a1 (along the wall) and y0..y1, pushed `lift` into the room. */
export function wallQuad(b, wall, a0, a1, y0, y1, key, o = {}) {
  const W = WALLS[wall];
  const inward = W.facing[0] === '+' ? 1 : -1;
  const p = W.plane + inward * (o.lift || 0);
  const ca = (a0 + a1) / 2;
  const cy = (y0 + y1) / 2;
  const len = Math.abs(a1 - a0);
  const seg = o.seg || [Math.max(1, Math.ceil(len / 0.3)), Math.max(1, Math.ceil((y1 - y0) / 0.35))];
  const q = { ...o, seg, lift: 0 };
  if (W.axis === 'z') b.quad(key, W.facing, p, cy, ca, len, y1 - y0, q);
  else b.quad(key, W.facing, ca, cy, p, len, y1 - y0, q);
}

/** Box standing proud of a wall's interior face by `depth` (from `from` metres off the wall). */
export function wallBox(b, wall, a0, a1, y0, y1, depth, key, o = {}, from = 0) {
  const W = WALLS[wall];
  const inward = W.facing[0] === '+' ? 1 : -1;
  const p0 = W.plane + inward * from;
  const p1 = W.plane + inward * (from + depth);
  // slice long runs so the baked corner shading has vertices along them
  const n = Math.max(1, Math.ceil(Math.abs(a1 - a0) / 0.4));
  if (W.axis === 'z') b.box(key, p0, y0, a0, p1, y1, a1, { sz: n, ...o });
  else b.box(key, a0, y0, p0, a1, y1, p1, { sx: n, ...o });
}

// Height bands of the panelled walls.
const SKIRT = 0.14;
const DADO0 = 0.93;
const DADO1 = 0.99;
const CROWN = 2.33;

/** Wainscot, dado rail, wallpaper, crown and skirting over the span a0..a1 of a wall. `top` = wallpaper top. */
function panelledSpan(b, wall, a0, a1, { from = 0, upper = true, lower = true } = {}) {
  if (a1 - a0 < 0.005) return;
  if (lower) {
    wallBox(b, wall, a0, a1, 0, DADO0, 0.014, 'wainscot', { uv: [0.6, 1.0], skip: 'ny' });
    wallBox(b, wall, a0, a1, 0, SKIRT, 0.03, 'varnish', { uv: 0.5, tint: TINT.skirting, skip: 'ny', grad: [0.75, 1] }, 0.012);
    wallBox(b, wall, a0, a1, DADO0, DADO1, 0.034, 'varnish', { uv: 0.5, grad: [0.85, 1.05] });
    wallBox(b, wall, a0, a1, DADO0 - 0.025, DADO0, 0.02, 'varnish', { uv: 0.5, tint: TINT.woodDark }, 0.012);
  }
  if (upper) {
    wallQuad(b, wall, a0, a1, DADO1, CROWN, 'wallpaper', { uv: 0.45 });
    wallBox(b, wall, a0, a1, CROWN, H, 0.035, 'varnish', { uv: 0.5, skip: 'py' });
    wallBox(b, wall, a0, a1, CROWN + 0.05, H, 0.07, 'varnish', { uv: 0.5, tint: TINT.woodDark, skip: 'py' });
  }
}

/** Floor: carpet field, patterned border strips and the worn centre rug. */
function buildFloor(b) {
  b.quad('carpet', '+y', 0, 0, 0, HX * 2, HZ * 2, { uv: 0.55, seg: [40, 34] });
  const bw = 0.24;
  const y = 0.002;
  const alignV = (vMin) => [0, -(vMin - Math.floor(vMin))];
  // strips along X (u along x, v across z)
  for (const zc of [-HZ + bw / 2, HZ - bw / 2]) {
    const vMin = -(zc + bw / 2) / bw;
    b.quad('runner', '+y', 0, y, zc, HX * 2, bw, { uv: [0.5, bw], off: alignV(vMin), seg: [26, 1] });
  }
  // strips along Z (world u/v swapped so the band runs along the strip)
  for (const xc of [-HX + bw / 2, HX - bw / 2]) {
    const vMin = (xc - bw / 2) / bw;
    b.quad('runner', '+y', xc, y, 0, bw, HZ * 2 - bw * 2, { uv: [0.5, bw], rot: true, off: alignV(vMin), seg: [1, 20] });
  }
  return { rug: { x: -0.25, z: -0.2, w: 2.1, h: 1.45 } };
}

/** The +Z hull wall: riveted plate with a square opening for the porthole, frames and the porthole fittings. */
function buildHullWall(b) {
  const s = 0.3; // half size of the opening, hidden under the doubler ring
  const x0 = PH.x - s;
  const x1 = PH.x + s;
  const y0 = PH.y - s;
  const y1 = PH.y + s;
  const uv = [1.6, 1.6];
  wallQuad(b, '+z', -HX, x0, 0, H, 'hull', { uv });
  wallQuad(b, '+z', x1, HX, 0, H, 'hull', { uv });
  wallQuad(b, '+z', x0, x1, 0, y0, 'hull', { uv, seg: [2, 4] });
  wallQuad(b, '+z', x0, x1, y1, H, 'hull', { uv, seg: [2, 2] });
  // skirting and a painted crown angle where plate meets ceiling
  wallBox(b, '+z', -HX, HX, 0, SKIRT, 0.03, 'varnish', { uv: 0.5, tint: TINT.skirting, skip: 'ny', grad: [0.75, 1] });
  wallBox(b, '+z', -HX, HX, H - 0.06, H, 0.05, 'paint', { uv: 0.5, tint: TINT.paintWhite, skip: 'py' });
  // hull frames (ribs)
  for (const x of [-1.35, 0.25]) {
    wallBox(b, '+z', x - 0.055, x + 0.055, SKIRT, H - 0.06, 0.07, 'paint', { uv: 0.4, tint: TINT.paintWhite, grad: [0.8, 1] });
    for (let y = 0.3; y < H - 0.1; y += 0.16) {
      b.geo('metal', new THREE.SphereGeometry(0.009, 5, 3), { at: [x, y, HZ - 0.07], tint: TINT.paintWhite });
    }
  }
  // doubler ring with rivets, brass flange and rim, bore
  b.geo('paint', new THREE.RingGeometry(PH.radius + 0.01, 0.44, 32, 1), { at: [PH.x, PH.y, HZ - 0.008], rot: [0, Math.PI, 0], tint: 0xe8e4d8, uv: [0.6, 0.6] });
  b.geo('paint', new THREE.CylinderGeometry(0.44, 0.44, 0.008, 32, 1, true), { at: [PH.x, PH.y, HZ - 0.004], rot: [Math.PI / 2, 0, 0], tint: 0xc8c4b8 });
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const dome = new THREE.SphereGeometry(0.011, 6, 3, 0, Math.PI * 2, 0, Math.PI / 2);
    b.geo('metal', dome, { at: [PH.x + Math.cos(a) * 0.39, PH.y + Math.sin(a) * 0.39, HZ - 0.008], rot: [-Math.PI / 2, 0, 0], tint: 0xeeeae0 });
  }
  b.geo('metal', new THREE.RingGeometry(PH.radius - 0.005, PH.radius + 0.07, 32, 1), { at: [PH.x, PH.y, HZ - 0.012], rot: [0, Math.PI, 0], tint: TINT.brass });
  b.geo('metal', new THREE.TorusGeometry(PH.radius + 0.012, 0.022, 8, 32), { at: [PH.x, PH.y, HZ - 0.02], tint: TINT.brass });
  b.geo('metal', new THREE.TorusGeometry(PH.radius + 0.062, 0.01, 6, 32), { at: [PH.x, PH.y, HZ - 0.016], tint: 0xc89a48 });
  b.geo('paint', new THREE.CylinderGeometry(PH.radius, PH.radius, 0.16, 24, 1, true), {
    at: [PH.x, PH.y, HZ + 0.07],
    rot: [Math.PI / 2, 0, 0],
    tint: 0x6a6a64,
    flip: true,
  });
  // dog clamps (wing nuts) around the rim
  for (const deg of [35, 145, 270]) {
    const a = (deg * Math.PI) / 180;
    const cx = PH.x + Math.cos(a) * (PH.radius + 0.1);
    const cy = PH.y + Math.sin(a) * (PH.radius + 0.1);
    b.cyl('metal', 0.012, [cx, cy, HZ - 0.005], [cx, cy, HZ - 0.05], { tint: TINT.brass, seg: 6 });
    b.geo('metal', new THREE.BoxGeometry(0.07, 0.016, 0.012), { at: [cx, cy, HZ - 0.05], rot: [0, 0, a], tint: TINT.brass });
  }
  // the hinged deadlight, swung open against the wall toward the pillow end
  const hinge = new THREE.Vector3(PH.x + PH.radius + 0.08, PH.y, HZ - 0.03);
  const m = new THREE.Matrix4()
    .makeTranslation(hinge.x, hinge.y, hinge.z)
    .multiply(new THREE.Matrix4().makeRotationY((-160 * Math.PI) / 180))
    .multiply(new THREE.Matrix4().makeTranslation(-(PH.radius + 0.08), 0, -0.02));
  const disc = new THREE.CylinderGeometry(PH.radius + 0.05, PH.radius + 0.05, 0.03, 28);
  disc.rotateX(Math.PI / 2);
  b.geo('paint', disc, { matrix: m, tint: 0xd8d4c8 });
  const gasket = new THREE.TorusGeometry(PH.radius + 0.0, 0.012, 6, 28);
  gasket.translate(0, 0, -0.016);
  b.geo('paint', gasket, { matrix: m, tint: 0x2a2826 });
  const boss = new THREE.CylinderGeometry(0.05, 0.06, 0.03, 12);
  boss.rotateX(Math.PI / 2);
  boss.translate(0, 0, 0.03);
  b.geo('paint', boss, { matrix: m, tint: 0xc8c4b8 });
  b.cyl('metal', 0.018, [hinge.x, hinge.y - 0.09, hinge.z], [hinge.x, hinge.y + 0.09, hinge.z], { tint: TINT.brass, seg: 8 });
  b.box('metal', hinge.x - 0.05, hinge.y - 0.025, hinge.z - 0.012, hinge.x + 0.02, hinge.y + 0.025, HZ, { tint: TINT.brass });
  // small steam radiator under the porthole, above the mattress
  for (let x = 1.0; x < 1.58; x += 0.072) {
    b.box('metal', x, 0.72, HZ - 0.07, x + 0.04, 1.02, HZ - 0.02, { tint: 0xa29a88, grad: [0.7, 1] });
  }
  b.cyl('metal', 0.016, [0.98, 0.75, HZ - 0.045], [1.62, 0.75, HZ - 0.045], { tint: 0x8a8476, seg: 8 });
  b.cyl('metal', 0.016, [0.98, 0.99, HZ - 0.045], [1.62, 0.99, HZ - 0.045], { tint: 0x8a8476, seg: 8 });
  b.cyl('metal', 0.012, [1.62, 0.99, HZ - 0.045], [1.62, 0.99, HZ], { tint: 0x8a8476, seg: 6 });
  b.geo('metal', new THREE.TorusGeometry(0.03, 0.006, 4, 10), { at: [0.95, 0.87, HZ - 0.045], rot: [0, Math.PI / 2, 0], tint: 0x8a2a20 });
  b.cyl('metal', 0.008, [0.95, 0.87, HZ - 0.045], [0.99, 0.87, HZ - 0.045], { tint: 0x8a8476, seg: 6 });
}

/** The inboard (-Z) wall with the doorway: panelling either side, the moulded casing and the reveal linings. */
function buildDoorWall(b) {
  const cx0 = D.hingeX - 0.08; // casing outer edges
  const cx1 = D.hingeX + D.width + 0.08;
  const top = D.height + 0.08;
  panelledSpan(b, '-z', -HX, cx0);
  panelledSpan(b, '-z', cx1, HX);
  wallQuad(b, '-z', cx0, cx1, top, CROWN, 'wallpaper', { uv: 0.45 });
  wallBox(b, '-z', cx0, cx1, CROWN, H, 0.035, 'varnish', { uv: 0.5, skip: 'py' });
  wallBox(b, '-z', cx0, cx1, CROWN + 0.05, H, 0.07, 'varnish', { uv: 0.5, tint: TINT.woodDark, skip: 'py' });
  // casing (architrave) with a raised bead, plinth blocks at the foot
  const x0 = D.hingeX;
  const x1 = D.hingeX + D.width;
  wallBox(b, '-z', cx0, x0, 0, top, 0.026, 'varnish', { uv: 0.5, rot: true, skip: 'ny' });
  wallBox(b, '-z', x1, cx1, 0, top, 0.026, 'varnish', { uv: 0.5, rot: true, skip: 'ny' });
  wallBox(b, '-z', cx0, cx1, D.height, top, 0.026, 'varnish', { uv: 0.5 });
  wallBox(b, '-z', cx0 + 0.02, x0 - 0.02, 0, top - 0.02, 0.012, 'varnish', { uv: 0.5, rot: true, tint: TINT.woodDark, skip: 'ny' }, 0.026);
  wallBox(b, '-z', x1 + 0.02, cx1 - 0.02, 0, top - 0.02, 0.012, 'varnish', { uv: 0.5, rot: true, tint: TINT.woodDark, skip: 'ny' }, 0.026);
  wallBox(b, '-z', cx0 + 0.02, cx1 - 0.02, D.height + 0.02, top - 0.02, 0.012, 'varnish', { uv: 0.5, tint: TINT.woodDark }, 0.026);
  wallBox(b, '-z', cx0 - 0.006, x0, 0, 0.2, 0.036, 'varnish', { uv: 0.5, tint: TINT.skirting, skip: 'ny' });
  wallBox(b, '-z', x1, cx1 + 0.006, 0, 0.2, 0.036, 'varnish', { uv: 0.5, tint: TINT.skirting, skip: 'ny' });
  // reveal linings through the wall thickness and a threshold strip
  const zIn = -HZ;
  const zOut = -HZ - CABIN.wall;
  b.quad('varnish', '+x', x0, D.height / 2, (zIn + zOut) / 2, CABIN.wall, D.height, { uv: 0.5, rot: true, seg: [1, 4] });
  b.quad('varnish', '-x', x1, D.height / 2, (zIn + zOut) / 2, CABIN.wall, D.height, { uv: 0.5, rot: true, seg: [1, 4] });
  b.quad('varnish', '-y', (x0 + x1) / 2, D.height, (zIn + zOut) / 2, D.width, CABIN.wall, { uv: 0.5 });
  b.box('varnish', x0, 0, zOut, x1, 0.012, zIn + 0.01, { uv: 0.5, tint: TINT.woodDark, skip: 'ny' });
  // door stop bead on the latch jamb and the head (the leaf closes against it from outside)
  b.box('varnish', x1 - 0.015, 0.012, zIn - 0.04, x1, D.height, zIn - 0.005, { uv: 0.5, rot: true, tint: TINT.woodDark });
  b.box('varnish', x0, D.height - 0.015, zIn - 0.04, x1, D.height, zIn - 0.005, { uv: 0.5, tint: TINT.woodDark });
  // brass strike plate on the latch jamb
  b.quad('metal', '-x', x1 - 0.0005, D.handleY, -HZ - 0.035, 0.03, 0.14, { tint: TINT.brass });
}

/** Wall fittings: emergency lamp cage bracket, light switch, coat hooks, washstand mirror, painting hook. */
function buildFittings(b) {
  // emergency lamp above the door: back plate, arm and wire cage (the red globe is a separate glowing mesh)
  const e = emergencyLampPos();
  b.box('metal', e.x - 0.06, e.y - 0.07, -HZ, e.x + 0.06, e.y + 0.07, -HZ + 0.012, { tint: TINT.iron });
  b.cyl('metal', 0.01, [e.x, e.y + 0.05, -HZ + 0.01], [e.x, e.y + 0.05, e.z], { tint: TINT.iron, seg: 6 });
  cage(b, e.x, e.y, e.z, 0.075, 0.13, TINT.iron);
  // light switch beside the door, at shoulder height
  const sx = D.hingeX + D.width + 0.2;
  b.geo('metal', new THREE.CylinderGeometry(0.032, 0.036, 0.012, 16), { at: [sx, 1.3, -HZ + 0.006], rot: [Math.PI / 2, 0, 0], tint: TINT.brass });
  b.geo('metal', new THREE.CylinderGeometry(0.012, 0.015, 0.016, 10), { at: [sx, 1.3, -HZ + 0.018], rot: [Math.PI / 2, 0, 0], tint: 0x3a2a1a });
  b.box('metal', sx - 0.004, 1.3, -HZ + 0.018, sx + 0.004, 1.335, -HZ + 0.028, { tint: 0x2a1e14 });
  // coat hook rail on the hinge side of the door
  const hx0 = -HX + 0.1;
  const hx1 = D.hingeX - 0.12;
  b.box('varnish', hx0, 1.62, -HZ, hx1, 1.72, -HZ + 0.022, { uv: 0.5, grad: [0.8, 1.05] });
  for (const x of coatHookXs()) {
    b.cyl('metal', 0.008, [x, 1.67, -HZ + 0.02], [x, 1.69, -HZ + 0.075], { tint: TINT.brass, seg: 6 });
    b.geo('metal', new THREE.SphereGeometry(0.012, 6, 4), { at: [x, 1.695, -HZ + 0.078], tint: TINT.brass });
    b.cyl('metal', 0.006, [x, 1.66, -HZ + 0.02], [x, 1.62, -HZ + 0.05], { tint: TINT.brass, seg: 6 });
  }
}

export function emergencyLampPos() {
  return { x: D.centerX, y: 2.24, z: -HZ + 0.09 };
}

export function coatHookXs() {
  return [-HX + 0.2, -HX + 0.42];
}

/** Wire cage around a lamp globe: vertical bars plus rings. */
export function cage(b, x, y, z, r, h, tint, key = 'metal') {
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    b.cyl(key, 0.0035, [x + Math.cos(a) * r, y - h / 2, z + Math.sin(a) * r], [x + Math.cos(a) * r, y + h / 2, z + Math.sin(a) * r], { tint, seg: 3 });
  }
  for (const yy of [y - h / 2, y, y + h / 2]) {
    b.geo(key, new THREE.TorusGeometry(r, 0.004, 3, 14), { at: [x, yy, z], rot: [Math.PI / 2, 0, 0], tint });
  }
  b.geo(key, new THREE.CylinderGeometry(r * 0.55, r, 0.02, 10), { at: [x, y - h / 2 - 0.01, z], tint });
}

/** Ceiling: tongue-and-groove boards, two shallow beams, a run of painted pipes with brackets and a valve. */
function buildCeiling(c) {
  c.quad('ceiling', '-y', 0, H, 0, HX * 2, HZ * 2, { uv: 0.6, seg: [26, 22] });
  for (const x of [-1.3, 1.3]) {
    c.box('paint', x - 0.075, H - 0.1, -HZ, x + 0.075, H, HZ, { uv: 0.5, tint: TINT.paintWhite, skip: 'py', grad: [0.85, 1] });
  }
  const pipes = [
    { z: -HZ + 0.36, y: 2.3, r: 0.034, tint: TINT.paintCream },
    { z: -HZ + 0.5, y: 2.31, r: 0.024, tint: TINT.pipeGreen },
  ];
  for (const p of pipes) {
    c.cyl('paint', p.r, [-HX, p.y, p.z], [HX, p.y, p.z], { tint: p.tint, seg: 10, segL: 12 });
    for (const x of [-2.1, -0.6, 0.6, 2.2]) {
      c.cyl('paint', p.r + 0.008, [x - 0.025, p.y, p.z], [x + 0.025, p.y, p.z], { tint: p.tint, seg: 10 });
    }
  }
  for (const x of [-2.0, -0.2, 1.75]) {
    c.box('metal', x - 0.012, 2.27, -HZ + 0.32, x + 0.012, H, -HZ + 0.54, { tint: TINT.iron });
  }
  // valve on the cream pipe above the washstand
  const vx = 0.75;
  const vz = pipes[0].z;
  c.cyl('paint', 0.012, [vx, 2.3, vz], [vx, 2.2, vz], { tint: TINT.paintCream, seg: 6 });
  c.geo('metal', new THREE.TorusGeometry(0.05, 0.008, 5, 16), { at: [vx, 2.2, vz], rot: [Math.PI / 2, 0, 0], tint: TINT.pipeRed });
  for (let i = 0; i < 3; i++) {
    c.geo('metal', new THREE.BoxGeometry(0.1, 0.008, 0.008), { at: [vx, 2.2, vz], rot: [0, (i * Math.PI) / 3, 0], tint: TINT.pipeRed });
  }
  // the beam the pendant lamp hangs from gets a ceiling rose
  c.geo('metal', new THREE.CylinderGeometry(0.06, 0.075, 0.03, 16), { at: [0, H - 0.015, 0], tint: TINT.brass });
}

/** Builds the shell into `b` (room batch) and `c` (ceiling batch). */
export function buildShell(b, c) {
  const floor = buildFloor(b);
  panelledSpan(b, '-x', -HZ, HZ);
  panelledSpan(b, '+x', -HZ, HZ);
  buildDoorWall(b);
  buildHullWall(b);
  buildFittings(b);
  buildCeiling(c);
  return floor;
}

/**
 * Baked ambient occlusion and contact shadows: darken toward room corners, along the floor-wall seam and under
 * furniture. `boxes` = footprints [{minX, maxX, minZ, maxZ, k}] (k = darkness 0..1).
 */
export function bakeOcclusion(b, keys, boxes) {
  const sd = (x, z, f) => {
    const dx = Math.max(f.minX - x, 0, x - f.maxX);
    const dz = Math.max(f.minZ - z, 0, z - f.maxZ);
    const outside = Math.hypot(dx, dz);
    const inside = Math.min(x - f.minX, f.maxX - x, z - f.minZ, f.maxZ - z);
    return outside > 0 ? outside : -inside;
  };
  const smooth = (e0, e1, v) => {
    const t = Math.min(1, Math.max(0, (v - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  };
  b.shade((x, y, z) => {
    // distance to the nearest wall seam: for a point on a wall that is the distance to the room corner
    const dx = HX - Math.abs(x);
    const dz = HZ - Math.abs(z);
    const onX = dx < 0.09;
    const onZ = dz < 0.09;
    const dw = onX && onZ ? 0 : onX ? dz : onZ ? dx : Math.min(dx, dz);
    let k = 0.72 + 0.28 * smooth(0, 0.6, dw); // corners and wall seams
    k *= 0.8 + 0.2 * smooth(0, 0.45, y); // floor seam
    k *= 0.88 + 0.12 * smooth(0, 0.35, H - y); // ceiling seam
    if (y < 0.02) {
      for (const f of boxes) k *= 1 - f.k * smooth(0.22, -0.06, sd(x, z, f));
    }
    // a soft pool of lamp light in the middle of the room
    k *= 0.9 + 0.16 * smooth(3.2, 0.4, Math.hypot(x, z));
    return k;
  }, keys);
}
