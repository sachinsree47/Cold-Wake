// The watertight door at the bow end of the corridor (CORRIDOR.sealedDoor): a riveted steel bulkhead right across
// the passage with stiffeners, a coaming, and the shut door in it - heavy frame ring, eight dogs round the edge, a
// hand wheel, hinges, grey paint and rust runs - with the steward's chalk across the leaf:
// FLOODED. DO NOT OPEN. A.P. Static: built into the corridor batch. Faces the corridor (-X); nothing is built
// forward of it.

import * as THREE from 'three';
import { catlasRect } from '../paint.js';
import { TINT } from '../../cabin/build/room.js';
import { HZ, H, SEALED } from '../layout.js';

const CA = (n) => catlasRect(n);
const GREY = 0xc8ccc6; // multiplies the grey steel texture
const LEAF_GREY = 0xb4bab2;

/** Where water jets round the edge of the shut leaf (corridor-local), and which way. */
export function sealedLeaks() {
  const x = SEALED.x - SEALED.leafProud - 0.012;
  const hw = SEALED.openW / 2 + 0.04;
  const y0 = SEALED.openY0 - 0.03;
  const y1 = SEALED.openY1 + 0.03;
  return [
    { position: [x, y0, -0.24], direction: [-1, 0.32, -0.05] },
    { position: [x, y0, 0.06], direction: [-1, 0.3, 0.02] },
    { position: [x, y0, 0.3], direction: [-1, 0.28, 0.08] },
    { position: [x, 0.62, hw], direction: [-1, 0.06, 0.4] },
    { position: [x, 1.24, hw], direction: [-1, 0.02, 0.35] },
    { position: [x, 0.92, -hw], direction: [-1, 0.04, -0.35] },
    { position: [x, y1, 0.3], direction: [-1, -0.25, 0.15] },
  ];
}

/** Where the chalk is written (the centre of the chalk decal on the leaf). */
export const SEALED_CHALK = { x: SEALED.x - SEALED.leafProud - 0.014, y: 1.5, z: 0 };

export function buildSealedDoor(b) {
  const X = SEALED.x;
  const hw = SEALED.openW / 2;
  const y0 = SEALED.openY0;
  const y1 = SEALED.openY1;
  const xl = X - SEALED.leafProud; // corridor face of the leaf
  // the bulkhead plate, and the seam strap across it
  b.quad('steel', '-x', X, H / 2, 0, HZ * 2, H, { uv: 1, seg: [4, 5], tint: GREY });
  b.box('steel', X - 0.012, 2.04, -HZ, X, 2.1, HZ, { uv: 1, tint: GREY });
  // vertical stiffeners either side of the door, and a bracket at the head
  for (const s of [-1, 1]) {
    const z = s * (hw + 0.2);
    b.box('steel', X - 0.075, 0, z - 0.012, X, H, z + 0.012, { uv: 1, tint: GREY, skip: 'ny' });
    b.box('steel', X - 0.075, 0, z - 0.045, X - 0.063, H, z + 0.045, { uv: 1, tint: GREY, skip: 'ny' });
  }
  // coaming under the door opening
  b.box('steel', X - 0.09, 0, -hw - 0.1, X, y0 - 0.04, hw + 0.1, { uv: 1, tint: GREY, skip: 'ny', grad: [0.6, 1] });
  // the frame ring round the opening, proud of the bulkhead
  const ring = (zA, zB, yA, yB) => b.box('steel', X - 0.03, yA, zA, X, yB, zB, { uv: 1, tint: GREY });
  ring(-hw - 0.07, -hw - 0.01, y0 - 0.06, y1 + 0.06);
  ring(hw + 0.01, hw + 0.07, y0 - 0.06, y1 + 0.06);
  ring(-hw - 0.01, hw + 0.01, y1 + 0.01, y1 + 0.06);
  ring(-hw - 0.01, hw + 0.01, y0 - 0.06, y0 - 0.01);
  // the leaf: a thick plate with a stiffening rim, slightly smaller than the ring
  b.box('steel', xl, y0 - 0.02, -hw - 0.02, X - 0.03, y1 + 0.02, hw + 0.02, { uv: 1, tint: LEAF_GREY });
  b.box('steel', xl - 0.012, y0, -hw, xl, y0 + 0.04, hw, { uv: 1, tint: LEAF_GREY });
  b.box('steel', xl - 0.012, y1 - 0.04, -hw, xl, y1, hw, { uv: 1, tint: LEAF_GREY });
  b.box('steel', xl - 0.012, y0 + 0.04, -hw, xl, y1 - 0.04, -hw + 0.04, { uv: 1, tint: LEAF_GREY });
  b.box('steel', xl - 0.012, y0 + 0.04, hw - 0.04, xl, y1 - 0.04, hw, { uv: 1, tint: LEAF_GREY });
  // hinges on the port side: knuckles on the frame and straps across the leaf
  for (const y of [0.5, 1.8]) {
    b.cyl('metal', 0.032, [X - 0.06, y - 0.1, -hw - 0.08], [X - 0.06, y + 0.1, -hw - 0.08], { tint: TINT.iron, seg: 8 });
    b.box('metal', xl - 0.018, y - 0.045, -hw - 0.08, xl - 0.006, y + 0.045, -hw + 0.28, { tint: TINT.iron });
  }
  // dogs: a spindle through the frame, a wedge clip over the leaf, a lever to swing it
  const dogs = [
    [hw + 0.04, 0.52, 0], [hw + 0.04, 1.08, 0], [hw + 0.04, 1.66, 0],
    [-hw - 0.04, 0.82, 0], [-hw - 0.04, 1.32, 0],
    [0, y1 + 0.035, 1], [0.22, y1 + 0.035, 1], [-0.05, y0 - 0.035, 1],
  ]; // prettier-ignore
  for (const [z, y, horiz] of dogs) {
    b.cyl('metal', 0.016, [X - 0.06, y, z], [X - 0.002, y, z], { tint: TINT.iron, seg: 6 });
    b.geo('metal', new THREE.CylinderGeometry(0.026, 0.026, 0.02, 8), { at: [X - 0.068, y, z], rot: [0, 0, Math.PI / 2], tint: TINT.iron });
    const a = horiz ? 0.25 : -0.6 * Math.sign(z);
    const len = 0.15;
    const g = new THREE.BoxGeometry(0.018, 0.022, len);
    g.translate(0, 0, len / 2);
    b.geo('metal', g, { at: [X - 0.08, y, z], rot: [horiz ? -Math.PI / 2 + a : a, 0, 0], tint: 0x6a6a68 });
    // the wedge it bears on, welded to the leaf edge
    const wz = horiz ? z : z - Math.sign(z) * 0.035;
    const wy = horiz ? y - Math.sign(y - 1) * 0.035 : y;
    b.box('steel', xl - 0.03, wy - 0.025, wz - 0.025, xl, wy + 0.025, wz + 0.025, { uv: 1, tint: 0x8a8e88 });
  }
  // hand wheel on its hub
  const wx = xl - 0.07;
  const wy = SEALED.wheelY;
  b.cyl('metal', 0.03, [xl, wy, 0], [wx, wy, 0], { tint: TINT.iron, seg: 8 });
  b.geo('metal', new THREE.TorusGeometry(0.17, 0.014, 6, 22), { at: [wx, wy, 0], rot: [0, Math.PI / 2, 0], tint: 0x8a2a1e });
  for (let i = 0; i < 3; i++) {
    b.geo('metal', new THREE.BoxGeometry(0.012, 0.34, 0.016), { at: [wx, wy, 0], rot: [(i * Math.PI) / 3, 0, 0], tint: 0x8a2a1e });
  }
  b.geo('metal', new THREE.CylinderGeometry(0.045, 0.045, 0.03, 10), { at: [wx, wy, 0], rot: [0, 0, Math.PI / 2], tint: TINT.iron });
  // rivets round the bulkhead edge, the frame ring and both sides of the seam strap
  const rivet = (y, z, x = X) => b.geo('metal', new THREE.SphereGeometry(0.011, 5, 2, 0, Math.PI * 2, 0, Math.PI / 2), { at: [x, y, z], rot: [0, 0, Math.PI / 2], tint: 0x8c908a });
  for (let z = -HZ + 0.05; z <= HZ - 0.04; z += 0.09) {
    rivet(0.05, z);
    rivet(2.0, z);
    rivet(2.14, z);
    rivet(H - 0.05, z);
  }
  for (let y = 0.12; y < H - 0.05; y += 0.09) {
    if (y > 2.0 && y < 2.15) continue;
    rivet(y, -HZ + 0.05);
    rivet(y, HZ - 0.05);
  }
  for (let y = y0 - 0.03; y <= y1 + 0.04; y += 0.08) {
    rivet(y, -hw - 0.04, X - 0.03);
    rivet(y, hw + 0.04, X - 0.03);
  }
  for (let z = -hw + 0.04; z <= hw; z += 0.08) rivet(y1 + 0.035, z, X - 0.03);
  // rust runs from the dogs and the seam; water staining along the foot
  const rust = (y, z, s) => b.quad('catlas', '-x', xl - 0.0035, y - s / 2, z, s * 0.55, s, { rect: CA('rust') });
  rust(1.08, hw - 0.06, 0.34);
  rust(1.66, hw - 0.05, 0.3);
  rust(0.82, -hw + 0.07, 0.4);
  rust(y1 - 0.06, 0.1, 0.36);
  b.quad('catlas', '-x', X - 0.003, 1.95, -HZ + 0.18, 0.28, 0.5, { rect: CA('rust') });
  b.quad('catlas', '-x', X - 0.003, 1.92, HZ - 0.16, 0.22, 0.42, { rect: CA('rust') });
  // the chalk, in the steward's hand
  b.quad('catlas', '-x', SEALED_CHALK.x, SEALED_CHALK.y, SEALED_CHALK.z, 0.64, 0.48, { rect: CA('sealed'), seg: [2, 2] });
}
