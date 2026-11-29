// The davits (WP36): every pair the same - a short steel post in a socket at the deck edge, a tight bend, and a long
// straight arm of I-section steel running out over the ship's side to the head, where the upper block of the fall
// hangs. The arm's top flange is 16 cm across: a man can stand on it (Part 7: the hero goes out along the forward arm
// of the last boat's pair to free its fall). Five pairs stand empty (their boats gone, the falls run out and hanging
// down the side); the keel chocks the boats sat in. The falls themselves move and are drawn by Falls.js; this is the
// steel, and the riding turn of rope jammed in the forward head block of the last boat (drawn by the level's own
// object once it is freed: see BoatDeck.jam).

import * as THREE from 'three';
import { DAVIT, EMPTY_PAIRS, CHOCK, chockXs, BOAT } from '../layout.js';
import { tubeGeo, coilPoints } from './geo.js';

const WHITE = 0xe2ded2;
const IRON = 0x26282c;

/** The post's centreline from the socket up and round the bend to the root of the straight arm. */
export function davitPoints(x) {
  const D = DAVIT;
  const pts = [
    [x, 0.05, D.z],
    [x, 0.5, D.z],
    [x, D.postTop, D.z],
  ];
  // the bend: a quadratic curve from straight up to (nearly) the arm's slope
  const slope = (D.headY - D.rootY) / (D.headZ - D.rootZ);
  const cz = D.z;
  const cy = D.rootY - slope * (D.rootZ - D.z);
  for (let i = 1; i <= 6; i++) {
    const t = i / 6;
    const u = 1 - t;
    pts.push([x, u * u * D.postTop + 2 * u * t * cy + t * t * D.rootY, u * u * D.z + 2 * u * t * cz + t * t * D.rootZ]);
  }
  return pts;
}

/** Where a fall's upper block hangs: under the arm's head. */
export const headBlock = (x) => [x, DAVIT.headY - 0.3, DAVIT.headZ - 0.06];

/** The arm's slope (radians up from horizontal, outboard). */
export const ARM_SLOPE = Math.atan2(DAVIT.headY - DAVIT.rootY, DAVIT.headZ - DAVIT.rootZ);

function armGeo() {
  // an I-section along +Z from the root to the head: top flange, web, bottom flange (local frame: origin at the root's
  // centreline, the arm along +Z before it is sloped)
  const L = Math.hypot(DAVIT.headZ - DAVIT.rootZ, DAVIT.headY - DAVIT.rootY) + 0.08;
  const h = DAVIT.arm;
  const f = DAVIT.flange;
  const parts = [new THREE.BoxGeometry(2 * f, 0.022, L), new THREE.BoxGeometry(0.024, 2 * h - 0.04, L), new THREE.BoxGeometry(2 * f * 0.8, 0.022, L)];
  parts[0].translate(0, h - 0.011, L / 2 - 0.04);
  parts[1].translate(0, 0, L / 2 - 0.04);
  parts[2].translate(0, -h + 0.011, L / 2 - 0.04);
  return parts;
}

function davit(b, x) {
  const D = DAVIT;
  // the socket and the foot casting bolted to the deck edge
  b.box('paint', x - 0.2, 0, D.z - 0.18, x + 0.2, 0.06, D.z + 0.2, { tint: IRON });
  b.cyl('paint', 0.15, [x, 0.04, D.z], [x, 0.36, D.z], { seg: 8, open: true, tint: 0x3a3c40 });
  // the post and its bend: a round section that flattens into the arm
  b.geo('paint', tubeGeo(davitPoints(x), (i, n) => 0.1 - 0.02 * (i / (n - 1)), 8, true), { tint: WHITE });
  // the arm
  for (const g of armGeo()) b.geo('paint', g, { at: [x, D.rootY, D.rootZ], rot: [-ARM_SLOPE, 0, 0], tint: WHITE });
  // gusset plates in the bend, and the head fitting: cheek plates either side of the sheave
  b.box('paint', x - 0.012, D.postTop - 0.1, D.z - 0.02, x + 0.012, D.rootY - 0.02, D.rootZ - 0.05, { tint: WHITE });
  b.box('paint', x - 0.07, D.headY - 0.24, D.headZ - 0.16, x - 0.05, D.headY + 0.02, D.headZ + 0.06, { tint: WHITE });
  b.box('paint', x + 0.05, D.headY - 0.24, D.headZ - 0.16, x + 0.07, D.headY + 0.02, D.headZ + 0.06, { tint: WHITE });
  b.cyl('paint', 0.07, [x - 0.05, D.headY - 0.12, D.headZ - 0.05], [x + 0.05, D.headY - 0.12, D.headZ - 0.05], { seg: 10, tint: IRON });
  const hb = headBlock(x);
  block(b, hb[0], hb[1], hb[2]);
  // the crank's socket on the post and a cleat on the foot for the hauling part
  b.box('paint', x - 0.03, 0.55, D.z - 0.24, x + 0.03, 0.62, D.z - 0.1, { tint: IRON });
  b.box('paint', x - 0.12, 0.7, D.z - 0.13, x + 0.12, 0.74, D.z - 0.09, { tint: IRON });
  return [x, D.headY, D.headZ];
}

export function block(b, x, y, z, s = 1) {
  b.box('wood', x - 0.05 * s, y - 0.17 * s, z - 0.09 * s, x + 0.05 * s, y + 0.1 * s, z + 0.09 * s, { tint: 0x6a4a2a });
  b.box('paint', x - 0.055 * s, y - 0.18 * s, z - 0.02 * s, x + 0.055 * s, y + 0.12 * s, z + 0.02 * s, { tint: IRON });
}

function chock(b, x) {
  const c = CHOCK;
  b.box('wood', x - c.len / 2, 0, c.z0, x + c.len / 2, 0.12, c.z1, { uv: 1, tint: 0x7a5434, grad: [0.7, 1] });
  // the cradle's two cheeks, cut to the shape of a boat's bilge
  b.box('wood', x - c.len / 2, 0.12, c.z0, x + c.len / 2, c.h, c.z0 + 0.12, { uv: 1, tint: 0x7a5434 });
  b.box('wood', x - c.len / 2, 0.12, c.z1 - 0.1, x + c.len / 2, c.h - 0.08, c.z1, { uv: 1, tint: 0x7a5434 });
  b.box('paint', x - c.len / 2 - 0.01, 0.06, c.z0 - 0.01, x + c.len / 2 + 0.01, 0.09, c.z1 + 0.01, { tint: IRON });
}

/** @returns {{ empty: number[][], boatHeads: number[][] }} the davit heads (x, y, z) */
export function buildDavits(b, rng) {
  const D = DAVIT;
  const empty = [];
  for (const [a, c] of EMPTY_PAIRS) {
    empty.push(davit(b, a), davit(b, c));
    // the hauling parts run out: off the cleat and a slack tail on the deck
    for (const x of [a, c]) {
      const tail = rng.chance(0.5);
      b.geo('rope', tubeGeo([[x, 0.72, D.z - 0.11], [x + rng.range(-0.2, 0.2), 0.3, D.z - 0.35], [x + rng.range(-0.3, 0.3), 0.02, D.z - 0.55]], 0.016, 3));
      if (tail) b.geo('rope', tubeGeo(coilPoints(x + rng.range(-0.35, 0.35), 0.0, D.z - 0.5, 0.06, 0.24, 2.3, 0.016, 7), 0.016, 3), { tint: 0xa09070 });
    }
  }
  for (const x of chockXs()) chock(b, x);
  const boatHeads = [davit(b, BOAT.aft), davit(b, BOAT.fwd)];
  // the last boat's two hauling parts: down the post to the cleat, and the tail flaked on the deck behind where the
  // men stand to work it (the level's men hold the rope above the cleat)
  for (const x of [BOAT.aft, BOAT.fwd]) {
    b.geo('rope', tubeGeo([[x, D.rootY - 0.05, D.rootZ - 0.02], [x, D.postTop - 0.1, D.z - 0.12], [x, 0.74, D.z - 0.11]], 0.017, 5), { tint: 0x8a7a5c });
    b.geo('rope', tubeGeo(coilPoints(x + 0.25, 0, D.z - 1.0, 0.08, 0.32, 3, 0.018, 10), 0.018, 4), { tint: 0xa09070 });
    b.geo('rope', tubeGeo([[x, 0.74, D.z - 0.11], [x + 0.1, 0.4, D.z - 0.5], [x + 0.2, 0.02, D.z - 0.8]], 0.017, 4), { tint: 0x8a7a5c });
  }
  return { empty, boatHeads };
}
