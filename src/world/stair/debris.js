// Things the water brings down the grand staircase, and the things afloat in the hall: models only (the level and
// Floaters.js move them). Each is ONE geometry for the set's atlas material; its origin is at the centre of its base,
// its long axis along local X.
//
//   DEBRIS_KINDS                    ['chair', 'trunk', 'trolley', 'sideboard']
//   DEBRIS_SIZE[kind]               { radius, height }  radius: of a circle round its footprint (for collisions)
//   debrisGeometry(kind) -> BufferGeometry   a new geometry (the caller owns it). Also the floater-only models
//                                   'table', 'hat', 'palm' (FLOAT_KINDS) and 'sideboardDoor'
//     chair     a dining-saloon chair: mahogany frame, crimson velvet seat and back
//     trunk     a steamer trunk: canvas over wood, wooden slats, brass corners, a shipping label
//     trolley   a serving trolley: brass frame, two mahogany shelves, three castors and a broken one hanging askew
//     sideboard a mahogany sideboard, 2.0 x 0.6 x 0.95 m: plinth, drawers, two cupboards whose doors are separate
//               (SIDEBOARD_DOORS: where their hinges are; 'sideboardDoor' is one door, hinge on its local origin,
//               running +X from it, both faces painted)
//     table     a small round occasional table (0.6 m across, 0.62 tall)
//     hat       a man's grey homburg
//     palm      a potted palm knocked out of its jardiniere: the root ball and fronds, lying along X

import * as THREE from 'three';
import { GeoBatch } from '../cabin/build/GeoBatch.js';
import { satlasRect } from './paint.js';

export const DEBRIS_KINDS = ['chair', 'trunk', 'trolley', 'sideboard'];
export const FLOAT_KINDS = ['chair', 'trunk', 'table', 'hat', 'palm'];
export const DEBRIS_SIZE = {
  chair: { radius: 0.34, height: 0.98 },
  trunk: { radius: 0.52, height: 0.56 },
  trolley: { radius: 0.5, height: 0.88 },
  sideboard: { radius: 1.1, height: 1.0 },
  table: { radius: 0.31, height: 0.62 },
  hat: { radius: 0.17, height: 0.14 },
  palm: { radius: 0.62, height: 0.6 },
};
/** The sideboard's two cupboard doors: hinge x (local), the way the leaf runs from it (+1 / -1), its height range. */
export const SIDEBOARD_DOORS = [
  { x: -0.94, dir: 1, y0: 0.14, y1: 0.66, z: 0.3 },
  { x: 0.94, dir: -1, y0: 0.14, y1: 0.66, z: 0.3 },
];
const DOOR_W = 0.46;

const R = (n) => satlasRect(n, 2);

function chair(b) {
  const wood = { uv: 'fit', rect: R('wood'), tint: 0x9a6a48 };
  const S = 0.22; // half seat
  const seatY = 0.45;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const back = sx < 0;
      const top = back ? 0.98 : seatY;
      b.box('atlas', sx * S - 0.022, 0, sz * S - 0.022, sx * S + 0.022, top, sz * S + 0.022, wood);
    }
  }
  b.box('atlas', -S - 0.02, seatY - 0.06, -S - 0.02, S + 0.02, seatY, S + 0.02, wood);
  b.box('atlas', -S + 0.01, seatY, -S + 0.01, S - 0.01, seatY + 0.06, S - 0.01, { uv: 'fit', rect: R('velvet') });
  // stretchers
  for (const sz of [-1, 1]) b.box('atlas', -S, 0.14, sz * S - 0.012, S, 0.17, sz * S + 0.012, wood);
  // the back: top rail, an upholstered panel
  b.box('atlas', -S - 0.03, 0.9, -S - 0.02, -S + 0.02, 1.0, S + 0.02, wood);
  b.box('atlas', -S - 0.015, 0.58, -S + 0.03, -S + 0.015, 0.88, S - 0.03, { uv: 'fit', rect: R('velvet') });
}

function trunk(b) {
  const L = 0.45;
  const W = 0.25;
  const H = 0.55;
  b.box('atlas', -L, 0.02, -W, L, H - 0.12, W, { uv: 'fit', rect: R('canvas'), tint: 0x8a7a5a, grad: [0.7, 1] });
  // the domed lid
  b.geo('atlas', new THREE.CylinderGeometry(W, W, L * 2, 10, 1, false, 0, Math.PI), { at: [0, H - 0.12, 0], rot: [0, 0, Math.PI / 2], scale: [0.48, 1, 1], rect: R('canvas'), tint: 0x7a6a4c });
  // wooden slats round it and over the lid, brass corners and lock
  const slat = { uv: 'fit', rect: R('wood'), tint: 0x9a6438 };
  for (const x of [-L + 0.06, -0.15, 0.15, L - 0.06]) {
    b.box('atlas', x - 0.025, 0.02, -W - 0.012, x + 0.025, H - 0.12, W + 0.012, slat);
    b.geo('atlas', new THREE.CylinderGeometry(W + 0.012, W + 0.012, 0.05, 10, 1, true, 0, Math.PI), { at: [x, H - 0.12, 0], rot: [0, 0, Math.PI / 2], scale: [0.5, 1, 1], ...slat });
  }
  for (const y of [0.05, H - 0.16]) b.box('atlas', -L - 0.01, y, -W - 0.01, L + 0.01, y + 0.04, W + 0.01, slat);
  const brass = { uv: 'fit', rect: R('brass') };
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box('atlas', sx * L - 0.04, 0, sz * W - 0.04, sx * L + 0.012, 0.07, sz * W + 0.012, brass);
  b.box('atlas', -0.05, H - 0.2, W + 0.01, 0.05, H - 0.1, W + 0.03, brass);
  b.quad('atlas', '-z', 0.22, 0.25, -W - 0.014, 0.18, 0.09, { rect: R('label') });
  // handles
  for (const sx of [-1, 1]) b.box('atlas', sx * (L + 0.02) - 0.015, 0.22, -0.08, sx * (L + 0.02) + 0.015, 0.25, 0.08, { uv: 'fit', rect: R('leather') });
}

function trolley(b) {
  const L = 0.4;
  const W = 0.24;
  const brass = { uv: 'fit', rect: R('brass') };
  const wheelR = 0.05;
  const base = wheelR * 2;
  // posts and the push handle
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.cyl('atlas', 0.014, [sx * L, base, sz * W], [sx * L, 0.86, sz * W], { seg: 6, ...brass });
  b.cyl('atlas', 0.016, [-L - 0.08, 0.88, -W], [-L - 0.08, 0.88, W], { seg: 6, ...brass });
  for (const sz of [-1, 1]) b.cyl('atlas', 0.012, [-L, 0.82, sz * W], [-L - 0.08, 0.88, sz * W], { seg: 5, ...brass });
  // two shelves with galleries
  const wood = { uv: 'fit', rect: R('wood'), tint: 0x8a5232 };
  for (const y of [0.22, 0.72]) {
    b.box('atlas', -L - 0.02, y, -W - 0.02, L + 0.02, y + 0.03, W + 0.02, wood);
    for (const sz of [-1, 1]) b.cyl('atlas', 0.007, [-L, y + 0.07, sz * W], [L, y + 0.07, sz * W], { seg: 4, ...brass });
  }
  // a white cloth half off the top shelf
  b.box('atlas', -L + 0.02, 0.751, -W + 0.01, L * 0.6, 0.755, W - 0.01, { uv: 'fit', rect: R('white') });
  b.quad('atlas', '+z', 0.0, 0.66, W + 0.025, 0.42, 0.18, { rect: R('white'), spin: 0.2 });
  // castors: three sound, the fourth broken and hanging askew
  const wheel = (x, z, rx = 0, ry = 0, dy = 0) => b.geo('atlas', new THREE.CylinderGeometry(wheelR, wheelR, 0.03, 10), { at: [x, wheelR + dy, z], rot: [Math.PI / 2 + rx, ry, 0], rect: R('black') });
  wheel(-L, -W);
  wheel(-L, W);
  wheel(L, -W);
  wheel(L + 0.03, W + 0.05, 0.7, 0.5, 0.02);
}

function sideboard(b) {
  const L = 1.0;
  const D = 0.3;
  const mahog = { uv: 'fit', rect: R('wood'), tint: 0x7a3a22 };
  const dark = { uv: 'fit', rect: R('wood'), tint: 0x4a2010 };
  const brass = { uv: 'fit', rect: R('brass') };
  // plinth, carcass (its front recessed behind the doors), the top with an overhang and a moulded edge
  b.box('atlas', -L + 0.03, 0, -D + 0.03, L - 0.03, 0.1, D - 0.02, dark);
  b.box('atlas', -L + 0.02, 0.1, -D + 0.02, L - 0.02, 0.88, D - 0.025, { ...mahog, grad: [0.75, 1] });
  b.box('atlas', -L, 0.88, -D, L, 0.95, D + 0.01, mahog);
  b.box('atlas', -L - 0.005, 0.9, D, L + 0.005, 0.93, D + 0.02, dark);
  // a gallery rail along the back of the top
  b.box('atlas', -L + 0.03, 0.95, -D + 0.01, L - 0.03, 1.0, -D + 0.04, dark);
  // three drawers with brass pulls
  for (let i = 0; i < 3; i++) {
    const x0 = -L + 0.06 + i * 0.64;
    b.box('atlas', x0, 0.69, D - 0.03, x0 + 0.6, 0.86, D, mahog);
    b.box('atlas', x0 + 0.24, 0.765, D, x0 + 0.36, 0.785, D + 0.02, brass);
  }
  // between the cupboards: an open shelf, dark inside
  b.box('atlas', -0.47, 0.14, D - 0.2, 0.47, 0.66, D - 0.19, { uv: 'fit', rect: R('dark') });
  b.box('atlas', -0.47, 0.38, D - 0.2, 0.47, 0.4, D - 0.03, dark);
  for (const s of [-1, 1]) b.box('atlas', s * 0.48 - 0.015, 0.12, D - 0.2, s * 0.48 + 0.015, 0.68, D - 0.01, mahog);
  // turned feet
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box('atlas', sx * (L - 0.08) - 0.04, 0, sz * (D - 0.06) - 0.04, sx * (L - 0.08) + 0.04, 0.03, sz * (D - 0.06) + 0.04, dark);
}

function sideboardDoor(b) {
  const d = SIDEBOARD_DOORS[0];
  const h = d.y1 - d.y0;
  b.box('atlas', 0, d.y0, 0, DOOR_W, d.y1, 0.022, { uv: 'fit', rect: R('wood'), tint: 0x84402a });
  // a raised panel on both faces and a brass knob near the free edge
  for (const z of [0.022, -0.004]) b.box('atlas', 0.06, d.y0 + 0.06, z, DOOR_W - 0.06, d.y0 + h - 0.06, z + 0.004, { uv: 'fit', rect: R('wood'), tint: 0x6a3018 });
  b.geo('atlas', new THREE.SphereGeometry(0.018, 6, 4), { at: [DOOR_W - 0.05, d.y0 + h * 0.62, 0.035], rect: R('brass') });
}

function table(b) {
  const wood = { uv: 'fit', rect: R('wood'), tint: 0x8a4a2a };
  b.geo('atlas', new THREE.CylinderGeometry(0.3, 0.29, 0.03, 18), { at: [0, 0.605, 0], ...wood });
  b.geo('atlas', new THREE.CylinderGeometry(0.035, 0.05, 0.5, 8), { at: [0, 0.34, 0], ...wood });
  b.geo('atlas', new THREE.SphereGeometry(0.06, 8, 5), { at: [0, 0.12, 0], scale: [1, 0.7, 1], ...wood });
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    b.cyl('atlas', 0.022, [0, 0.12, 0], [Math.cos(a) * 0.24, 0.015, Math.sin(a) * 0.24], { seg: 5, ...wood });
  }
}

function hat(b) {
  const felt = { rect: R('canvas'), tint: 0x5a5a5e };
  b.geo('atlas', new THREE.CylinderGeometry(0.17, 0.17, 0.012, 16), { at: [0, 0.006, 0], scale: [1, 1, 0.82], ...felt });
  b.lathe('atlas', [[0.095, 0.01], [0.1, 0.07], [0.09, 0.11], [0.04, 0.125], [0.001, 0.12]], { seg: 12, scale: [1, 1, 0.82], ...felt });
  b.geo('atlas', new THREE.CylinderGeometry(0.101, 0.101, 0.025, 12, 1, true), { at: [0, 0.025, 0], scale: [1, 1, 0.82], rect: R('black') });
}

function palm(b) {
  // the root ball (soil and roots, knocked out of its pot) at x < 0, the fronds spread along +x
  b.geo('atlas', new THREE.SphereGeometry(0.2, 9, 6), { at: [-0.32, 0.2, 0], scale: [1.1, 0.95, 1], rect: R('dark') });
  b.geo('atlas', new THREE.CylinderGeometry(0.035, 0.045, 0.32, 5), { at: [-0.08, 0.22, 0], rot: [0, 0, Math.PI / 2 - 0.1], rect: R('dark') });
  const rect = R('palm');
  for (let i = 0; i < 6; i++) {
    const a = -1.2 + i * 0.48; // a fan, all toward +x
    const g = new THREE.PlaneGeometry(0.4, 0.6, 1, 3);
    const p = g.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const v = (p.getY(k) + 0.3) / 0.6;
      p.setXYZ(k, p.getX(k), v * 0.52, -v * v * 0.22);
    }
    g.computeVertexNormals();
    // fronds fan out from the crown along +x, lying low (afloat, they spread on the surface)
    const m = new THREE.Matrix4().compose(new THREE.Vector3(0.06, 0.22, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(a, 0, -Math.PI / 2 + 0.18, 'ZXY')), new THREE.Vector3(1, 1, 1));
    const g2 = g.clone();
    b.geo('atlas', g.applyMatrix4(m), { rect });
    b.geo('atlas', g2.applyMatrix4(m), { rect, flip: true });
  }
}

const BUILDERS = { chair, trunk, trolley, sideboard, sideboardDoor, table, hat, palm };

export function debrisGeometry(kind) {
  const fn = BUILDERS[kind];
  if (!fn) throw new Error(`unknown debris kind "${kind}" (${Object.keys(BUILDERS).join(', ')})`);
  const b = new GeoBatch();
  fn(b);
  return b.geometry('atlas');
}
