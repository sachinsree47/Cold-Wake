// A cabin door leaf in its own hinge frame, for the two corridor doors that move or stand open (C-47, C-49):
// local x 0..width runs from the hinge (aft edge) to the latch, y 0..height, z 0..thickness; the CORRIDOR face is
// at z = 0 (facing -Z) and the cabin face at z = thickness. Two batch keys only: 'door' (the cabin door sheet) and
// 'catlas' (the corridor atlas: brass fittings, number plate, chalk), so a leaf is two draw calls.

import * as THREE from 'three';
import { catlasRect } from '../paint.js';
import { D, LEAF } from '../layout.js';

const W = D.width;
const T = LEAF.thickness;
const CA = (n) => catlasRect(n);

export function buildLeaf(b, n) {
  const cx = W / 2;
  const cy = D.height / 2;
  const lw = W - 0.008;
  const lh = D.height - 0.012;
  b.quad('door', '+z', cx, cy, T, lw, lh, { rect: [0, 0, 0.5, 1], seg: [3, 6] });
  b.quad('door', '-z', cx, cy, 0, lw, lh, { rect: [0.5, 0, 1, 1], seg: [3, 6] });
  const stile = [0.504, 0, 0.55, 1];
  b.quad('door', '+x', cx + lw / 2, cy, T / 2, T, lh, { rect: stile, seg: [1, 6] });
  b.quad('door', '-x', cx - lw / 2, cy, T / 2, T, lh, { rect: stile, seg: [1, 6] });
  b.quad('door', '+y', cx, cy + lh / 2, T / 2, lw, T, { rect: stile, seg: [3, 1] });
  b.quad('door', '-y', cx, cy - lh / 2, T / 2, lw, T, { rect: stile, seg: [3, 1] });
  const brass = CA('brass');
  // hinges (knuckles on the corridor side)
  for (const y of [0.28, 1.02, 1.78]) {
    b.geo('catlas', new THREE.CylinderGeometry(0.011, 0.011, 0.11, 6), { at: [0, y, -0.004], rect: brass });
    b.box('catlas', 0.004, y - 0.05, -0.002, 0.05, y + 0.05, 0, { uv: 'fit', rect: brass });
  }
  // knobs both sides, escutcheons, a kick plate on the corridor side
  const hx = LEAF.handleX;
  const hy = LEAF.handleY;
  for (const s of [-1, 1]) {
    const zf = s < 0 ? 0 : T;
    b.box('catlas', hx - 0.025, hy - 0.16, Math.min(zf, zf + s * 0.006), hx + 0.025, hy + 0.05, Math.max(zf, zf + s * 0.006), { uv: 'fit', rect: brass });
    b.geo('catlas', new THREE.CylinderGeometry(0.01, 0.01, 0.034, 5), { at: [hx, hy, zf + s * 0.023], rot: [Math.PI / 2, 0, 0], rect: brass });
    b.geo('catlas', new THREE.SphereGeometry(0.03, 8, 5), { at: [hx, hy, zf + s * 0.058], rect: brass });
  }
  b.quad('catlas', '-z', hx, hy - 0.1, -0.0065, 0.012, 0.03, { rect: CA('black') });
  b.quad('catlas', '-z', cx, 0.13, -0.0015, lw - 0.1, 0.18, { rect: brass, seg: [2, 1] });
  // the number plate over the sheet's painted one, and the steward's chalk under it
  b.quad('catlas', '-z', cx, 1.59, -0.0016, 0.25, 0.146, { rect: CA(`plate${n}`) });
  b.quad('catlas', '-z', cx + 0.02, 1.3, -0.002, 0.5, 0.22, { rect: CA(`chalk${n}`), seg: [2, 1] });
}

/** The leaf's hinge-frame matrix in corridor space for a starboard door at x opened by `deg` (into the corridor). */
export function leafMatrix(pivot, deg) {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(pivot.x, 0, pivot.z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0, (deg * Math.PI) / 180, 0)),
    new THREE.Vector3(1, 1, 1),
  );
}
