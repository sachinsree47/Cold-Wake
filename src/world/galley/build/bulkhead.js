// The steel bulkhead across the Part 5 passage at x = BH.x and the doorway in it: buff-painted riveted plate on both
// faces, a heavy angle-iron frame round the opening, a low coaming, two stiffeners, the hinge knuckles on the port
// jamb (the leaf is FireDoor in Doors.js), the hold-back hook on the port wall, FIRE DOOR - KEEP SHUT stencilled over
// the opening on both faces. In and round the doorway the burning wreckage, all charred (the 'char' material, embers
// glowing in its cracks): a door leaf leaning on the bulkhead to port, a heap of broken panelling and a chair to
// starboard, boards across the sill, and beyond, a dresser fallen on its back against the starboard side.
//
//   buildBulkhead(b, rng)
//   WRECK                    footprints for the colliders: { leaf, heap, dresser } each { x0, x1, z0, z1 }
//   HINGE                    the fire door's hinge line { x, z }

import * as THREE from 'three';
import { gatlasRect } from '../paint.js';
import { H, PORT, STBD, BH } from '../layout.js';

export const HINGE = { x: BH.x1 + 0.035, z: -BH.hz - 0.035 };
export const WRECK = {
  leaf: { x0: BH.x0 - 0.42, x1: BH.x0, z0: PORT, z1: -BH.hz - 0.07 },
  heap: { x0: BH.x0 - 0.5, x1: BH.x0, z0: BH.hz + 0.07, z1: BH.hz + 0.62 },
  dresser: { x0: BH.x1 + 0.08, x1: BH.x1 + 1.1, z0: BH.hz - 0.08, z1: BH.hz + 0.62 },
};

const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3(1, 1, 1);
const mat = (x, y, z, rx = 0, ry = 0, rz = 0, order = 'XYZ') => new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, order)), _s);

function faces(b) {
  const { x0, x1, hz, h } = BH;
  // the two faces: port of the opening, starboard of it, over it
  for (const [x, facing] of [[x0, '-x'], [x1, '+x']]) {
    const q = (zc, yc, w, hh, segs) => b.quad('steel', facing, x, yc, zc, w, hh, { uv: 1.0, seg: segs });
    q((PORT - hz) / 2, H / 2, -hz - PORT, H, [3, 7]);
    q((STBD + hz) / 2, H / 2, STBD - hz, H, [3, 7]);
    q(0, (h + H) / 2, hz * 2, H - h, [4, 1]);
  }
  // the reveal through the steel: jambs and head
  b.quad('steel', '+z', BH.x, h / 2, -hz, x1 - x0, h, { uv: 1.0, seg: [1, 6] });
  b.quad('steel', '-z', BH.x, h / 2, hz, x1 - x0, h, { uv: 1.0, seg: [1, 6] });
  b.quad('steel', '-y', BH.x, h, 0, x1 - x0, hz * 2, { uv: 1.0, seg: [1, 3] });
  // the angle-iron frame round the opening on both faces, a coaming across the foot
  const f = 0.075;
  const d = 0.03;
  for (const [xa, xb] of [[x0 - d, x0], [x1, x1 + d]]) {
    b.box('steel', xa, 0, -hz - f, xb, h + f, -hz, { uv: 0.5, tint: 0xc8bca0, skip: 'ny' });
    b.box('steel', xa, 0, hz, xb, h + f, hz + f, { uv: 0.5, tint: 0xc8bca0, skip: 'ny' });
    b.box('steel', xa, h, -hz, xb, h + f, hz, { uv: 0.5, tint: 0xc8bca0 });
  }
  b.box('steel', x0 - 0.02, 0, -hz, x1 + 0.02, 0.028, hz, { uv: 0.5, tint: 0x9a9080, skip: 'ny' });
  // stiffeners on the aft face, a beam knee at the ceiling on each side
  for (const z of [-0.98, 0.98]) b.box('steel', x0 - 0.075, 0, z - 0.035, x0, H, z + 0.035, { uv: 0.5, tint: 0xd0c4a8, skip: 'ny py', sz: 1 });
  // the hinge knuckles on the port jamb, bow face (the leaf's knuckles are on the leaf)
  for (const y of [0.32, 1.02, 1.72]) {
    b.cyl('steel', 0.025, [HINGE.x, y - 0.06, HINGE.z], [HINGE.x, y + 0.06, HINGE.z], { seg: 8, tint: 0x8a8070 });
    b.box('steel', x1, y - 0.05, HINGE.z - 0.005, HINGE.x, y + 0.05, -hz - 0.005, { tint: 0x8a8070 });
  }
  // the hold-back hook on the port wall beyond (the open leaf rests against the wall here)
  b.box('steel', x1 + 1.15, 0.95, PORT, x1 + 1.2, 1.05, PORT + 0.06, { tint: 0x5a5448 });
  b.cyl('steel', 0.008, [x1 + 1.175, 1.0, PORT + 0.06], [x1 + 1.06, 1.0, PORT + 0.07], { seg: 4, tint: 0x5a5448 });
  // FIRE DOOR - KEEP SHUT over the opening, both faces
  b.quad('atlas', '-x', x0 - 0.034, h + 0.17, 0, 1.24, 0.175, { rect: gatlasRect('fireDoor', 1) });
  b.quad('atlas', '+x', x1 + 0.034, h + 0.17, 0, 1.24, 0.175, { rect: gatlasRect('fireDoor', 1) });
}

function wreck(b, rng) {
  const { x0, x1, hz } = BH;
  const C = (g, m, tint = 0xffffff) => {
    // the char texture at its own scale (0.5 m a tile) whatever the size of the piece
    g.computeBoundingBox();
    const s = g.boundingBox.getSize(new THREE.Vector3());
    const k = Math.max(1, Math.max(s.x, s.y, s.z) / 0.5);
    return b.geo('char', g, { matrix: m, tint, uv: [k, k] });
  };
  // a door leaf leaning on the bulkhead's aft face, to port of the opening, half burnt away at the top
  const lw = 0.68;
  const lh = 1.7;
  const lean = 0.2;
  C(new THREE.BoxGeometry(0.045, lh, lw), mat(x0 - 0.04 - Math.sin(lean) * lh * 0.5, Math.cos(lean) * lh * 0.5, -hz - 0.06 - lw / 2, 0, 0, -lean));
  // the heap to starboard: broken panelling standing and lying, a chair on its back, a mattress of ash
  for (let i = 0; i < 6; i++) {
    const len = rng.range(0.5, 1.1);
    const a = rng.range(-0.6, 0.6);
    C(new THREE.BoxGeometry(0.03, len, rng.range(0.12, 0.25)), mat(x0 - rng.range(0.08, 0.38), len * 0.42, hz + rng.range(0.1, 0.5), rng.range(-0.3, 0.3), rng.range(0, 3), a));
  }
  const chair = mat(x0 - 0.3, 0.22, hz + 0.32, Math.PI / 2 - 0.2, 0.4, 0);
  C(new THREE.BoxGeometry(0.42, 0.42, 0.05), chair);
  C(new THREE.BoxGeometry(0.42, 0.05, 0.5), chair.clone().multiply(mat(0, -0.2, 0.25)));
  for (const lx of [-0.18, 0.18]) C(new THREE.BoxGeometry(0.035, 0.035, 0.45), chair.clone().multiply(mat(lx, 0.2, 0.25)));
  b.geo('char', new THREE.SphereGeometry(0.4, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), { at: [x0 - 0.22, 0, hz + 0.3], scale: [0.7, 0.3, 0.75], tint: 0x8a8070 });
  // boards and lumps across the sill and either side of it (low: the way is clear when the fire is down)
  for (let i = 0; i < 9; i++) {
    const len = rng.range(0.35, 0.9);
    const x = BH.x + rng.range(-0.55, 0.6);
    const z = rng.range(-hz + 0.05, hz - 0.05);
    C(new THREE.BoxGeometry(len, 0.025, rng.range(0.08, 0.16)), mat(x, 0.03 + rng.range(0, 0.02), z, rng.range(-0.06, 0.06), rng.range(0, Math.PI), rng.range(-0.05, 0.05)));
  }
  for (let i = 0; i < 14; i++) {
    const s = rng.range(0.03, 0.08);
    C(new THREE.DodecahedronGeometry(s, 0), mat(BH.x + rng.range(-0.7, 0.8), s * 0.5, rng.range(-hz, hz), rng.range(0, 3), rng.range(0, 3), 0));
  }
  // beyond, to starboard: the dresser fallen on its back, its drawers spilled
  const D = WRECK.dresser;
  const dm = mat((D.x0 + D.x1) / 2, 0.22, (D.z0 + D.z1) / 2 + 0.02, 0, 0.42, 0);
  C(new THREE.BoxGeometry(0.98, 0.44, 0.46), dm);
  for (let k = 0; k < 3; k++) C(new THREE.BoxGeometry(0.28, 0.02, 0.4), dm.clone().multiply(mat(-0.32 + k * 0.32, 0.23, 0)), 0x9a8a7a);
  C(new THREE.BoxGeometry(0.3, 0.12, 0.38), mat(D.x0 + 0.1, 0.06, D.z0 - 0.12, 0.2, 1.2, 0.1), 0x8a7a6a);
  // charred stumps in the jambs (the frame of a burnt-out screen) that the flames cling to
  for (const z of [-hz + 0.04, hz - 0.04]) C(new THREE.BoxGeometry(0.06, 0.9, 0.05), mat(BH.x - 0.12, 0.45, z, 0, 0, z > 0 ? 0.12 : -0.08));
}

export function buildBulkhead(b, rng) {
  faces(b);
  wreck(b, rng);
}
