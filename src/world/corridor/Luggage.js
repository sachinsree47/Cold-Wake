// Floating luggage for the run aft (CORRIDOR.luggage, brief 8.2 beat 6a): a steamer trunk, a suitcase with a hatbox
// drifted against it, and a second suitcase, adrift across the corridor where the water is still shallow.
// Each piece is its own Object3D (origin on the floor under its centre, so the level can bob it by setting
// object.position.y) and owns one `jumpable` collider box (tag 'luggage') no taller than PLAYER.jumpableMaxHeight
// and no thicker along X than PLAYER.jumpableMaxDepth. Each box closes its row of the corridor to a walking hero
// (no gap as wide as his body), and the rows are far enough apart for him to land between them.
//
// The centres are CORRIDOR.luggage's; to close each row from a centre off the corridor's middle, two of the pieces
// are long (about 1.06 m across the corridor) and lie against a wall.

import * as THREE from 'three';
import { PLAYER } from '../../config.js';
import { GeoBatch } from '../cabin/build/GeoBatch.js';
import { atlasRect } from '../cabin/paint.js';
import { RNG } from '../../core/mathx.js';
import { C, HZ } from './layout.js';

const A = (n) => atlasRect(n);
const MAXH = PLAYER.jumpableMaxHeight;
const MAXD = PLAYER.jumpableMaxDepth;

/** A rectangular case: body in `body` rect, a lid seam, two straps, corners, a handle and a label or two. */
function caseBody(b, cx, cz, lx, lz, ly, o) {
  const x0 = cx - lx / 2;
  const x1 = cx + lx / 2;
  const z0 = cz - lz / 2;
  const z1 = cz + lz / 2;
  b.box('atlas', x0, 0.004, z0, x1, ly, z1, { uv: 'fit', rect: A(o.body), tint: o.tint });
  // lid seam / slats
  b.box('atlas', x0 - 0.004, ly * 0.62, z0 - 0.004, x1 + 0.004, ly * 0.66, z1 + 0.004, { uv: 'fit', rect: A(o.trim), tint: o.trimTint });
  if (o.slats) {
    for (const t of [0.22, 0.5, 0.78]) {
      const z = z0 + lz * t;
      b.box('atlas', x0 - 0.006, 0.004, z - 0.022, x1 + 0.006, ly + 0.006, z + 0.022, { uv: 'fit', rect: A('rawWood'), tint: 0xc8a070 });
    }
  } else {
    for (const t of [0.25, 0.75]) {
      const z = z0 + lz * t;
      b.box('atlas', x0 - 0.005, 0.004, z - 0.02, x1 + 0.005, ly + 0.005, z + 0.02, { uv: 'fit', rect: A('leather'), tint: 0x6a4026 });
    }
  }
  // brass corners
  for (const sx of [x0, x1]) {
    for (const sz of [z0, z1]) {
      b.box('atlas', sx - 0.008, ly - 0.03, sz - 0.008, sx + 0.008, ly + 0.008, sz + 0.008, { uv: 'fit', rect: A('switchPlate') });
    }
  }
  // handle on the long side facing the bow, labels on top
  b.box('atlas', x1, ly * 0.55, cz - 0.07, x1 + 0.025, ly * 0.62, cz + 0.07, { uv: 'fit', rect: A('leather'), tint: 0x4a2a18 });
  for (const [lbl, dz, spin] of o.labels) {
    b.quad('atlas', '+y', cx + 0.01, ly + 0.007, cz + dz, 0.15, 0.1, { rect: A(lbl), spin });
  }
}

function hatbox(b, cx, cz, r, h) {
  b.geo('atlas', new THREE.CylinderGeometry(r, r, h, 16, 1), { at: [cx, h / 2 + 0.004, cz], rect: A('canvas'), tint: 0xd8c0a8 });
  b.geo('atlas', new THREE.CylinderGeometry(r + 0.006, r + 0.006, 0.05, 16, 1, true), { at: [cx, h - 0.02, cz], rect: A('leather'), tint: 0x5a2a2a });
  b.geo('atlas', new THREE.TorusGeometry(r * 0.35, 0.008, 4, 10, Math.PI), { at: [cx, h + 0.004, cz], rot: [0, Math.PI / 2, 0], rect: A('leather'), tint: 0x3a2014 });
  b.quad('atlas', '+y', cx, h + 0.006, cz, r * 1.2, r * 0.8, { rect: A('label2'), spin: 0.4 });
}

const PIECES = [
  {
    // a steamer trunk lying flat, long side across the corridor, against the port wall
    name: 'trunk',
    lx: 0.36,
    lz: 1.04,
    ly: 0.33,
    roll: 0.04,
    yaw: 0.0,
    build(b) {
      caseBody(b, 0, 0, 0.36, 1.04, 0.33, { body: 'canvas', tint: 0x9a8a70, trim: 'rawWood', trimTint: 0xa07850, slats: true, labels: [['label1', -0.3, 0.2], ['label4', 0.28, -0.1]] });
    },
    // collider (object-local): the case's footprint
    box: { x: [-0.19, 0.19], z: [-0.53, 0.53] },
  },
  {
    // a suitcase with a hatbox drifted against it on the starboard side
    name: 'suitcaseHatbox',
    lx: 0.4,
    lz: 0.78,
    ly: 0.2,
    roll: -0.03,
    yaw: 0.0,
    build(b) {
      caseBody(b, 0, -0.18, 0.38, 0.76, 0.2, { body: 'leather', tint: 0xffffff, trim: 'leather', trimTint: 0x50301c, labels: [['label3', 0.05, -0.25], ['label2', -0.2, 0.3]] });
      hatbox(b, 0.02, 0.33, 0.16, 0.24);
    },
    box: { x: [-0.2, 0.2], z: [-0.58, 0.49] },
  },
  {
    // a second suitcase, turned a little across the flow
    name: 'suitcase',
    lx: 0.4,
    lz: 0.74,
    ly: 0.21,
    roll: 0.05,
    yaw: 0.0,
    build(b) {
      caseBody(b, 0, 0, 0.38, 0.74, 0.21, { body: 'leather', tint: 0xb08070, trim: 'leather', trimTint: 0x402414, labels: [['label1', 0.18, 0.5], ['label4', -0.2, -0.2]] });
    },
    box: { x: [-0.2, 0.2], z: [-0.38, 0.38] },
  },
];

/**
 * @param {(key: string) => THREE.Material} materialFor
 * @param {THREE.Group} parent
 * @param {import('../../core/collision.js').CollisionWorld} collision
 * @returns {Array<{ object: THREE.Group, box: object, name: string, height: number, home: {x, z} }>}
 */
export function buildLuggage(materialFor, parent, collision) {
  const rng = new RNG(3003);
  return C.luggage.map((spot, i) => {
    const P = PIECES[i % PIECES.length];
    const object = new THREE.Group();
    object.name = `Luggage:${P.name}`;
    const b = new GeoBatch();
    P.build(b);
    for (const m of b.build(materialFor, object, `luggage:${P.name}`)) {
      m.castShadow = true;
      m.receiveShadow = true;
    }
    object.position.set(spot.x, 0, spot.z);
    object.rotation.set(0, P.yaw + rng.range(-0.015, 0.015), P.roll);
    parent.add(object);
    const height = Math.min(MAXH, P.ly + (P.name === 'suitcaseHatbox' ? 0.05 : 0.01));
    const zMin = Math.max(-HZ, spot.z + P.box.z[0]);
    const zMax = Math.min(HZ, spot.z + P.box.z[1]);
    const dx = Math.min(MAXD, P.box.x[1] - P.box.x[0]);
    const box = collision.addBox({ min: [spot.x - dx / 2, 0, zMin], max: [spot.x + dx / 2, height, zMax], tag: 'luggage', jumpable: true });
    return { object, box, name: P.name, height, home: { x: spot.x, z: spot.z } };
  });
}
